import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { resolveDataDir } from './server/dataDir.ts';
import {
  getDashboardPasscodeHash,
  getLeaderboardData,
  getOAuthCreds,
  getSettings,
  getUploadsDir,
  getChatOverlayConfig,
  saveChatOverlayConfig,
  hasDashboardPasscodeHash,
  listRealEvents,
  regenerateOverlayToken,
  sanitizeSettingsForPublic,
  saveOAuthCreds,
  setDashboardPasscodeHash,
  startNewManualStreamSession,
  updateSettings,
} from './server/db.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createSession,
  deleteSession,
  getCookieOptions,
  getLocalBaseUrl,
  getRedirectUri,
  hashPasscode,
  isAllowedRequestOrigin,
  isLocalHostHeader,
  isValidSession,
  renderOAuthCallbackHtml,
  verifyEnvPasscode,
  verifyPasscodeHash,
} from './server/oauthHelpers.ts';
import {
  authorizeRealtimeConnection,
  broadcastLeaderboardSnapshots,
  broadcastRealtime,
  broadcastSettingsUpdate,
  getCurrentDonorBattle,
  getLastBroadcastedEvent,
  initRealtimeServer,
  isValidOverlayToken,
  registerSseClient,
  setStatusProvider,
  setTestDonorBattle,
} from './server/realtime.ts';
import {
  buildTestDonationEvent,
  disconnectYouTubeAccount,
  fetchAndSaveChannelProfile,
  getYouTubeStatus,
  refreshYouTubeBroadcast,
  isGoogleOAuthConfigured,
  startYouTubePolling,
  getQuotaStatus,
  resetQuotaCircuitBreaker,
} from './server/youtubeService.ts';
import { buildProjectZipBuffer } from './server/zipExport.ts';
import type { AppSettings, DonationEventType, LeaderboardMode } from './src/types/donation.ts';

export const SERVER_HOST = '127.0.0.1' as const;

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

const ALLOWED_UPLOAD_TYPES: Record<string, { ext: string; kind: 'logo' | 'sound' }> = {
  'image/png': { ext: '.png', kind: 'logo' },
  'image/jpeg': { ext: '.jpg', kind: 'logo' },
  'image/webp': { ext: '.webp', kind: 'logo' },
  'image/gif': { ext: '.gif', kind: 'logo' },
  'audio/mpeg': { ext: '.mp3', kind: 'sound' },
  'audio/mp3': { ext: '.mp3', kind: 'sound' },
  'audio/wav': { ext: '.wav', kind: 'sound' },
  'audio/x-wav': { ext: '.wav', kind: 'sound' },
  'audio/ogg': { ext: '.ogg', kind: 'sound' },
  'audio/webm': { ext: '.webm', kind: 'sound' },
};

function matchesMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  switch (mimeType) {
    case 'image/png':
      return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/gif':
      return (
        buf.length >= 6 &&
        (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
          buf.subarray(0, 6).toString('ascii') === 'GIF89a')
      );
    case 'image/webp':
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'audio/wav':
    case 'audio/x-wav':
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    case 'audio/ogg':
      return buf.subarray(0, 4).toString('ascii') === 'OggS';
    case 'audio/webm':
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case 'audio/mpeg':
    case 'audio/mp3':
      return (
        buf.subarray(0, 3).toString('ascii') === 'ID3' ||
        (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0)
      );
    default:
      return false;
  }
}

function decodeStrictBase64Upload(
  mimeType: string,
  rawBase64Input: string,
): { ok: true; buffer: Buffer } | { ok: false; error: string } {
  let payload = rawBase64Input.trim();
  if (payload.startsWith('data:')) {
    const commaIdx = payload.indexOf(',');
    if (commaIdx === -1) {
      return { ok: false, error: 'Malformed data URL payload' };
    }
    const header = payload.slice(5, commaIdx);
    const match = /^([a-zA-Z0-9/+.-]+);base64$/.exec(header);
    if (!match || match[1]?.toLowerCase() !== mimeType.toLowerCase()) {
      return { ok: false, error: 'Data URL MIME mismatch or missing base64 encoding' };
    }
    payload = payload.slice(commaIdx + 1);
  }

  const normalized = payload.replace(/\s+/g, '');
  if (!normalized || normalized.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    return { ok: false, error: 'Malformed Base64 data' };
  }

  const decoded = Buffer.from(normalized, 'base64');
  if (decoded.byteLength === 0 || decoded.byteLength > 6 * 1024 * 1024) {
    return { ok: false, error: 'File size must be between 1 byte and 6 MB' };
  }

  if (decoded.toString('base64') !== normalized) {
    return { ok: false, error: 'Invalid Base64 padding or encoding' };
  }

  if (!matchesMagicBytes(mimeType, decoded)) {
    return { ok: false, error: 'Uploaded file content does not match declared file type' };
  }

  return { ok: true, buffer: decoded };
}

function requireLocalHost(req: Request, res: Response, next: NextFunction): void {
  if (req.headers['x-forwarded-host'] || !isLocalHostHeader(req.headers.host)) {
    res.status(403).json({ error: 'Forbidden host header: localhost required' });
    return;
  }
  next();
}

function requireDashboardSession(req: Request, res: Response, next: NextFunction): void {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!isValidSession(sid)) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

function requireOriginAndSession(req: Request, res: Response, next: NextFunction): void {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  requireDashboardSession(req, res, next);
}

export function createConfiguredApp() {
  const app = express();
  // Do NOT enable trust proxy; bind strictly to 127.0.0.1 and reject forwarded host spoofing
  app.set('trust proxy', false);
  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  setStatusProvider(() => getYouTubeStatus());

  // --- Dashboard Session Authentication ---
  app.get('/api/auth/session', requireLocalHost, (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const envPasscode = (process.env['DASHBOARD_PASSCODE'] || '').trim();
    const hasConfigured = Boolean(envPasscode) || hasDashboardPasscodeHash();
    res.json({
      authenticated: isValidSession(sid),
      setupRequired: !hasConfigured,
      envPasscodeConfigured: Boolean(envPasscode),
    });
  });

  app.post('/api/auth/setup', requireLocalHost, (req, res) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const envPasscode = (process.env['DASHBOARD_PASSCODE'] || '').trim();
    if (envPasscode || hasDashboardPasscodeHash()) {
      res.status(409).json({ error: 'Dashboard passcode is already configured' });
      return;
    }
    const body = (req.body || {}) as { passcode?: unknown };
    if (typeof body.passcode !== 'string') {
      res.status(400).json({ error: 'Passcode is required' });
      return;
    }
    const trimmed = body.passcode.trim();
    if (trimmed.length < 8 || trimmed.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 8 and 128 characters' });
      return;
    }

    setDashboardPasscodeHash(hashPasscode(trimmed));
    const sessionId = createSession();
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...getCookieOptions(req, '/'),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ authenticated: true });
  });

  app.post('/api/auth/login', requireLocalHost, (req, res) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const body = (req.body || {}) as { passcode?: unknown };
    if (typeof body.passcode !== 'string' || !body.passcode.trim()) {
      res.status(400).json({ error: 'Passcode is required' });
      return;
    }

    const candidate = body.passcode.trim();
    const envPasscode = (process.env['DASHBOARD_PASSCODE'] || '').trim();
    let valid = false;

    if (envPasscode) {
      valid = verifyEnvPasscode(candidate, envPasscode);
    } else {
      const storedHash = getDashboardPasscodeHash();
      if (!storedHash) {
        res.status(409).json({ error: 'Initial passcode setup required first' });
        return;
      }
      valid = verifyPasscodeHash(candidate, storedHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid passcode' });
      return;
    }

    const sessionId = createSession();
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...getCookieOptions(req, '/'),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ authenticated: true });
  });

  app.post('/api/auth/session/logout', requireLocalHost, requireOriginAndSession, (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
    res.json({ ok: true });
  });

  // --- OAuth 2.0 Routes (Google / YouTube Data API v3) ---
  app.get('/api/auth/url', requireLocalHost, requireDashboardSession, (req, res) => {
    const clientId = process.env['GOOGLE_CLIENT_ID'];
    if (!clientId) {
      res.status(400).json({
        error: 'GOOGLE_CLIENT_ID is not configured in local .env.',
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...getCookieOptions(req, '/auth/callback'),
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: YOUTUBE_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });

    res.json({ url: `${GOOGLE_AUTH_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], requireLocalHost, async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, getCookieOptions(req, '/auth/callback'));

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    try {
      const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['GOOGLE_CLIENT_ID'] || '',
          client_secret: process.env['GOOGLE_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const profile = await fetchAndSaveChannelProfile(tokenData.access_token);

      saveOAuthCreds({
        channelId: profile.channelId,
        channelTitle: profile.channelTitle,
        channelThumbnail: profile.channelThumbnail,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
        scope: tokenData.scope ?? YOUTUBE_SCOPE,
      });

      const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      if (!isValidSession(existingSid)) {
        const sessionId = createSession();
        res.cookie(SESSION_COOKIE_NAME, sessionId, {
          ...getCookieOptions(req, '/'),
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }

      startYouTubePolling();
      broadcastRealtime({ type: 'status_update', status: getYouTubeStatus() });

      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('YouTube OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
    }
  });

  app.get('/api/youtube/quota', requireLocalHost, requireDashboardSession, (_req, res) => {
    res.json({ ok: true, quotaStatus: getQuotaStatus(), source: 'program-accounted-api-calls' });
  });
  app.post('/api/youtube/quota/reset-protection', requireLocalHost, requireOriginAndSession, (_req, res) => {
    res.json({ ok: true, status: resetQuotaCircuitBreaker() });
  });

  app.get('/api/auth/status', requireLocalHost, requireDashboardSession, (_req, res) => {
    res.json({
      ...getYouTubeStatus(),
      oauthConfigured: isGoogleOAuthConfigured(),
      redirectUri: getRedirectUri('/auth/callback'),
    });
  });

  app.post('/api/auth/logout', requireLocalHost, requireOriginAndSession, (_req, res) => {
    disconnectYouTubeAccount();
    res.json({ ok: true });
  });

  app.post('/api/youtube/refresh-poll', requireLocalHost, requireOriginAndSession, async (_req, res) => {
    try {
      const status = await refreshYouTubeBroadcast();
      res.json({ ok: true, status });
    } catch (err) {
      console.error('Manual YouTube broadcast refresh failed:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر فحص البث حالياً',
        status: getYouTubeStatus(),
      });
    }
  });

  // --- Protected Dashboard Settings & Control Routes ---
  app.get('/api/chat-overlay/config', requireLocalHost, requireDashboardSession, (_req, res) => {
    res.json({ config: getChatOverlayConfig() });
  });

  app.post('/api/chat-overlay/config', requireLocalHost, requireOriginAndSession, (req, res) => {
    const config = req.body as Record<string, unknown> | undefined;
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      res.status(400).json({ error: 'Invalid chat overlay configuration' });
      return;
    }
    const serialized = JSON.stringify(config);
    if (serialized.length > 50000) {
      res.status(413).json({ error: 'Chat overlay configuration is too large' });
      return;
    }
    saveChatOverlayConfig(config);
    broadcastRealtime({ type: 'chat_overlay_config', config });
    res.json({ ok: true });
  });

  app.get('/api/overlay/chat-config', requireLocalHost, (req, res) => {
    const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
    if (!isValidOverlayToken(token)) {
      res.status(401).json({ error: 'Invalid overlay access token' });
      return;
    }
    res.json({ config: getChatOverlayConfig() });
  });

  app.get('/api/settings', requireLocalHost, requireDashboardSession, (_req, res) => {
    res.json(getSettings());
  });

  app.put('/api/settings', requireLocalHost, requireOriginAndSession, (req, res) => {
    const body = req.body as Partial<AppSettings> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid settings payload' });
      return;
    }
    const { overlayToken: _ignored, ...safePatch } = body;
    const updated = updateSettings(safePatch);
    broadcastSettingsUpdate();
    res.json(updated);
  });

  app.post(
    '/api/settings/regenerate-token',
    requireLocalHost,
    requireOriginAndSession,
    (_req, res) => {
      const updated = regenerateOverlayToken();
      broadcastSettingsUpdate();
      res.json(updated);
    },
  );

  app.post('/api/stream/new-session', requireLocalHost, requireOriginAndSession, (_req, res) => {
    const sessionId = startNewManualStreamSession();
    broadcastLeaderboardSnapshots();
    broadcastSettingsUpdate();
    res.json({ sessionId, leaderboard: getLeaderboardData('stream') });
  });

  app.get('/api/leaderboard', requireLocalHost, requireDashboardSession, (req, res) => {
    const modeParam = typeof req.query['mode'] === 'string' ? req.query['mode'] : 'stream';
    const mode: LeaderboardMode =
      modeParam === 'all_time' || modeParam === 'monthly' ? modeParam : 'stream';
    res.json(getLeaderboardData(mode));
  });

  app.get('/api/donor-battle', requireLocalHost, requireDashboardSession, (_req, res) => {
    res.json(getCurrentDonorBattle());
  });

  app.get('/api/events', requireLocalHost, requireDashboardSession, (req, res) => {
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : undefined;
    const typeParam = typeof req.query['type'] === 'string' ? req.query['type'] : 'all';
    const limit = typeof req.query['limit'] === 'string' ? Number(req.query['limit']) : 100;
    res.json({
      events: listRealEvents({
        search,
        eventType: typeParam as DonationEventType | 'all',
        limit: Number.isFinite(limit) ? limit : 100,
      }),
    });
  });

  // --- Protected Test Center & Alert Playback ---
  app.post('/api/test-event', requireLocalHost, requireOriginAndSession, (req, res) => {
    const body = (req.body || {}) as {
      eventType?: DonationEventType;
      amountNumeric?: number;
      currency?: string;
      supporterName?: string;
      message?: string;
      giftCount?: number;
    };
    const validTypes: DonationEventType[] = [
      'super_chat',
      'super_sticker',
      'new_member',
      'gift_membership',
      'membership_renewal',
      'member_milestone',
    ];
    if (!validTypes.includes(body.eventType as DonationEventType)) {
      res.status(400).json({
        error: `Unsupported test event type: ${String(body.eventType || 'missing')}`,
      });
      return;
    }
    const eventType = body.eventType as DonationEventType;

    const testEvent = buildTestDonationEvent({
      eventType,
      amountNumeric: typeof body.amountNumeric === 'number' ? body.amountNumeric : 100,
      currency: typeof body.currency === 'string' ? body.currency.slice(0, 8) : 'EGP',
      supporterName:
        typeof body.supporterName === 'string' ? body.supporterName.slice(0, 80) : undefined,
      message: typeof body.message === 'string' ? body.message.slice(0, 300) : undefined,
      giftCount: typeof body.giftCount === 'number' ? body.giftCount : undefined,
    });

    broadcastRealtime({ type: 'donation_event', event: testEvent });
    res.json({ ok: true, event: testEvent });
  });

  app.post('/api/alerts/replay', requireLocalHost, requireOriginAndSession, (_req, res) => {
    const last = getLastBroadcastedEvent();
    if (!last) {
      res.status(404).json({ error: 'No recent alert to replay' });
      return;
    }
    broadcastRealtime({ type: 'replay_last', event: last });
    res.json({ ok: true, event: last });
  });

  app.post('/api/alerts/clear', requireLocalHost, requireOriginAndSession, (_req, res) => {
    broadcastRealtime({ type: 'clear_alerts' });
    res.json({ ok: true });
  });

  app.post('/api/test-battle', requireLocalHost, requireOriginAndSession, (req, res) => {
    const body = (req.body || {}) as {
      action?: 'rally' | 'reset';
      contenderAName?: string;
      contenderBName?: string;
      amountA?: number;
      amountB?: number;
      currency?: string;
    };

    if (body.action === 'reset') {
      setTestDonorBattle(null);
      res.json({ ok: true, battle: getCurrentDonorBattle() });
      return;
    }

    const nameA = (body.contenderAName || 'كريم الأسطورة').slice(0, 60);
    const nameB = (body.contenderBName || 'يوسف الملك').slice(0, 60);
    const amtA = typeof body.amountA === 'number' && body.amountA >= 0 ? body.amountA : 850;
    const amtB = typeof body.amountB === 'number' && body.amountB >= 0 ? body.amountB : 920;
    const cur = (body.currency || 'EGP').slice(0, 8);

    const prev = getCurrentDonorBattle();
    const aWins = amtA >= amtB;
    const leaderObj = {
      channelId: aWins ? 'test_contender_a' : 'test_contender_b',
      displayName: aWins ? nameA : nameB,
      avatarUrl: null,
      totalAmount: aWins ? amtA : amtB,
      currency: cur,
      totalsByCurrency: { [cur]: aWins ? amtA : amtB },
      eventCount: aWins ? 4 : 5,
    };
    const challengerObj = {
      channelId: aWins ? 'test_contender_b' : 'test_contender_a',
      displayName: aWins ? nameB : nameA,
      avatarUrl: null,
      totalAmount: aWins ? amtB : amtA,
      currency: cur,
      totalsByCurrency: { [cur]: aWins ? amtB : amtA },
      eventCount: aWins ? 5 : 4,
    };

    const combined = leaderObj.totalAmount + challengerObj.totalAmount;
    const share = combined > 0 ? Math.round((leaderObj.totalAmount / combined) * 100) : 50;
    const crownTransferred = Boolean(
      prev.active && prev.leader && prev.leader.channelId !== leaderObj.channelId,
    );

    const testBattle = {
      active: true,
      isTest: true,
      leader: leaderObj,
      challenger: challengerObj,
      gapAmount: Number(Math.abs(amtA - amtB).toFixed(2)),
      gapCurrency: cur,
      leaderSharePercent: Math.min(88, Math.max(50, share)),
      crownTransferred,
      previousLeaderName: crownTransferred ? prev.leader?.displayName || null : null,
      updatedAt: new Date().toISOString(),
    };

    setTestDonorBattle(testBattle);
    res.json({ ok: true, battle: testBattle });
  });

  // --- Protected Custom Logo & Sound Upload Routes ---
  app.post('/api/upload', requireLocalHost, requireOriginAndSession, (req, res) => {
    const body = (req.body || {}) as {
      mimeType?: unknown;
      base64Data?: unknown;
    };
    if (typeof body.mimeType !== 'string' || typeof body.base64Data !== 'string') {
      res.status(400).json({ error: 'Missing or invalid file payload' });
      return;
    }
    const rule = ALLOWED_UPLOAD_TYPES[body.mimeType];
    if (!rule) {
      res.status(400).json({ error: 'Unsupported file type' });
      return;
    }

    const decoded = decodeStrictBase64Upload(body.mimeType, body.base64Data);
    if (!decoded.ok) {
      res.status(400).json({ error: decoded.error });
      return;
    }

    const filename = `${rule.kind}_${crypto.randomUUID()}${rule.ext}`;
    const uploadsDir = path.resolve(getUploadsDir());
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, decoded.buffer);
    res.json({ url: `/api/assets/${filename}`, kind: rule.kind });
  });

  app.get('/api/assets/:filename', requireLocalHost, (req, res) => {
    const rawName = req.params['filename'] || '';
    if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const uploadsDir = path.resolve(getUploadsDir());
    const resolved = path.resolve(uploadsDir, rawName);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.sendFile(resolved);
  });

  // --- OBS Overlay Token-Authenticated Endpoints (Never expose overlayToken) ---
  app.get('/api/overlay/bootstrap', requireLocalHost, (req, res) => {
    const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
    if (!isValidOverlayToken(token)) {
      res.status(401).json({ error: 'Invalid overlay access token' });
      return;
    }
    const modeParam = typeof req.query['mode'] === 'string' ? req.query['mode'] : 'stream';
    const mode: LeaderboardMode =
      modeParam === 'all_time' || modeParam === 'monthly' ? modeParam : 'stream';

    res.json({
      settings: sanitizeSettingsForPublic(getSettings()),
      leaderboard: getLeaderboardData(mode),
      donorBattle: getCurrentDonorBattle(),
      status: getYouTubeStatus(),
      lastEvent: getLastBroadcastedEvent(),
    });
  });

  app.get('/api/events/stream', requireLocalHost, (req, res) => {
    const role = typeof req.query['role'] === 'string' ? req.query['role'] : null;
    const token = typeof req.query['token'] === 'string' ? req.query['token'] : null;
    const auth = authorizeRealtimeConnection(req, role, token);
    if (!auth.authorized) {
      res.status(auth.statusCode).json({ error: auth.reason });
      return;
    }
    registerSseClient(res);
  });

  app.get('/api/overlay/verify', requireLocalHost, requireDashboardSession, (_req, res) => {
    const localBaseUrl = getLocalBaseUrl();
    const settings = getSettings();
    const lb = getLeaderboardData('stream');
    const overlayPaths = [
      '/overlay/alerts',
      '/overlay/leaderboard',
      '/overlay/latest-supporter',
      '/overlay/top-donors',
      '/overlay/donor-battle',
      '/overlay/full-screen-celebration',
    ];

    res.json({
      ok: true,
      mode: 'LOCAL_MODE',
      baseUrl: localBaseUrl,
      oauthCallbackUrl: getRedirectUri('/auth/callback'),
      sqliteReady: Boolean(settings && lb),
      websocketPath: '/ws',
      overlays: overlayPaths.map((p) => ({
        path: p,
        localUrl: `${localBaseUrl}${p}?token=${settings.overlayToken}`,
        ready: true,
      })),
    });
  });

  app.get('/api/download-source', requireLocalHost, requireDashboardSession, (_req, res) => {
    try {
      const zipBuffer = buildProjectZipBuffer(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="obs-donation-party-local.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      console.error('Failed to build source zip:', err);
      res.status(500).json({ error: 'Failed to export project archive' });
    }
  });

  return app;
}

export async function startAppServer(options?: {
  port?: number;
  skipVite?: boolean;
  manageSignals?: boolean;
}): Promise<{ app: express.Express; httpServer: http.Server; port: number }> {
  const app = createConfiguredApp();
  const port = options?.port ?? Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);
  initRealtimeServer(httpServer);

  if (!options?.skipVite) {
    if (process.env['NODE_ENV'] !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve('dist');
      app.use(express.static(distPath));
      app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  if (options?.manageSignals !== false) {
    const pidPath = path.resolve(resolveDataDir(), 'server.pid');
    const cleanupPid = () => {
      try {
        if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
      } catch {
        // Ignore cleanup errors
      }
    };
    process.on('SIGINT', () => {
      cleanupPid();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      cleanupPid();
      process.exit(0);
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(port, SERVER_HOST, () => {
        try {
          fs.mkdirSync(path.dirname(pidPath), { recursive: true });
          fs.writeFileSync(pidPath, String(process.pid), 'utf8');
        } catch {
          // Ignore PID file errors
        }
        resolve();
      });
    });
  } else {
    await new Promise<void>((resolve) => {
      httpServer.listen(port, SERVER_HOST, () => resolve());
    });
  }

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return { app, httpServer, port: actualPort };
}

const isEntryPoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint && process.env['OBS_TEST_NO_AUTOSTART'] !== '1') {
  startAppServer()
    .then(({ port }) => {
      console.log(`OBS DONATION PARTY listening strictly on http://${SERVER_HOST}:${port}`);
      if (getOAuthCreds()) {
        startYouTubePolling();
      }
    })
    .catch((err) => {
      console.error('Fatal server startup error:', err);
      process.exit(1);
    });
}
