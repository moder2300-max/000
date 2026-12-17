import crypto from 'node:crypto';
import {
  clearOAuthCreds,
  getOAuthCreds,
  getPtDateKey,
  getQuotaDayRecord,
  getSettings,
  getStreamResumeToken,
  markChatMessageSeen,
  recordQuotaApiCall,
  recordRealDonationEvent,
  saveOAuthCreds,
  saveStreamResumeToken,
} from './db.ts';
import {
  broadcastLeaderboardSnapshots,
  broadcastRealtime,
} from './realtime.ts';
import { parseYouTubeLiveChatItem, pickAnimationStyle, determineIntensity } from './v16DonationAdapter.ts';
import type {
  ChatMessageRun,
  DiscoveredBroadcastSummary,
  DonationEvent,
  DonationEventType,
  LiveChatMessage,
  QuotaStatus,
  StreamLifecycleStrategy,
  YouTubeConnectionStatus,
} from '../src/types/donation.ts';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YT_STREAM_ENDPOINT = 'https://youtube.googleapis.com/youtube/v3/liveChat/messages/stream';

let fetchImpl: typeof fetch = globalThis.fetch;

class NonRetryableOAuthError extends Error {
  readonly nonRetryable = true;
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableOAuthError';
  }
}

interface StreamRuntime {
  polling: boolean;
  streamActive: boolean;
  abortController: AbortController | null;
  reconnectTimer: NodeJS.Timeout | null;
  broadcastId: string | null;
  broadcastTitle: string | null;
  broadcastState: YouTubeConnectionStatus['broadcastState'];
  broadcastNote: string | null;
  discoveredBroadcasts: DiscoveredBroadcastSummary[];
  preferredBroadcastId: string | null;
  liveChatId: string | null;
  nextPageToken: string | null;
  lastPollAt: string | null;
  lastError: string | null;
  streamReconnectCount: number;
  messagesReceivedCount: number;
  duplicateMessagesSkipped: number;
  consecutiveErrors: number;
  consecutiveEmptyStreams: number;
  preStartChatUnavailableCount: number;
  lastStreamDurationMs: number | null;
  streamDurationsMs: number[];
  currentReconnectCooldownMs: number;
  recentStreamOpens: number[];
  firstConnectBacklogSuppressed: boolean;
  circuitBreakerOpen: boolean;
  circuitBreakerReason: string | null;
  recentBurnTimestamps: Array<{ ts: number; units: number }>;
}

const runtime: StreamRuntime = {
  polling: false,
  streamActive: false,
  abortController: null,
  reconnectTimer: null,
  broadcastId: null,
  broadcastTitle: null,
  broadcastState: 'idle',
  broadcastNote: null,
  discoveredBroadcasts: [],
  preferredBroadcastId: null,
  liveChatId: null,
  nextPageToken: null,
  lastPollAt: null,
  lastError: null,
  streamReconnectCount: 0,
  messagesReceivedCount: 0,
  duplicateMessagesSkipped: 0,
  consecutiveErrors: 0,
  consecutiveEmptyStreams: 0,
  preStartChatUnavailableCount: 0,
  lastStreamDurationMs: null,
  streamDurationsMs: [],
  currentReconnectCooldownMs: 15000,
  recentStreamOpens: [],
  firstConnectBacklogSuppressed: false,
  circuitBreakerOpen: false,
  circuitBreakerReason: null,
  recentBurnTimestamps: [],
};

export function isGoogleOAuthConfigured(): boolean {
  const id = (process.env['GOOGLE_CLIENT_ID'] || '').trim();
  const secret = (process.env['GOOGLE_CLIENT_SECRET'] || '').trim();
  return Boolean(id && secret);
}

function getNextPtMidnightIso(): string {
  const now = new Date();
  const ptNowStr = now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' });
  const ptNow = new Date(ptNowStr);
  const msUntilPtMidnight =
    (24 * 3600 - (ptNow.getHours() * 3600 + ptNow.getMinutes() * 60 + ptNow.getSeconds())) * 1000;
  return new Date(now.getTime() + Math.max(60000, msUntilPtMidnight)).toISOString();
}

function computeBurnRatePerHour(): number {
  const cutoff = Date.now() - 3600 * 1000;
  runtime.recentBurnTimestamps = runtime.recentBurnTimestamps.filter((x) => x.ts >= cutoff);
  if (runtime.recentBurnTimestamps.length === 0) return 0;
  const totalUnits = runtime.recentBurnTimestamps.reduce((sum, x) => sum + x.units, 0);
  const oldest = runtime.recentBurnTimestamps[0]!.ts;
  const elapsedHours = Math.max(1 / 60, (Date.now() - oldest) / 3600000);
  return Math.round(totalUnits / elapsedHours);
}

export function getQuotaStatus(): QuotaStatus {
  const settings = getSettings();
  const day = getQuotaDayRecord(getPtDateKey());
  const dailyLimit = Math.max(100, settings.quota.dailyLimit || 10000);
  const remainingUnits = Math.max(0, dailyLimit - day.usedUnits);
  const percentUsed = Number(Math.min(100, (day.usedUnits / dailyLimit) * 100).toFixed(1));
  const burnRateUnitsPerHour = computeBurnRatePerHour();
  const estimatedMinutesRemaining =
    burnRateUnitsPerHour > 0 ? Math.round((remainingUnits / burnRateUnitsPerHour) * 60) : null;
  const streamStat = day.byEndpoint['liveChatMessages.streamList'];
  const avgStreamDurationMs =
    runtime.streamDurationsMs.length > 0
      ? Math.round(
          runtime.streamDurationsMs.reduce((sum, d) => sum + d, 0) /
            runtime.streamDurationsMs.length,
        )
      : null;

  const strategy: StreamLifecycleStrategy = settings.quota.streamLifecycleStrategy || 'quota_saver';
  const minCycleMs = Math.max(5000, settings.quota.minStreamCycleMs || 10000);
  const idleCeilingMs =
    strategy === 'fast_chat'
      ? minCycleMs
      : strategy === 'quota_saver'
        ? Math.max(minCycleMs + 8000, 38000)
        : Math.max(minCycleMs + 5000, Math.min(35000, settings.quota.maxIdleStreamDelayMs || 30000));

  return {
    ptDateKey: day.ptDateKey,
    nextResetIso: getNextPtMidnightIso(),
    usedUnits: day.usedUnits,
    dailyLimit,
    remainingUnits,
    percentUsed,
    callsTotal: day.callsTotal,
    broadcastDiscoveryCallsToday: day.byEndpoint['liveBroadcasts.list'].calls,
    streamOpensToday: streamStat.calls,
    streamUnitsToday: streamStat.units,
    streamReconnectCount: runtime.streamReconnectCount,
    messagesReceivedCount: runtime.messagesReceivedCount,
    duplicateMessagesSkipped: runtime.duplicateMessagesSkipped,
    streamActive: runtime.streamActive,
    streamLifecycleStrategy: strategy,
    idleCeilingMs,
    lastStreamDurationMs: runtime.lastStreamDurationMs,
    avgStreamDurationMs,
    currentReconnectCooldownMs: runtime.currentReconnectCooldownMs,
    consecutiveEmptyStreams: runtime.consecutiveEmptyStreams,
    burnRateUnitsPerHour,
    estimatedMinutesRemaining,
    circuitBreakerOpen: runtime.circuitBreakerOpen,
    circuitBreakerReason: runtime.circuitBreakerReason,
    byEndpoint: day.byEndpoint,
    recentCalls: day.recentCalls,
  };
}

export function getYouTubeStatus(): YouTubeConnectionStatus {
  const creds = getOAuthCreds();
  return {
    connected: Boolean(creds),
    polling: runtime.polling,
    transport: 'streamList',
    channelId: creds?.channelId ?? null,
    channelTitle: creds?.channelTitle ?? null,
    channelThumbnail: creds?.channelThumbnail ?? null,
    broadcastId: runtime.broadcastId,
    broadcastTitle: runtime.broadcastTitle,
    broadcastState: runtime.broadcastState,
    broadcastNote: runtime.broadcastNote,
    discoveredBroadcasts: runtime.discoveredBroadcasts,
    liveChatId: runtime.liveChatId,
    lastPollAt: runtime.lastPollAt,
    lastError: runtime.lastError,
    quotaStatus: getQuotaStatus(),
    oauthConfigured: isGoogleOAuthConfigured(),
    demoMode: !isGoogleOAuthConfigured() || !Boolean(creds),
    liveChatStatus: runtime.circuitBreakerOpen ? 'quota_exceeded' : (runtime.polling ? 'listening' : (runtime.liveChatId ? 'idle' : 'no_broadcast')),
    pollingIntervalMs: runtime.currentReconnectCooldownMs,
    processedCount: runtime.messagesReceivedCount,
  };
}

function broadcastStatus(): void {
  broadcastRealtime({ type: 'status_update', status: getYouTubeStatus() });
}

function checkSafetyCapAndOpenBreakerIfNeeded(nextUnits = 0): boolean {
  const settings = getSettings();
  const q = getQuotaStatus();
  if (q.usedUnits + nextUnits > Math.floor(q.dailyLimit * settings.quota.safetyCapPercent / 100)) {
    runtime.circuitBreakerOpen = true;
    runtime.circuitBreakerReason = `أوقفت الحماية الطلب التالي قبل إرساله: الاستهلاك الحالي ${q.usedUnits}/${q.dailyLimit} وحدة (${q.percentUsed}%)، والحد الوقائي ${settings.quota.safetyCapPercent}%.`;
    stopYouTubePolling();
    broadcastStatus();
    return true;
  }
  return false;
}

export function resetQuotaCircuitBreaker(): YouTubeConnectionStatus {
  runtime.circuitBreakerOpen = false;
  runtime.circuitBreakerReason = null;
  runtime.lastError = null;
  runtime.consecutiveErrors = 0;
  broadcastStatus();
  return getYouTubeStatus();
}

async function ensureFreshAccessToken(): Promise<string> {
  const creds = getOAuthCreds();
  if (!creds) {
    throw new NonRetryableOAuthError('حساب يوتيوب غير مربوط.');
  }
  if (Date.now() < creds.expiresAt - 90_000) {
    return creds.accessToken;
  }
  if (!creds.refreshToken) {
    throw new NonRetryableOAuthError('انتهت صلاحية جلسة يوتيوب. يرجى إعادة ربط الحساب.');
  }
  const resp = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: process.env['GOOGLE_CLIENT_ID'] || '',
      client_secret: process.env['GOOGLE_CLIENT_SECRET'] || '',
      refresh_token: creds.refreshToken,
    }),
  });
  let data: {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } = {};
  try {
    data = (await resp.json()) as typeof data;
  } catch {
    data = {};
  }
  if (!resp.ok || !data.access_token) {
    const errCode = data.error || '';
    const msg =
      data.error_description ||
      data.error ||
      `فشل تجديد رمز دخول يوتيوب (HTTP ${resp.status}).`;
    if (
      resp.status === 400 ||
      resp.status === 401 ||
      errCode === 'invalid_grant' ||
      errCode === 'unauthorized_client' ||
      errCode === 'invalid_client' ||
      errCode === 'access_denied'
    ) {
      throw new NonRetryableOAuthError(`انتهى أو أُلغي تفويض يوتيوب (${errCode || resp.status}). يرجى إعادة ربط الحساب.`);
    }
    throw new Error(msg);
  }
  saveOAuthCreds({
    ...creds,
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  });
  return data.access_token;
}

export async function fetchAndSaveChannelProfile(accessToken: string): Promise<{
  channelId: string;
  channelTitle: string;
  channelThumbnail: string | null;
}> {
  if (runtime.circuitBreakerOpen || checkSafetyCapAndOpenBreakerIfNeeded(1)) {
    throw new Error(runtime.circuitBreakerReason || 'Quota safety cap is active; channel lookup was blocked before sending a request.');
  }
  const url = `${YT_API_BASE}/channels?part=snippet&mine=true&fields=items(id,snippet(title,thumbnails/default/url))`;
  const resp = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  recordQuotaApiCall({
    endpoint: 'channels.list',
    httpStatus: resp.status,
    note: 'جلب ملف القناة عند الربط',
  });
  runtime.recentBurnTimestamps.push({ ts: Date.now(), units: 1 });

  const json = (await resp.json()) as {
    items?: Array<{
      id?: string;
      snippet?: { title?: string; thumbnails?: { default?: { url?: string } } };
    }>;
    error?: { message?: string };
  };
  if (!resp.ok || !json.items?.[0]?.id) {
    throw new Error(json.error?.message || 'تعذر قراءة بيانات القناة من يوتيوب.');
  }
  const ch = json.items[0];
  return {
    channelId: ch.id!,
    channelTitle: ch.snippet?.title || 'قناة يوتيوب',
    channelThumbnail: ch.snippet?.thumbnails?.default?.url ?? null,
  };
}

function classifyBroadcastState(
  lifeCycle: string | undefined,
): YouTubeConnectionStatus['broadcastState'] {
  switch (lifeCycle) {
    case 'live':
      return 'live';
    case 'liveStarting':
      return 'liveStarting';
    case 'testing':
      return 'testing';
    case 'ready':
      return 'ready';
    case 'created':
      return 'scheduled';
    case 'complete':
    case 'revoked':
      return 'complete';
    default:
      return 'idle';
  }
}

interface RawBroadcastItem {
  id?: string;
  snippet?: { title?: string; liveChatId?: string; scheduledStartTime?: string };
  status?: { lifeCycleStatus?: string };
}

function getBroadcastPriority(lifeCycle: string | undefined): number {
  switch (lifeCycle) {
    case 'live':
      return 1;
    case 'liveStarting':
      return 2;
    case 'testing':
      return 3;
    case 'ready':
      return 4;
    case 'created':
      return 5;
    default:
      return 99; // complete, revoked, or unknown are excluded from active streamList
  }
}

function sortBroadcastCandidates(list: RawBroadcastItem[]): RawBroadcastItem[] {
  return [...list].sort((a, b) => {
    const pa = getBroadcastPriority(a.status?.lifeCycleStatus);
    const pb = getBroadcastPriority(b.status?.lifeCycleStatus);
    if (pa !== pb) return pa - pb;
    const ta = a.snippet?.scheduledStartTime ? Date.parse(a.snippet.scheduledStartTime) : Number.MAX_SAFE_INTEGER;
    const tb = b.snippet?.scheduledStartTime ? Date.parse(b.snippet.scheduledStartTime) : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });
}

async function fetchBroadcastListOnce(
  accessToken: string,
  query: string,
  note: string,
): Promise<RawBroadcastItem[]> {
  if (runtime.circuitBreakerOpen || checkSafetyCapAndOpenBreakerIfNeeded(1)) {
    throw new Error(runtime.circuitBreakerReason || 'Quota safety cap is active; broadcast discovery was blocked before sending a request.');
  }
  const resp = await fetchImpl(`${YT_API_BASE}${query}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });

  recordQuotaApiCall({
    endpoint: 'liveBroadcasts.list',
    httpStatus: resp.status,
    note,
  });
  runtime.recentBurnTimestamps.push({ ts: Date.now(), units: 1 });

  const text = await resp.text();
  let parsed: {
    items?: RawBroadcastItem[];
    error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> };
  } = {};
  try {
    parsed = text ? (JSON.parse(text) as typeof parsed) : {};
  } catch {
    parsed = {};
  }

  if (!resp.ok) {
    const reason = parsed.error?.errors?.[0]?.reason || '';
    const msg = parsed.error?.message || `HTTP ${resp.status}`;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      runtime.circuitBreakerOpen = true;
      runtime.circuitBreakerReason = `تم استنفاد حصة YouTube Data API v3 اليومية (${reason}): ${msg}`;
    }
    runtime.lastError = reason ? `${reason}: ${msg}` : msg;
    broadcastStatus();
    throw new Error(runtime.lastError);
  }

  return parsed.items || [];
}

/**
 * Manual-only broadcast discovery. Never runs automatically in background.
 * Inspects live, liveStarting, testing, ready, and scheduled/created broadcasts while excluding ended ones.
 */
export async function refreshYouTubeBroadcast(): Promise<YouTubeConnectionStatus> {
  if (!getOAuthCreds()) {
    throw new Error('يرجى ربط حساب يوتيوب أولاً.');
  }

  if (runtime.circuitBreakerOpen) {
    broadcastStatus();
    return getYouTubeStatus();
  }
  stopYouTubePolling();
  runtime.lastError = null;
  runtime.broadcastNote = null;
  runtime.nextPageToken = null;
  runtime.streamReconnectCount = 0;
  runtime.consecutiveErrors = 0;
  runtime.consecutiveEmptyStreams = 0;
  runtime.preStartChatUnavailableCount = 0;
  runtime.recentStreamOpens = [];
  runtime.currentReconnectCooldownMs = getSettings().quota.minStreamCycleMs || 10000;
  runtime.firstConnectBacklogSuppressed = false;

  const accessToken = await ensureFreshAccessToken();
  const fields = 'items(id,snippet(title,liveChatId,scheduledStartTime),status(lifeCycleStatus))';
  const mineItems = await fetchBroadcastListOnce(
    accessToken,
    `/liveBroadcasts?part=snippet,status&mine=true&maxResults=50&fields=${encodeURIComponent(fields)}`,
    'فحص الحساب يدوياً لاكتشاف البثوث النشطة والمجدولة',
  );

  let combinedItems = mineItems;
  let activeOrUpcoming = mineItems.filter((b) => getBroadcastPriority(b.status?.lifeCycleStatus) < 99);

  // If mine=true did not yield an active/upcoming broadcast with liveChatId (e.g. >50 old streams or pre-Go-Live Studio draft),
  // run one manual fallback query with broadcastStatus=upcoming (+1 unit only when needed).
  if (!activeOrUpcoming.some((b) => Boolean(b.snippet?.liveChatId?.trim()))) {
    const upcomingItems = await fetchBroadcastListOnce(
      accessToken,
      `/liveBroadcasts?part=snippet,status&broadcastStatus=upcoming&maxResults=25&fields=${encodeURIComponent(fields)}`,
      'فحص تكميلي للبثوث القادمة قبل بدء البث (broadcastStatus=upcoming)',
    );
    const seenIds = new Set(combinedItems.map((i) => i.id).filter(Boolean));
    for (const u of upcomingItems) {
      if (!u.id || !seenIds.has(u.id)) {
        combinedItems.push(u);
      }
    }
    activeOrUpcoming = combinedItems.filter((b) => getBroadcastPriority(b.status?.lifeCycleStatus) < 99);
  }

  const sortedCandidates = sortBroadcastCandidates(activeOrUpcoming);
  runtime.discoveredBroadcasts = sortedCandidates
    .filter((b): b is RawBroadcastItem & { id: string } => Boolean(b.id))
    .map((b) => ({
      id: b.id,
      title: b.snippet?.title || 'بث مباشر',
      state: classifyBroadcastState(b.status?.lifeCycleStatus),
      liveChatId: b.snippet?.liveChatId?.trim() || null,
      scheduledStartTime: b.snippet?.scheduledStartTime || null,
    }));

  const withChat = sortedCandidates.filter((b) => Boolean(b.snippet?.liveChatId?.trim()));
  const withoutChat = sortedCandidates.filter((b) => !b.snippet?.liveChatId?.trim());

  const preferredWithChat = runtime.preferredBroadcastId
    ? withChat.find((b) => b.id === runtime.preferredBroadcastId)
    : undefined;
  const selectedWithChat = preferredWithChat || withChat[0] || null;
  if (selectedWithChat) {
    runtime.broadcastId = selectedWithChat.id || null;
    runtime.preferredBroadcastId = selectedWithChat.id || null;
    runtime.broadcastTitle = selectedWithChat.snippet?.title || 'بث مباشر';
    runtime.broadcastState = classifyBroadcastState(selectedWithChat.status?.lifeCycleStatus);
    runtime.liveChatId = selectedWithChat.snippet?.liveChatId || null;

    const multiNote =
      runtime.discoveredBroadcasts.length > 1
        ? ` (تم العثور على ${runtime.discoveredBroadcasts.length} بثوث متاحة ويمكنك التبديل بينها دون استهلاك حصة إضافية)`
        : '';

    if (runtime.broadcastState === 'live' || runtime.broadcastState === 'liveStarting') {
      runtime.broadcastNote = `تم العثور على البث المباشر ومعرف المحادثة. اتصال streamList يعمل لاستقبال الرسائل.${multiNote}`;
    } else {
      runtime.broadcastNote = `تم العثور على بث (${runtime.broadcastState}) مرتبط بمعرف محادثة (liveChatId). جاهز لاستقبال الرسائل فور إتاحتها من يوتيوب.${multiNote}`;
    }

    if (runtime.liveChatId) {
      const savedResumeToken = getStreamResumeToken(runtime.liveChatId);
      if (savedResumeToken) {
        runtime.nextPageToken = savedResumeToken;
        runtime.firstConnectBacklogSuppressed = true;
      }
      if (getSettings().quota.transportMode === 'streamList') {
        startYouTubePolling();
      }
    }
    broadcastStatus();
    return getYouTubeStatus();
  }

  const preferredWithoutChat = runtime.preferredBroadcastId
    ? withoutChat.find((b) => b.id === runtime.preferredBroadcastId)
    : undefined;
  const pendingWithoutChat = preferredWithoutChat || withoutChat[0] || null;
  if (pendingWithoutChat) {
    runtime.broadcastId = pendingWithoutChat.id || null;
    runtime.broadcastTitle = pendingWithoutChat.snippet?.title || 'بث مجدول';
    runtime.broadcastState = classifyBroadcastState(pendingWithoutChat.status?.lifeCycleStatus);
    runtime.liveChatId = null;
    runtime.broadcastNote = `تم العثور على البث (${runtime.broadcastState}) لكن يوتيوب لم يمنح معرف المحادثة (liveChatId) بعد؛ لن يتم فتح اتصال أو استهلاك حصة حتى تتاح المحادثة وتضغط «فحص الحساب الآن» مجدداً.`;
    broadcastStatus();
    return getYouTubeStatus();
  }

  const hasEndedBroadcast = combinedItems.some((b) =>
    ['complete', 'revoked'].includes(b.status?.lifeCycleStatus || ''),
  );
  runtime.broadcastId = null;
  runtime.broadcastTitle = null;
  runtime.broadcastState = hasEndedBroadcast ? 'complete' : 'idle';
  runtime.liveChatId = null;
  runtime.broadcastNote = hasEndedBroadcast
    ? 'جميع البثوث المكتشفة منتهية؛ لن يتم فتح أي اتصال جديد.'
    : 'لا توجد بثوث مباشرة أو مجدولة في الحساب حالياً.';
  broadcastStatus();
  return getYouTubeStatus();
}

/**
 * Switches active monitoring between already-discovered broadcasts with ZERO extra YouTube API quota calls.
 */
export function selectYouTubeBroadcast(broadcastId: string): YouTubeConnectionStatus {
  if (!getOAuthCreds()) {
    throw new Error('يرجى ربط حساب يوتيوب أولاً.');
  }
  const target = runtime.discoveredBroadcasts.find((b) => b.id === broadcastId);
  if (!target) {
    throw new Error('البث المختار غير موجود في نتائج الفحص الحالية. اضغط «فحص الحساب الآن» لتحديث القائمة.');
  }

  stopYouTubePolling();
  runtime.preferredBroadcastId = target.id;
  runtime.broadcastId = target.id;
  runtime.broadcastTitle = target.title;
  runtime.broadcastState = target.state;
  runtime.liveChatId = target.liveChatId;
  runtime.nextPageToken = null;
  runtime.consecutiveErrors = 0;
  runtime.consecutiveEmptyStreams = 0;
  runtime.recentStreamOpens = [];
  runtime.lastError = null;
  if (runtime.circuitBreakerOpen) return getYouTubeStatus();
  runtime.firstConnectBacklogSuppressed = false;

  if (target.liveChatId) {
    const savedResumeToken = getStreamResumeToken(target.liveChatId);
    if (savedResumeToken) {
      runtime.nextPageToken = savedResumeToken;
      runtime.firstConnectBacklogSuppressed = true;
    }
    runtime.broadcastNote = `تم التبديل إلى البث «${target.title}» دون استهلاك أي حصة إضافية؛ اتصال streamList جاهز.`;
    if (getSettings().quota.transportMode === 'streamList') {
      startYouTubePolling();
    }
  } else {
    runtime.broadcastNote = `تم اختيار البث «${target.title}» (${target.state}) لكن لا يتوفر له liveChatId بعد؛ لن يتم استهلاك حصة حتى تتاح المحادثة.`;
  }

  broadcastStatus();
  return getYouTubeStatus();
}

/**
 * Incremental JSON object extractor supporting both JSON-array streaming ([{...},{...}])
 * and newline-delimited JSON objects ({...}\n{...}) from gRPC-HTTP transcoding.
 */
function createJsonStreamExtractor(onObject: (obj: Record<string, unknown>) => void) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let buffer = '';

  return (chunk: string) => {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i]!;
      if (depth === 0) {
        if (ch === '{') {
          depth = 1;
          inString = false;
          escaped = false;
          buffer = '{';
        }
        continue;
      }

      buffer += ch;
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(buffer) as Record<string, unknown>;
            onObject(parsed);
          } catch {
            // Skip malformed JSON frame
          }
          buffer = '';
        }
      }
    }
  };
}

function parseRunsFromSnippet(snippet: Record<string, unknown>): {
  text: string;
  runs?: ChatMessageRun[];
} {
  const textMessageDetails = snippet['textMessageDetails'] as
    | { messageText?: string }
    | undefined;
  const displayMsg = String(
    textMessageDetails?.messageText || snippet['displayMessage'] || '',
  );
  return { text: displayMsg };
}

interface StreamBatchPayload {
  nextPageToken?: string;
  offlineAt?: string;
  error?: { message?: string; status?: string; errors?: Array<{ reason?: string }> };
  items?: Array<{
    id?: string;
    snippet?: Record<string, unknown>;
    authorDetails?: {
      channelId?: string;
      displayName?: string;
      profileImageUrl?: string;
      isChatOwner?: boolean;
      isChatModerator?: boolean;
      isChatSponsor?: boolean;
    };
  }>;
}

function handleStreamBatch(
  batch: StreamBatchPayload,
): 'continue' | 'offline' | 'quota_error' | 'auth_error' {
  if (batch.error) {
    const reason = batch.error.errors?.[0]?.reason || batch.error.status || '';
    const msg = batch.error.message || 'خطأ في بث streamList';
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'RESOURCE_EXHAUSTED') {
      runtime.circuitBreakerOpen = true;
      runtime.circuitBreakerReason = `تم استنفاد حصة YouTube Data API v3 (${reason}): ${msg}`;
      runtime.lastError = runtime.circuitBreakerReason;
      return 'quota_error';
    }
    if (reason === 'authError' || reason === 'unauthorized' || reason === 'UNAUTHENTICATED') {
      runtime.lastError = `انتهى تفويض يوتيوب (${reason}): ${msg}. يرجى إعادة ربط الحساب.`;
      return 'auth_error';
    }
    runtime.lastError = reason ? `${reason}: ${msg}` : msg;
    return 'continue';
  }

  runtime.lastPollAt = new Date().toISOString();
  runtime.lastError = null;
  runtime.consecutiveErrors = 0;

  if (batch.offlineAt) {
    runtime.broadcastState = 'complete';
    return 'offline';
  }

  const items = batch.items || [];
  runtime.firstConnectBacklogSuppressed = true;
  runtime.preStartChatUnavailableCount = 0;

  // Process and persist every item before committing the resume cursor. If processing
  // fails midway, the previous cursor remains available and YouTube can replay the batch.
  if (items.length === 0) {
    if (batch.nextPageToken && runtime.liveChatId) {
      runtime.nextPageToken = batch.nextPageToken;
      saveStreamResumeToken(runtime.liveChatId, batch.nextPageToken);
    }
    return 'continue';
  }

  const chatScopeId = runtime.liveChatId || 'unknown';
  let donationTriggered = false;
  for (const item of items) {
    const snippet = item.snippet || {};
    const author = item.authorDetails || {};
    const msgType = String(snippet['type'] || '');
    // Stable YouTube IDs are required for deduplication and safe resume. Never invent
    // random IDs for malformed records, because a replay would look like a new message.
    if (!item.id) continue;
    const msgId = item.id;
    const publishedAt = String(snippet['publishedAt'] || new Date().toISOString());

    if (msgType === 'textMessageEvent') {
      // Compare against SQLite persisted IDs: skip previously shown messages, save unseen IDs BEFORE queuing
      if (!markChatMessageSeen(msgId, chatScopeId)) {
        runtime.duplicateMessagesSkipped += 1;
        continue;
      }
      const parsed = parseRunsFromSnippet(snippet);
      const cleanMsg = parsed.text.trim();
      if (cleanMsg) {
        const chatMsg: LiveChatMessage = {
          id: msgId,
          authorChannelId: author.channelId || 'unknown',
          authorName: author.displayName || 'مشاهد',
          authorAvatar: author.profileImageUrl || null,
          isOwner: Boolean(author.isChatOwner),
          isModerator: Boolean(author.isChatModerator),
          isMember: Boolean(author.isChatSponsor),
          message: cleanMsg,
          runs: parsed.runs,
          publishedAt,
          isTest: false,
          charCount: Array.from(cleanMsg).length,
        };
        broadcastRealtime({ type: 'chat_message', message: {
          id: chatMsg.id, authorName: chatMsg.authorName, authorAvatar: chatMsg.authorAvatar,
          authorChannelId: chatMsg.authorChannelId, text: chatMsg.message, publishedAt: chatMsg.publishedAt,
        }});
        runtime.messagesReceivedCount += 1;
      }
      continue;
    }

    const donation = parseYouTubeDonationEvent(msgId, msgType, snippet, author, publishedAt);
    if (donation) {
      const saved = recordRealDonationEvent(donation);
      const seenInserted = markChatMessageSeen(msgId, chatScopeId);
      if (saved.inserted && seenInserted) {
        runtime.messagesReceivedCount += 1;
        donationTriggered = true;
        broadcastRealtime({ type: 'donation_event', event: donation });
      } else {
        runtime.duplicateMessagesSkipped += 1;
      }
    }
  }

  if (donationTriggered) {
    broadcastLeaderboardSnapshots();
  }

  // Commit the cursor only after all messages/events in this batch have been handled.
  if (batch.nextPageToken && runtime.liveChatId) {
    runtime.nextPageToken = batch.nextPageToken;
    saveStreamResumeToken(runtime.liveChatId, batch.nextPageToken);
  }

  return 'continue';
}

function scheduleStreamReconnect(delayMs: number): void {
  if (runtime.reconnectTimer) {
    clearTimeout(runtime.reconnectTimer);
    runtime.reconnectTimer = null;
  }
  if (!runtime.polling || runtime.circuitBreakerOpen || !runtime.liveChatId) return;
  runtime.reconnectTimer = setTimeout(() => {
    void openSingleStreamListConnection();
  }, delayMs);
}

function computeSafeReconnectCooldownMs(
  elapsedSinceOpenMs: number,
  itemsReceivedInStream: number,
  hadError: boolean,
): number {
  const settings = getSettings();
  const minCycleMs = Math.max(5000, settings.quota.minStreamCycleMs || 10000);
  const strategy: StreamLifecycleStrategy = settings.quota.streamLifecycleStrategy || 'quota_saver';

  if (hadError) {
    const errWaitMs = Math.min(60_000, minCycleMs * Math.pow(2, Math.min(runtime.consecutiveErrors, 4)));
    runtime.currentReconnectCooldownMs = errWaitMs;
    return errWaitMs;
  }

  // Record actual measured server stream duration
  runtime.lastStreamDurationMs = elapsedSinceOpenMs;
  runtime.streamDurationsMs = [...runtime.streamDurationsMs.slice(-9), elapsedSinceOpenMs];

  let targetCycleMs = minCycleMs;
  let minGraceFloorMs = strategy === 'fast_chat' ? 1500 : strategy === 'quota_saver' ? 8000 : 5000;

  if (itemsReceivedInStream > 0) {
    // Active chat: reset quiet counter and enforce strategy cooldown floor to avoid 1,800 u/hr burn
    runtime.consecutiveEmptyStreams = 0;
    if (strategy === 'fast_chat') {
      targetCycleMs = minCycleMs;
      minGraceFloorMs = 1500;
    } else if (strategy === 'quota_saver') {
      targetCycleMs = Math.max(minCycleMs, 18000);
      minGraceFloorMs = 8000;
    } else {
      targetCycleMs = Math.max(minCycleMs, 15000);
      minGraceFloorMs = 5000;
    }
  } else {
    runtime.consecutiveEmptyStreams += 1;
    const isLiveNow =
      runtime.broadcastState === 'live' || runtime.broadcastState === 'liveStarting';

    if (strategy === 'fast_chat') {
      targetCycleMs = minCycleMs;
      minGraceFloorMs = 1500;
    } else if (strategy === 'quota_saver') {
      const ceilingMs = Math.max(minCycleMs + 8000, 38000);
      targetCycleMs = Math.min(
        ceilingMs,
        Math.max(minCycleMs, 18000) + runtime.consecutiveEmptyStreams * 5000,
      );
      minGraceFloorMs = 8000;
    } else {
      // 'balanced': active/1st empty live stream waits ~5s after 10s close (~15s cycle -> ~1,200 u/hr max),
      // stepping gently up to 30s cycle (~20s post-close -> ~600 u/hr) during sustained quiet periods.
      const ceilingMs = Math.max(
        minCycleMs + 5000,
        Math.min(35000, settings.quota.maxIdleStreamDelayMs || 30000),
      );
      const quietSteps = isLiveNow
        ? Math.max(0, runtime.consecutiveEmptyStreams - 1)
        : runtime.consecutiveEmptyStreams;
      targetCycleMs = Math.min(ceilingMs, Math.max(minCycleMs, 15000) + quietSteps * 4000);
      minGraceFloorMs = 5000;
    }
  }

  let waitMs = Math.max(minGraceFloorMs, targetCycleMs - elapsedSinceOpenMs);

  // Rapid-reopen circuit guard: triggers if > 6 streamList opens occur in 60 seconds
  const now = Date.now();
  runtime.recentStreamOpens = runtime.recentStreamOpens.filter((t) => now - t < 60_000);
  if (runtime.recentStreamOpens.length >= 7) {
    waitMs = Math.max(waitMs, 25_000);
  }

  runtime.currentReconnectCooldownMs = waitMs;
  return waitMs;
}

async function openSingleStreamListConnection(options?: {
  simulatedElapsedMs?: number;
}): Promise<void> {
  if (!runtime.polling || runtime.streamActive || runtime.circuitBreakerOpen) return;
  if (!getOAuthCreds() || !runtime.liveChatId) {
    stopYouTubePolling();
    return;
  }
  if (checkSafetyCapAndOpenBreakerIfNeeded(5)) return;

  const streamOpenedAt = Date.now();
  runtime.recentStreamOpens.push(streamOpenedAt);

  const controller = new AbortController();
  runtime.abortController = controller;
  runtime.streamActive = true;
  broadcastStatus();

  let endedOffline = false;
  let shouldReconnect = true;
  let hadError = false;
  let waitingForChatStart = false;
  let itemsReceivedInStream = 0;

  try {
    const accessToken = await ensureFreshAccessToken();
    const params = new URLSearchParams({
      liveChatId: runtime.liveChatId,
      part: 'id,snippet,authorDetails',
      maxResults: '200',
    });
    if (runtime.nextPageToken) {
      params.set('pageToken', runtime.nextPageToken);
    }

    const resp = await fetchImpl(`${YT_STREAM_ENDPOINT}?${params.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    recordQuotaApiCall({
      endpoint: 'liveChatMessages.streamList',
      httpStatus: resp.status,
      note: runtime.nextPageToken
        ? 'استئناف بث المحادثة المباشر (nextPageToken)'
        : 'فتح اتصال بث المحادثة المباشر الأول',
    });
    runtime.recentBurnTimestamps.push({ ts: Date.now(), units: 5 });

    if (!resp.ok) {
      const errText = await resp.text();
      let reason = '';
      let msg = `HTTP ${resp.status}`;
      try {
        const errJson = JSON.parse(errText) as {
          error?: { message?: string; errors?: Array<{ reason?: string }> };
        };
        reason = errJson.error?.errors?.[0]?.reason || '';
        msg = errJson.error?.message || msg;
      } catch {
        // Keep HTTP fallback message
      }

      if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
        runtime.circuitBreakerOpen = true;
        runtime.circuitBreakerReason = `تم استنفاد حصة YouTube Data API v3 (${reason}): ${msg}`;
        shouldReconnect = false;
      } else if (resp.status === 401) {
        shouldReconnect = false;
        throw new NonRetryableOAuthError(`انتهت صلاحية تفويض يوتيوب (401): ${msg}. يرجى إعادة ربط الحساب.`);
      } else if (resp.status === 403 || resp.status === 404) {
        if (reason === 'liveChatNotStarted') {
          // The broadcast/chat ID exists, but YouTube has not opened the chat stream yet.
          // Keep the user's one-time manual discovery and retry this SAME chat with a
          // quota-conscious backoff; do not rediscover broadcasts or ask for another scan.
          waitingForChatStart = true;
          runtime.broadcastNote = 'تم العثور على المحادثة، لكن يوتيوب لم يبدأ إتاحة استقبال الرسائل بعد. سنعيد محاولة الاتصال بالمحادثة نفسها بتأخير متدرج، دون إعادة فحص الحساب.';
        } else {
          shouldReconnect = false;
          if (
            reason === 'liveChatNotFound' ||
            reason === 'liveChatDisabled' ||
            reason === 'liveChatEnded'
          ) {
            runtime.broadcastNote = `المحادثة غير متاحة لدى يوتيوب (${reason}). أوقفنا الاتصال؛ لن نعيد فحص الحساب تلقائيًا.`;
          }
        }
      }
      throw new Error(reason ? `${reason}: ${msg}` : msg);
    }

    if (!resp.body) {
      throw new Error('استجابة streamList لا تحتوي على تدفق بيانات.');
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const feed = createJsonStreamExtractor((obj) => {
      const batch = obj as StreamBatchPayload;
      if (batch.items && batch.items.length > 0) {
        itemsReceivedInStream += batch.items.length;
      }
      const outcome = handleStreamBatch(batch);
      if (outcome === 'offline') {
        endedOffline = true;
        shouldReconnect = false;
        controller.abort();
      } else if (outcome === 'quota_error' || outcome === 'auth_error') {
        shouldReconnect = false;
        controller.abort();
      }
      broadcastStatus();
    });

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        feed(decoder.decode(value, { stream: true }));
      }
    }
    const tail = decoder.decode();
    if (tail) feed(tail);

    runtime.streamReconnectCount += 1;
  } catch (err) {
    if (err instanceof NonRetryableOAuthError) {
      shouldReconnect = false;
      hadError = true;
      runtime.consecutiveErrors += 1;
      runtime.lastError = err.message;
    } else if (!controller.signal.aborted) {
      hadError = true;
      runtime.consecutiveErrors += 1;
      runtime.lastError = err instanceof Error ? err.message : 'انقطع اتصال streamList';
    }
  } finally {
    runtime.streamActive = false;
    if (runtime.abortController === controller) {
      runtime.abortController = null;
    }

    if (endedOffline) {
      runtime.polling = false;
      runtime.broadcastState = 'complete';
      broadcastStatus();
    } else if (runtime.polling && shouldReconnect && !runtime.circuitBreakerOpen) {
      const elapsed = options?.simulatedElapsedMs ?? (Date.now() - streamOpenedAt);
      let delay: number;
      if (waitingForChatStart) {
        runtime.preStartChatUnavailableCount += 1;
        // 60s, 120s, 240s, then 300s max. This avoids hammering a chat that
        // YouTube has not opened yet while preserving automatic start after one scan.
        delay = Math.min(300_000, 60_000 * (2 ** Math.min(runtime.preStartChatUnavailableCount - 1, 3)));
        runtime.currentReconnectCooldownMs = delay;
      } else {
        delay = computeSafeReconnectCooldownMs(elapsed, itemsReceivedInStream, hadError);
      }
      broadcastStatus();
      scheduleStreamReconnect(delay);
    } else {
      runtime.polling = false;
      broadcastStatus();
    }
  }
}

function parseYouTubeDonationEvent(
  id: string, type: string, snippet: Record<string, unknown>,
  author: { channelId?: string; displayName?: string; profileImageUrl?: string }, createdAt: string,
): DonationEvent | null {
  return parseYouTubeLiveChatItem({ id, snippet: snippet as any, authorDetails: author }, getSettings().activeStreamSessionId || null);
}

export function startYouTubePolling(): void {
  if (!getOAuthCreds()) return;
  if (runtime.circuitBreakerOpen) return;
  if (!runtime.liveChatId) return;
  if (runtime.polling) return;
  if (!runtime.nextPageToken) {
    const saved = getStreamResumeToken(runtime.liveChatId);
    if (saved) {
      runtime.nextPageToken = saved;
      runtime.firstConnectBacklogSuppressed = true;
    }
  }
  runtime.polling = true;
  scheduleStreamReconnect(100);
  broadcastStatus();
}

export function stopYouTubePolling(): void {
  runtime.polling = false;
  if (runtime.reconnectTimer) {
    clearTimeout(runtime.reconnectTimer);
    runtime.reconnectTimer = null;
  }
  if (runtime.abortController) {
    runtime.abortController.abort();
    runtime.abortController = null;
  }
  runtime.streamActive = false;
  broadcastStatus();
}

export function disconnectYouTubeAccount(): void {
  stopYouTubePolling();
  clearOAuthCreds();
  saveStreamResumeToken('', null);
  runtime.broadcastId = null;
  runtime.broadcastTitle = null;
  runtime.broadcastState = 'idle';
  runtime.broadcastNote = null;
  runtime.discoveredBroadcasts = [];
  runtime.preferredBroadcastId = null;
  runtime.liveChatId = null;
  runtime.nextPageToken = null;
  runtime.lastError = null;
  runtime.streamReconnectCount = 0;
  runtime.messagesReceivedCount = 0;
  runtime.duplicateMessagesSkipped = 0;
  runtime.consecutiveErrors = 0;
  runtime.consecutiveEmptyStreams = 0;
  runtime.preStartChatUnavailableCount = 0;
  runtime.lastStreamDurationMs = null;
  runtime.streamDurationsMs = [];
  runtime.recentStreamOpens = [];
  runtime.circuitBreakerOpen = false;
  runtime.circuitBreakerReason = null;
  broadcastStatus();
}

export function setYouTubeFetchForTests(fn: typeof fetch | null): void {
  fetchImpl = fn || globalThis.fetch;
}

export function resetYouTubeRuntimeForTests(
  overrides?: Partial<
    Pick<
      StreamRuntime,
      | 'polling'
      | 'broadcastId'
      | 'broadcastTitle'
      | 'broadcastState'
      | 'broadcastNote'
      | 'discoveredBroadcasts'
      | 'preferredBroadcastId'
      | 'liveChatId'
      | 'nextPageToken'
      | 'firstConnectBacklogSuppressed'
    >
  >,
): void {
  if (runtime.reconnectTimer) {
    clearTimeout(runtime.reconnectTimer);
    runtime.reconnectTimer = null;
  }
  if (runtime.abortController) {
    runtime.abortController.abort();
    runtime.abortController = null;
  }
  runtime.polling = overrides?.polling ?? false;
  runtime.streamActive = false;
  runtime.broadcastId = overrides?.broadcastId ?? null;
  runtime.broadcastTitle = overrides?.broadcastTitle ?? null;
  runtime.broadcastState = overrides?.broadcastState ?? 'idle';
  runtime.broadcastNote = overrides?.broadcastNote ?? null;
  runtime.discoveredBroadcasts = overrides?.discoveredBroadcasts ?? [];
  runtime.preferredBroadcastId = overrides?.preferredBroadcastId ?? null;
  runtime.liveChatId = overrides?.liveChatId ?? null;
  runtime.nextPageToken = overrides?.nextPageToken ?? null;
  runtime.lastPollAt = null;
  runtime.lastError = null;
  runtime.streamReconnectCount = 0;
  runtime.messagesReceivedCount = 0;
  runtime.duplicateMessagesSkipped = 0;
  runtime.consecutiveErrors = 0;
  runtime.consecutiveEmptyStreams = 0;
  runtime.preStartChatUnavailableCount = 0;
  runtime.lastStreamDurationMs = null;
  runtime.streamDurationsMs = [];
  runtime.currentReconnectCooldownMs = 15000;
  runtime.recentStreamOpens = [];
  runtime.firstConnectBacklogSuppressed = overrides?.firstConnectBacklogSuppressed ?? false;
  runtime.circuitBreakerOpen = false;
  runtime.circuitBreakerReason = null;
  runtime.recentBurnTimestamps = [];
}

export function getYouTubeInternalStateForTests() {
  return {
    polling: runtime.polling,
    streamActive: runtime.streamActive,
    hasReconnectTimer: Boolean(runtime.reconnectTimer),
    broadcastId: runtime.broadcastId,
    discoveredBroadcasts: runtime.discoveredBroadcasts,
    liveChatId: runtime.liveChatId,
    nextPageToken: runtime.nextPageToken,
    lastError: runtime.lastError,
    broadcastNote: runtime.broadcastNote,
    streamReconnectCount: runtime.streamReconnectCount,
    messagesReceivedCount: runtime.messagesReceivedCount,
    duplicateMessagesSkipped: runtime.duplicateMessagesSkipped,
    consecutiveErrors: runtime.consecutiveErrors,
    consecutiveEmptyStreams: runtime.consecutiveEmptyStreams,
    lastStreamDurationMs: runtime.lastStreamDurationMs,
    currentReconnectCooldownMs: runtime.currentReconnectCooldownMs,
    circuitBreakerOpen: runtime.circuitBreakerOpen,
  };
}

export async function runSingleStreamCycleForTests(options?: {
  simulatedElapsedMs?: number;
}): Promise<void> {
  await openSingleStreamListConnection(options);
}

export function buildTestDonationEvent(params: {
  eventType: DonationEventType;
  amountNumeric?: number;
  currency?: string;
  supporterName?: string;
  message?: string;
  giftCount?: number;
}): DonationEvent {
  const settings = getSettings();
  const amount = params.amountNumeric ?? (params.eventType === 'super_chat' ? 150 : params.eventType === 'super_sticker' ? 50 : 0);
  const currency = params.currency ?? 'EGP';
  const giftCount = params.giftCount ?? (params.eventType === 'gift_membership' ? 5 : 0);
  const supporterName = params.supporterName || 'أحمد الداعم (تجربة)';
  const cfg = settings.perEventTypeConfigs[params.eventType];

  let amountDisplay = '';
  if (params.eventType === 'super_chat' || params.eventType === 'super_sticker') {
    amountDisplay = `${amount} ${currency}`;
  } else if (params.eventType === 'new_member' || params.eventType === 'membership_renewal') {
    amountDisplay = 'VIP Supporter';
  } else if (params.eventType === 'gift_membership') {
    amountDisplay = `${giftCount}× VIP Member`;
  } else {
    amountDisplay = '6M · VIP Supporter';
  }

  const rawTemplate = cfg?.messageTemplate || (params.eventType === 'super_chat' ? 'ضيفنا الكريم {name}، خالص الشكر والتقدير على دعمك السخي ({amount} {currency}): {message}' : 'أهلًا وسهلًا بالأستاذ {name}، نورت عائلتنا بانضمامك إلينا.');
  const userMsg = params.message ?? (params.eventType === 'super_sticker' ? '' : 'بالتوفيق في البث المباشر! استمر يا بطل 🔥');

  const message = rawTemplate
    .replace(/\{name\}/g, supporterName)
    .replace(/\{amount\}/g, String(amount))
    .replace(/\{currency\}/g, currency)
    .replace(/\{message\}/g, userMsg)
    .replace(/\{member_level\}/g, 'VIP Supporter')
    .replace(/\{gift_recipient\}/g, `${giftCount} members`);

  return {
    id: `test_${crypto.randomUUID()}`,
    youtubeEventId: `test_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    streamSessionId: null,
    eventType: params.eventType,
    supporterChannelId: 'test_channel',
    supporterName,
    supporterAvatar: null,
    amountDisplay,
    amountNumeric: amount,
    currency,
    message,
    stickerId: params.eventType === 'super_sticker' ? 'youtube_party_sticker_01' : null,
    stickerAltText: params.eventType === 'super_sticker' ? 'Party Hype Sticker' : null,
    stickerUrl:
      params.eventType === 'super_sticker'
        ? `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#22d3ee"/><stop offset=".5" stop-color="#a855f7"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs><rect x="12" y="12" width="216" height="216" rx="48" fill="#111827" stroke="url(#g)" stroke-width="12"/><path d="M120 34l22 48 53 7-39 37 10 53-46-25-46 25 10-53-39-37 53-7z" fill="url(#g)" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><circle cx="120" cy="120" r="17" fill="#fff"/></svg>',
          )}`
        : null,
    giftCount,
    gifterName: params.eventType === 'gift_membership' ? supporterName : null,
    recipientNames:
      params.eventType === 'gift_membership'
        ? ['محمود', 'سارة', 'كريم', 'نور', 'عمر'].slice(0, Math.min(giftCount, 5))
        : undefined,
    memberLevelName:
      params.eventType === 'new_member' || params.eventType === 'membership_renewal' || params.eventType === 'gift_membership'
        ? 'VIP Supporter'
        : null,
    memberMonths: params.eventType === 'member_milestone' ? 6 : null,
    isTest: true,
    intensity: determineIntensity(amount, params.eventType, settings, giftCount),
    animationStyle: cfg?.animationStyle || pickAnimationStyle(settings),
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

