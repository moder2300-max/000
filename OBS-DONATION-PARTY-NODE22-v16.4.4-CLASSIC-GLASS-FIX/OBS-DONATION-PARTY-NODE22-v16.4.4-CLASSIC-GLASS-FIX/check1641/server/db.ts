import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  AnimationStyleId,
  AppSettings,
  CustomLayoutPreset,
  DonationEvent,
  DonationEventType,
  DonorBattleContender,
  DonorBattleState,
  IntensityLevel,
  LeaderboardData,
  LeaderboardMode,
  PublicAppSettings,
  SupporterRecord,
  VisualLayoutState,
} from '../src/types/donation.ts';
import { resolveDataDir } from './dataDir.ts';
import { decryptSecret, encryptSecret, warmDecryptSecret } from './tokenCrypto.ts';

const DATA_DIR = resolveDataDir();
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'obs-donation-party.db');
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS quota_daily (
    pt_date_key TEXT PRIMARY KEY, used_units INTEGER NOT NULL DEFAULT 0, calls_total INTEGER NOT NULL DEFAULT 0,
    by_endpoint_json TEXT NOT NULL, recent_calls_json TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS seen_chat_messages (
    id TEXT PRIMARY KEY, live_chat_id TEXT NOT NULL, seen_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_seen_chat_at ON seen_chat_messages(seen_at);
  CREATE TABLE IF NOT EXISTS chat_display_queue (
    queue_id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT NOT NULL UNIQUE,
    payload_json TEXT NOT NULL,
    received_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_display_queue_order ON chat_display_queue(queue_id);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS oauth_credentials (
    id TEXT PRIMARY KEY,
    channel_id TEXT,
    channel_title TEXT,
    channel_thumbnail TEXT,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at INTEGER NOT NULL,
    scope TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stream_sessions (
    id TEXT PRIMARY KEY,
    broadcast_id TEXT,
    broadcast_title TEXT,
    live_chat_id TEXT,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    status TEXT NOT NULL DEFAULT 'active'
  );

  CREATE TABLE IF NOT EXISTS real_events (
    id TEXT PRIMARY KEY,
    youtube_event_id TEXT NOT NULL UNIQUE,
    stream_session_id TEXT,
    event_type TEXT NOT NULL,
    supporter_channel_id TEXT NOT NULL,
    supporter_name TEXT NOT NULL,
    supporter_avatar TEXT,
    amount_display TEXT NOT NULL,
    amount_numeric REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'EGP',
    message TEXT NOT NULL DEFAULT '',
    sticker_id TEXT,
    sticker_alt_text TEXT,
    sticker_url TEXT,
    gift_count INTEGER DEFAULT 0,
    gifter_name TEXT,
    recipient_names_json TEXT,
    member_level_name TEXT,
    member_months INTEGER,
    intensity TEXT NOT NULL,
    animation_style TEXT NOT NULL,
    published_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_real_events_created_at ON real_events(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_real_events_stream ON real_events(stream_session_id);
  CREATE INDEX IF NOT EXISTS idx_real_events_supporter ON real_events(supporter_channel_id);

  CREATE TABLE IF NOT EXISTS supporters (
    channel_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    avatar_url TEXT,
    totals_by_currency_json TEXT NOT NULL,
    primary_currency TEXT NOT NULL DEFAULT 'EGP',
    primary_amount REAL NOT NULL DEFAULT 0,
    event_count INTEGER NOT NULL DEFAULT 0,
    highest_single_amount REAL NOT NULL DEFAULT 0,
    highest_single_currency TEXT NOT NULL DEFAULT 'EGP',
    last_event_type TEXT NOT NULL,
    last_event_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

function sqlParam(value: string | number | bigint | Uint8Array | null | undefined): SQLInputValue {
  return value === undefined ? null : value;
}

export function getDatabase(): DatabaseSync {
  return db;
}

let transactionDepth = 0;

export function runInTransaction<T>(fn: () => T): T {
  const isOuter = transactionDepth === 0;
  const savepoint = `sp_${transactionDepth}`;
  if (isOuter) {
    db.exec('BEGIN IMMEDIATE');
  } else {
    db.exec(`SAVEPOINT ${savepoint}`);
  }
  transactionDepth += 1;
  try {
    const result = fn();
    transactionDepth -= 1;
    if (isOuter) {
      db.exec('COMMIT');
    } else {
      db.exec(`RELEASE SAVEPOINT ${savepoint}`);
    }
    return result;
  } catch (err) {
    transactionDepth -= 1;
    try {
      if (isOuter) {
        db.exec('ROLLBACK');
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      }
    } catch {
      // Ignore rollback errors if SQLite already aborted the transaction
    }
    throw err;
  }
}

export function getUploadsDir(): string {
  return UPLOADS_DIR;
}

function createDefaultSettings(): AppSettings {
  return {
    quota: { dailyLimit: 10000, safetyCapPercent: 90, transportMode: 'streamList', streamLifecycleStrategy: 'quota_saver', minStreamCycleMs: 10000, maxIdleStreamDelayMs: 38000, suppressBacklogOnConnect: false },
    language: 'ar',
    overlayToken: crypto.randomBytes(32).toString('hex'),
    activeStreamSessionId: null,
    enabledEvents: {
      super_chat: true,
      super_sticker: true,
      new_member: true,
      gift_membership: true,
      membership_renewal: true,
      member_milestone: true,
    },
    eventPriorities: {
      gift_membership: 6,
      super_chat: 5,
      membership_renewal: 4,
      member_milestone: 3,
      new_member: 2,
      super_sticker: 1,
    },
    perEventTypeConfigs: {
      new_member: {
        enabled: true,
        title: 'عضو جديد في القناة',
        messageTemplate: 'أهلًا وسهلًا بالأستاذ {name}، نورت عائلتنا بانضمامك إلينا.',
        animationStyle: 'royal_celebration',
        textColor: '#F59E0B',
        backgroundColor: '#1E1B4B',
        durationMs: 6500,
      },
      super_chat: {
        enabled: true,
        title: 'سوبر شات مميز',
        messageTemplate: 'ضيفنا الكريم {name}، خالص الشكر والتقدير على دعمك السخي ({amount} {currency}): {message}',
        animationStyle: 'epic_gold',
        textColor: '#FFFFFF',
        backgroundColor: '#78350F',
        durationMs: 8000,
        minAmount: 0,
      },
      super_sticker: {
        enabled: true,
        title: 'سوبر ستيكر هائل',
        messageTemplate: 'كل الشكر للأستاذ {name} على هذه اللفتة الجميلة ({amount} {currency}).',
        animationStyle: 'neon_bounce',
        textColor: '#38BDF8',
        backgroundColor: '#0F172A',
        durationMs: 6000,
        minAmount: 0,
      },
      gift_membership: {
        enabled: true,
        title: 'إهداء عضويات للمجتمع',
        messageTemplate: 'كل التقدير للأستاذ {name} على إهدائه عضويات لأحد متابعينا.',
        animationStyle: 'crazy_party',
        textColor: '#A855F7',
        backgroundColor: '#4C1D95',
        durationMs: 8500,
      },
      membership_renewal: {
        enabled: true,
        title: 'تجديد العضوية',
        messageTemplate: 'مرحبًا بعودة الأستاذ {name}، شكرًا لاستمرارك معنا.',
        animationStyle: 'lightning_entrance',
        textColor: '#10B981',
        backgroundColor: '#064E3B',
        durationMs: 6500,
      },
      member_milestone: {
        enabled: true,
        title: 'ذكرى ولاء العضو',
        messageTemplate: 'احتفال بمرور أشهر ولاء العضوية للأستاذ {name} ({member_level}).',
        animationStyle: 'cartoon_pop',
        textColor: '#EC4899',
        backgroundColor: '#831843',
        durationMs: 7000,
      },
    },
    visualLayoutConfigs: (() => {
      const defaultState: VisualLayoutState = {
        presetName: 'right_news',
        canvasWidth: 1920,
        canvasHeight: 1080,
        panelBackground: '#141038',
        panelBorderColor: '#00F0FF',
        messageBoxBg: 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)',
        messageBoxBorderColor: '#F472B6',
        messageBoxTextColor: '#FFFFFF',
        neonColorPalette: ['#00F0FF', '#38BDF8', '#A855F7', '#F59E0B'],
        neonAnimationSpeed: 3,
        glowIntensity: 85,
        colorIntensity: 100,
        borderAnimation: 'pulse',
        particleDensity: 'medium',
        snapToGrid: false,
        gridSize: 20,
        lockAspectRatio: false,
        layers: {
          panel: { x: 1280, y: 120, width: 580, height: 440, align: 'right', visible: true, locked: false },
          title: { x: 1320, y: 150, width: 500, height: 50, align: 'right', visible: true, locked: false },
          donorName: { x: 1320, y: 220, width: 500, height: 70, align: 'right', visible: true, locked: false },
          amount: { x: 1320, y: 310, width: 500, height: 60, align: 'right', visible: true, locked: false },
          message: { x: 1320, y: 390, width: 500, height: 120, align: 'right', visible: true, locked: false },
          graphics: { x: 1540, y: 60, width: 140, height: 70, align: 'center', visible: true, locked: false },
          particles: { x: 1200, y: 50, width: 700, height: 600, align: 'center', visible: true, locked: false },
          confetti: { x: 1200, y: 50, width: 700, height: 600, align: 'center', visible: true, locked: false },
        },
      };
      const keys = [
        'default',
        'new_member',
        'super_chat',
        'super_sticker',
        'gift_membership',
        'membership_renewal',
        'member_milestone',
        'large_vip',
      ] as const;
      const record: Record<string, VisualLayoutState> = {};
      for (const k of keys) {
        if (k === 'large_vip') {
          record[k] = {
            ...JSON.parse(JSON.stringify(defaultState)),
            presetName: 'full_screen',
            layers: {
              panel: { x: 260, y: 140, width: 1400, height: 800, align: 'center', visible: true, locked: false },
              title: { x: 360, y: 190, width: 1200, height: 60, align: 'center', visible: true, locked: false },
              donorName: { x: 360, y: 270, width: 1200, height: 130, align: 'center', visible: true, locked: false },
              amount: { x: 360, y: 430, width: 1200, height: 90, align: 'center', visible: true, locked: false },
              message: { x: 360, y: 550, width: 1200, height: 210, align: 'center', visible: true, locked: false },
              graphics: { x: 860, y: 80, width: 200, height: 100, align: 'center', visible: true, locked: false },
              particles: { x: 100, y: 50, width: 1720, height: 980, align: 'center', visible: true, locked: false },
              confetti: { x: 100, y: 50, width: 1720, height: 980, align: 'center', visible: true, locked: false },
            },
          };
        } else {
          record[k] = JSON.parse(JSON.stringify(defaultState));
        }
      }
      return record as Record<DonationEventType | 'large_vip' | 'default', VisualLayoutState>;
    })(),
    customSavedPresets: [],
    minDonationAmount: 0,
    soundEnabled: true,
    animationsEnabled: true,
    masterVolume: 0.85,
    muted: false,
    ttsEnabled: false,
    ttsLanguage: 'ar-EG',
    primaryColor: '#F59E0B',
    secondaryColor: '#38BDF8',
    accentColor: '#A855F7',
    dynamicColors: true,
    fontFamily: 'Alexandria',
    donorNameSize: 54,
    amountSize: 34,
    supportMessageSize: 22,
    animationDurationMs: 6500,
    backgroundEffect: 'glow',
    animationStyle: 'epic_gold',
    randomAnimation: false,
    customSupportMessage: '',
    customBannerTitle: '',
    donorBattleEnabled: true,
    animatedCrownEnabled: true,
    virtualGiftsShowcaseEnabled: true,
    encouragementBannerEnabled: true,
    customEncouragementMessage: '',
    messageBoxBg: 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)',
    messageBoxBorderColor: '#F472B6',
    messageBoxTextColor: '#FFFFFF',
    customLogoUrl: null,
    customSounds: {},
    intensityThresholds: {
      mediumMin: 50,
      largeMin: 500,
    },
  };
}

export function getSettings(): AppSettings {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('app_settings') as
    | { value: string }
    | undefined;
  const defaults = createDefaultSettings();
  if (!row) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
      'app_settings',
      JSON.stringify(defaults),
    );
    return defaults;
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      quota: { ...defaults.quota, ...(parsed.quota || {}) },
      enabledEvents: { ...defaults.enabledEvents, ...(parsed.enabledEvents || {}) },
      eventPriorities: { ...defaults.eventPriorities, ...(parsed.eventPriorities || {}) },
      customSounds: { ...defaults.customSounds, ...(parsed.customSounds || {}) },
      visualLayoutConfigs: {
        ...defaults.visualLayoutConfigs,
        ...(parsed.visualLayoutConfigs || {}),
      },
      customSavedPresets: Array.isArray(parsed.customSavedPresets)
        ? parsed.customSavedPresets
        : defaults.customSavedPresets || [],
      intensityThresholds: {
        ...defaults.intensityThresholds,
        ...(parsed.intensityThresholds || {}),
      },
      settingsRevision:
        typeof parsed.settingsRevision === 'number' && Number.isFinite(parsed.settingsRevision) && parsed.settingsRevision >= 1
          ? Math.floor(parsed.settingsRevision)
          : 1,
    };
  } catch {
    return { ...defaults, settingsRevision: 1 };
  }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const current = getSettings();
  const nextRevision = (current.settingsRevision ?? 1) + 1;
  let nextVisualLayouts = current.visualLayoutConfigs;
  if (patch.visualLayoutConfigs) {
    nextVisualLayouts = { ...current.visualLayoutConfigs };
    for (const key of Object.keys(patch.visualLayoutConfigs) as Array<
      keyof AppSettings['visualLayoutConfigs']
    >) {
      const incoming = patch.visualLayoutConfigs[key];
      if (!incoming) continue;
      const existing = nextVisualLayouts[key];
      const existingTs = existing?.updatedAt ?? 0;
      const incomingTs = incoming.updatedAt ?? 0;
      if (!existing || incomingTs >= existingTs || (incomingTs === 0 && existingTs === 0)) {
        nextVisualLayouts[key] = incoming;
      }
    }
  }
  const { settingsRevision: _ignoredRev, ...safePatch } = patch;
  const next: AppSettings = {
    ...current,
    ...safePatch,
    settingsRevision: nextRevision,
    enabledEvents: { ...current.enabledEvents, ...(safePatch.enabledEvents || {}) },
    eventPriorities: { ...current.eventPriorities, ...(safePatch.eventPriorities || {}) },
    customSounds: { ...current.customSounds, ...(safePatch.customSounds || {}) },
    visualLayoutConfigs: nextVisualLayouts,
    customSavedPresets: safePatch.customSavedPresets !== undefined
      ? safePatch.customSavedPresets
      : current.customSavedPresets,
    intensityThresholds: {
      ...current.intensityThresholds,
      ...(safePatch.intensityThresholds || {}),
    },
  };
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'app_settings',
    JSON.stringify(next),
  );
  return next;
}

export function regenerateOverlayToken(): AppSettings {
  return updateSettings({ overlayToken: crypto.randomBytes(32).toString('hex') });
}

export function sanitizeSettingsForPublic(settings: AppSettings): PublicAppSettings {
  const { overlayToken: _omitted, ...publicSettings } = settings;
  return publicSettings;
}

export function getDashboardPasscodeHash(): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('dashboard_passcode_hash') as
    | { value: string }
    | undefined;
  return row?.value || null;
}

export function hasDashboardPasscodeHash(): boolean {
  return Boolean(getDashboardPasscodeHash());
}

export function setDashboardPasscodeHash(hash: string): void {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'dashboard_passcode_hash',
    hash,
  );
}

export interface StoredOAuthCreds {
  id: string;
  channelId: string | null;
  channelTitle: string | null;
  channelThumbnail: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string | null;
  updatedAt: string;
}

export async function saveOAuthCreds(creds: Omit<StoredOAuthCreds, 'id' | 'updatedAt'>): Promise<StoredOAuthCreds> {
  const existing = getOAuthCreds();
  const next: StoredOAuthCreds = {
    id: 'primary',
    channelId: creds.channelId ?? existing?.channelId ?? null,
    channelTitle: creds.channelTitle ?? existing?.channelTitle ?? null,
    channelThumbnail: creds.channelThumbnail ?? existing?.channelThumbnail ?? null,
    accessToken: creds.accessToken,
    refreshToken: creds.refreshToken ?? existing?.refreshToken ?? null,
    expiresAt: creds.expiresAt,
    scope: creds.scope ?? existing?.scope ?? null,
    updatedAt: new Date().toISOString(),
  };

  // Keep DPAPI subprocess creation bounded: serialize token protection instead of
  // launching multiple PowerShell instances at the same time.
  const encryptedAccessToken = await encryptSecret(next.accessToken);
  const encryptedRefreshToken = next.refreshToken ? await encryptSecret(next.refreshToken) : null;

  db.prepare(`
    INSERT OR REPLACE INTO oauth_credentials
    (id, channel_id, channel_title, channel_thumbnail, access_token, refresh_token, expires_at, scope, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sqlParam(next.id),
    sqlParam(next.channelId),
    sqlParam(next.channelTitle),
    sqlParam(next.channelThumbnail),
    sqlParam(encryptedAccessToken),
    sqlParam(encryptedRefreshToken),
    sqlParam(next.expiresAt),
    sqlParam(next.scope),
    sqlParam(next.updatedAt),
  );
  return next;
}

export async function warmOAuthCredentialCache(): Promise<void> {
  const row = db.prepare('SELECT access_token, refresh_token FROM oauth_credentials WHERE id = ?').get('primary') as
    | { access_token: string; refresh_token: string | null }
    | undefined;
  if (!row) return;
  await warmDecryptSecret(row.access_token);
  if (row.refresh_token) await warmDecryptSecret(row.refresh_token);
}

export function getOAuthCreds(): StoredOAuthCreds | null {
  const row = db.prepare('SELECT * FROM oauth_credentials WHERE id = ?').get('primary') as
    | {
        id: string;
        channel_id: string | null;
        channel_title: string | null;
        channel_thumbnail: string | null;
        access_token: string;
        refresh_token: string | null;
        expires_at: number;
        scope: string | null;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;

  const accessToken = decryptSecret(row.access_token);
  if (!accessToken) return null;
  const refreshToken = decryptSecret(row.refresh_token);

  return {
    id: row.id,
    channelId: row.channel_id,
    channelTitle: row.channel_title,
    channelThumbnail: row.channel_thumbnail,
    accessToken,
    refreshToken,
    expiresAt: row.expires_at,
    scope: row.scope,
    updatedAt: row.updated_at,
  };
}

export function clearOAuthCreds(): void {
  db.prepare('DELETE FROM oauth_credentials WHERE id = ?').run('primary');
}

export function ensureStreamSession(
  broadcastId: string | null,
  broadcastTitle: string | null,
  liveChatId: string | null,
): string {
  if (broadcastId) {
    const existing = db
      .prepare('SELECT id FROM stream_sessions WHERE broadcast_id = ? AND status = ?')
      .get(sqlParam(broadcastId), 'active') as { id: string } | undefined;
    if (existing) {
      db.prepare('UPDATE stream_sessions SET broadcast_title = ?, live_chat_id = ? WHERE id = ?').run(
        sqlParam(broadcastTitle),
        sqlParam(liveChatId),
        sqlParam(existing.id),
      );
      updateSettings({ activeStreamSessionId: existing.id });
      return existing.id;
    }
  }
  const id = `stream_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  runInTransaction(() => {
    db.prepare('UPDATE stream_sessions SET status = ?, ended_at = ? WHERE status = ?').run(
      'ended',
      now,
      'active',
    );
    db.prepare(`
      INSERT INTO stream_sessions (id, broadcast_id, broadcast_title, live_chat_id, started_at, status)
      VALUES (?, ?, ?, ?, ?, 'active')
    `).run(
      sqlParam(id),
      sqlParam(broadcastId),
      sqlParam(broadcastTitle),
      sqlParam(liveChatId),
      sqlParam(now),
    );
  });
  updateSettings({ activeStreamSessionId: id });
  return id;
}

export function startNewManualStreamSession(): string {
  return ensureStreamSession(null, 'بث مباشر جديد / New Stream Session', null);
}

export function hasRealEvent(youtubeEventId: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM real_events WHERE youtube_event_id = ?')
    .get(sqlParam(youtubeEventId));
  return Boolean(row);
}

function mapEventRow(row: Record<string, unknown>): DonationEvent {
  let recipientNames: string[] | undefined;
  if (typeof row.recipient_names_json === 'string' && row.recipient_names_json) {
    try {
      recipientNames = JSON.parse(row.recipient_names_json) as string[];
    } catch {
      recipientNames = undefined;
    }
  }
  return {
    id: String(row.id),
    youtubeEventId: String(row.youtube_event_id),
    streamSessionId: row.stream_session_id ? String(row.stream_session_id) : null,
    eventType: String(row.event_type) as DonationEventType,
    supporterChannelId: String(row.supporter_channel_id),
    supporterName: String(row.supporter_name),
    supporterAvatar: row.supporter_avatar ? String(row.supporter_avatar) : null,
    amountDisplay: String(row.amount_display),
    amountNumeric: Number(row.amount_numeric || 0),
    currency: String(row.currency || 'EGP'),
    message: String(row.message || ''),
    stickerId: row.sticker_id ? String(row.sticker_id) : null,
    stickerAltText: row.sticker_alt_text ? String(row.sticker_alt_text) : null,
    stickerUrl: row.sticker_url ? String(row.sticker_url) : null,
    giftCount: Number(row.gift_count || 0),
    gifterName: row.gifter_name ? String(row.gifter_name) : null,
    recipientNames,
    memberLevelName: row.member_level_name ? String(row.member_level_name) : null,
    memberMonths:
      row.member_months !== null && row.member_months !== undefined ? Number(row.member_months) : null,
    isTest: false,
    intensity: String(row.intensity) as IntensityLevel,
    animationStyle: String(row.animation_style) as AnimationStyleId,
    publishedAt: String(row.published_at),
    createdAt: String(row.created_at),
  };
}

/**
 * Persists a REAL YouTube support event atomically using explicit SQLite transactions
 * (BEGIN IMMEDIATE / COMMIT / ROLLBACK) and updates persistent supporter records.
 * Test events must NEVER call this function.
 */
export function recordRealDonationEvent(event: DonationEvent): { inserted: boolean; event: DonationEvent } {
  if (event.isTest) {
    throw new Error('Test events cannot be saved to real supporter database');
  }

  return runInTransaction(() => {
    const existing = db
      .prepare('SELECT id FROM real_events WHERE youtube_event_id = ?')
      .get(sqlParam(event.youtubeEventId));
    if (existing) {
      return { inserted: false, event };
    }

    db.prepare(`
      INSERT INTO real_events (
        id, youtube_event_id, stream_session_id, event_type, supporter_channel_id,
        supporter_name, supporter_avatar, amount_display, amount_numeric, currency,
        message, sticker_id, sticker_alt_text, sticker_url, gift_count, gifter_name,
        recipient_names_json, member_level_name, member_months, intensity, animation_style,
        published_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sqlParam(event.id),
      sqlParam(event.youtubeEventId),
      sqlParam(event.streamSessionId),
      sqlParam(event.eventType),
      sqlParam(event.supporterChannelId),
      sqlParam(event.supporterName),
      sqlParam(event.supporterAvatar),
      sqlParam(event.amountDisplay),
      sqlParam(event.amountNumeric),
      sqlParam(event.currency),
      sqlParam(event.message),
      sqlParam(event.stickerId),
      sqlParam(event.stickerAltText),
      sqlParam(event.stickerUrl),
      sqlParam(event.giftCount ?? 0),
      sqlParam(event.gifterName),
      sqlParam(event.recipientNames ? JSON.stringify(event.recipientNames) : null),
      sqlParam(event.memberLevelName),
      sqlParam(event.memberMonths),
      sqlParam(event.intensity),
      sqlParam(event.animationStyle),
      sqlParam(event.publishedAt),
      sqlParam(event.createdAt),
    );

    const supRow = db
      .prepare('SELECT * FROM supporters WHERE channel_id = ?')
      .get(sqlParam(event.supporterChannelId)) as
      | {
          channel_id: string;
          totals_by_currency_json: string;
          primary_currency: string;
          primary_amount: number;
          event_count: number;
          highest_single_amount: number;
          highest_single_currency: string;
          created_at: string;
        }
      | undefined;

    const totals: Record<string, number> = supRow
      ? (JSON.parse(supRow.totals_by_currency_json) as Record<string, number>)
      : {};

    if (event.amountNumeric > 0) {
      totals[event.currency] = Number(((totals[event.currency] || 0) + event.amountNumeric).toFixed(2));
    }

    const primaryCurrency = Object.keys(totals)[0] || event.currency || 'EGP';
    const primaryAmount = totals[primaryCurrency] || 0;
    const prevHighest = supRow?.highest_single_amount || 0;
    const isNewHighest = event.amountNumeric > prevHighest;

    db.prepare(`
      INSERT OR REPLACE INTO supporters (
        channel_id, display_name, avatar_url, totals_by_currency_json,
        primary_currency, primary_amount, event_count,
        highest_single_amount, highest_single_currency,
        last_event_type, last_event_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sqlParam(event.supporterChannelId),
      sqlParam(event.supporterName),
      sqlParam(event.supporterAvatar),
      sqlParam(JSON.stringify(totals)),
      sqlParam(primaryCurrency),
      sqlParam(primaryAmount),
      sqlParam((supRow?.event_count || 0) + 1),
      sqlParam(isNewHighest ? event.amountNumeric : prevHighest),
      sqlParam(isNewHighest ? event.currency : supRow?.highest_single_currency || event.currency),
      sqlParam(event.eventType),
      sqlParam(event.publishedAt),
      sqlParam(supRow?.created_at || event.createdAt),
    );

    return { inserted: true, event };
  });
}

export function listRealEvents(options?: {
  search?: string;
  eventType?: DonationEventType | 'all';
  limit?: number;
}): DonationEvent[] {
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);
  const clauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (options?.eventType && options.eventType !== 'all') {
    clauses.push('event_type = ?');
    params.push(options.eventType);
  }
  if (options?.search && options.search.trim()) {
    const q = `%${options.search.trim()}%`;
    clauses.push('(supporter_name LIKE ? OR message LIKE ? OR supporter_channel_id LIKE ?)');
    params.push(q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM real_events ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...params, limit) as Record<string, unknown>[];

  return rows.map(mapEventRow);
}

export function getLeaderboardData(mode: LeaderboardMode = 'stream'): LeaderboardData {
  const settings = getSettings();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  let whereClause = '';
  const params: SQLInputValue[] = [];

  if (mode === 'stream') {
    if (settings.activeStreamSessionId) {
      whereClause = 'WHERE stream_session_id = ?';
      params.push(settings.activeStreamSessionId);
    } else {
      const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      whereClause = 'WHERE created_at >= ?';
      params.push(last24h);
    }
  } else if (mode === 'monthly') {
    whereClause = 'WHERE created_at >= ?';
    params.push(monthStart);
  }

  const rows = db
    .prepare(`SELECT * FROM real_events ${whereClause} ORDER BY created_at DESC`)
    .all(...params) as Record<string, unknown>[];

  const events = rows.map(mapEventRow);
  const supporterMap = new Map<string, SupporterRecord>();
  const streamTotalsByCurrency: Record<string, number> = {};
  let highestSingle: DonationEvent | null = null;

  for (const ev of events) {
    if (ev.amountNumeric > 0) {
      streamTotalsByCurrency[ev.currency] = Number(
        ((streamTotalsByCurrency[ev.currency] || 0) + ev.amountNumeric).toFixed(2),
      );
      if (!highestSingle || ev.amountNumeric > highestSingle.amountNumeric) {
        highestSingle = ev;
      }
    }

    const existing = supporterMap.get(ev.supporterChannelId);
    if (!existing) {
      const totals: Record<string, number> = {};
      if (ev.amountNumeric > 0) {
        totals[ev.currency] = Number(ev.amountNumeric.toFixed(2));
      }
      supporterMap.set(ev.supporterChannelId, {
        channelId: ev.supporterChannelId,
        displayName: ev.supporterName,
        avatarUrl: ev.supporterAvatar,
        totalsByCurrency: totals,
        primaryCurrency: ev.currency,
        primaryAmount: ev.amountNumeric,
        eventCount: 1,
        highestSingleAmount: ev.amountNumeric,
        highestSingleCurrency: ev.currency,
        lastEventType: ev.eventType,
        lastEventAt: ev.publishedAt,
      });
    } else {
      if (ev.amountNumeric > 0) {
        existing.totalsByCurrency[ev.currency] = Number(
          ((existing.totalsByCurrency[ev.currency] || 0) + ev.amountNumeric).toFixed(2),
        );
      }
      existing.eventCount += 1;
      existing.primaryAmount = existing.totalsByCurrency[existing.primaryCurrency] || existing.primaryAmount;
      if (ev.amountNumeric > existing.highestSingleAmount) {
        existing.highestSingleAmount = ev.amountNumeric;
        existing.highestSingleCurrency = ev.currency;
      }
    }
  }

  const sorted = Array.from(supporterMap.values())
    .sort((a, b) => {
      const sumA = Object.values(a.totalsByCurrency).reduce((acc, v) => acc + v, 0);
      const sumB = Object.values(b.totalsByCurrency).reduce((acc, v) => acc + v, 0);
      if (sumB !== sumA) return sumB - sumA;
      return b.eventCount - a.eventCount;
    })
    .slice(0, 10);

  return {
    mode,
    top10: sorted,
    latestSupporter: events[0] ?? null,
    highestSingle,
    streamTotalsByCurrency,
    totalEventsCount: events.length,
  };
}

function toBattleContender(rec: SupporterRecord): DonorBattleContender {
  const totalAmount = Object.values(rec.totalsByCurrency).reduce((acc, v) => acc + v, 0);
  return {
    channelId: rec.channelId,
    displayName: rec.displayName,
    avatarUrl: rec.avatarUrl,
    totalAmount: Number(totalAmount.toFixed(2)),
    currency: rec.primaryCurrency || 'EGP',
    totalsByCurrency: rec.totalsByCurrency,
    eventCount: rec.eventCount,
  };
}

export function getDonorBattleState(
  mode: LeaderboardMode = 'stream',
  previousLeaderChannelId?: string | null,
  previousLeaderName?: string | null,
): DonorBattleState {
  const settings = getSettings();
  const lb = getLeaderboardData(mode);
  if (!settings.donorBattleEnabled || lb.top10.length < 2) {
    return {
      active: false,
      isTest: false,
      leader: lb.top10[0] ? toBattleContender(lb.top10[0]) : null,
      challenger: null,
      gapAmount: 0,
      gapCurrency: lb.top10[0]?.primaryCurrency || 'EGP',
      leaderSharePercent: 100,
      crownTransferred: false,
      previousLeaderName: null,
      updatedAt: new Date().toISOString(),
    };
  }

  const leader = toBattleContender(lb.top10[0]!);
  const challenger = toBattleContender(lb.top10[1]!);
  const leaderMetric = leader.totalAmount > 0 ? leader.totalAmount : leader.eventCount;
  const challengerMetric =
    challenger.totalAmount > 0 ? challenger.totalAmount : challenger.eventCount;
  const combined = leaderMetric + challengerMetric;
  const share = combined > 0 ? Math.round((leaderMetric / combined) * 100) : 50;
  const crownTransferred = Boolean(
    previousLeaderChannelId && previousLeaderChannelId !== leader.channelId,
  );

  return {
    active: true,
    isTest: false,
    leader,
    challenger,
    gapAmount: Number(Math.max(0, leaderMetric - challengerMetric).toFixed(2)),
    gapCurrency: leader.currency,
    leaderSharePercent: Math.min(88, Math.max(50, share)),
    crownTransferred,
    previousLeaderName: crownTransferred ? (previousLeaderName ?? null) : null,
    updatedAt: new Date().toISOString(),
  };
}


// v23 quota ledger: YouTube quota days reset at midnight Pacific Time.
const QUOTA_COSTS: Record<string, number> = {
  'liveChatMessages.streamList': 5, 'liveChatMessages.list': 5,
  'liveBroadcasts.list': 1, 'channels.list': 1,
};
const QUOTA_ENDPOINTS = Object.keys(QUOTA_COSTS);
function emptyQuotaStats(): Record<string, {calls:number;units:number;unitCost:number;lastCallAt:string|null}> {
  return Object.fromEntries(QUOTA_ENDPOINTS.map((k) => [k,{calls:0,units:0,unitCost:QUOTA_COSTS[k]!,lastCallAt:null}]));
}
export function getPtDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function getQuotaDayRecord(ptDateKey = getPtDateKey()): any {
  const row = db.prepare('SELECT * FROM quota_daily WHERE pt_date_key = ?').get(ptDateKey) as any;
  if (!row) return {ptDateKey,usedUnits:0,callsTotal:0,byEndpoint:emptyQuotaStats(),recentCalls:[]};
  let byEndpoint:any = emptyQuotaStats(); let recentCalls:any[]=[];
  try { byEndpoint={...byEndpoint,...JSON.parse(row.by_endpoint_json)}; } catch {}
  try { recentCalls=JSON.parse(row.recent_calls_json)||[]; } catch {}
  return {ptDateKey,usedUnits:Number(row.used_units||0),callsTotal:Number(row.calls_total||0),byEndpoint,recentCalls};
}
export function saveQuotaDayRecord(record:any): void {
  db.prepare(`INSERT OR REPLACE INTO quota_daily(pt_date_key,used_units,calls_total,by_endpoint_json,recent_calls_json,updated_at) VALUES(?,?,?,?,?,?)`)
    .run(record.ptDateKey,record.usedUnits,record.callsTotal,JSON.stringify(record.byEndpoint),JSON.stringify(record.recentCalls.slice(0,60)),new Date().toISOString());
}
export function recordQuotaApiCall(params:{endpoint:any;httpStatus:number;note:string;unitsOverride?:number}): any {
  const day=getQuotaDayRecord(); const units=params.unitsOverride ?? QUOTA_COSTS[params.endpoint] ?? 0;
  if (!units) return day;
  day.usedUnits+=units; day.callsTotal+=1;
  const stat=day.byEndpoint[params.endpoint] || (day.byEndpoint[params.endpoint]={calls:0,units:0,unitCost:units,lastCallAt:null});
  stat.calls+=1; stat.units+=units; stat.lastCallAt=new Date().toISOString();
  day.recentCalls.unshift({id:crypto.randomUUID(),endpoint:params.endpoint,units,httpStatus:params.httpStatus,note:params.note,timestamp:new Date().toISOString()});
  day.recentCalls=day.recentCalls.slice(0,60); saveQuotaDayRecord(day); return day;
}
export function markChatMessageSeen(id: string, liveChatId: string): boolean {
  const res = db
    .prepare('INSERT OR IGNORE INTO seen_chat_messages(id,live_chat_id,seen_at) VALUES(?,?,?)')
    .run(id, liveChatId, Date.now());
  return Number(res.changes) > 0;
}
export function pruneOldSeenChatMessages(maxAgeMs = 48 * 3600 * 1000): number {
  const cutoff = Date.now() - maxAgeMs;
  const res = db.prepare('DELETE FROM seen_chat_messages WHERE seen_at < ?').run(cutoff);
  return Number(res.changes || 0);
}
export function saveStreamResumeToken(liveChatId:string,nextPageToken:string|null):void {
  db.prepare('INSERT OR REPLACE INTO app_state(key,value) VALUES(?,?)').run('stream_resume',JSON.stringify({liveChatId,nextPageToken,updatedAt:Date.now()}));
}
export function getStreamResumeToken(liveChatId:string):string|null {
  const row=db.prepare('SELECT value FROM app_state WHERE key=?').get('stream_resume') as {value:string}|undefined;
  if(!row) return null; try { const p=JSON.parse(row.value); return p.liveChatId===liveChatId ? (p.nextPageToken||null) : null; } catch { return null; }
}

export interface PersistedBroadcastState {
  broadcastId: string | null;
  broadcastTitle: string | null;
  broadcastState: string;
  liveChatId: string | null;
  preferredBroadcastId: string | null;
  updatedAt: number;
}

export function saveActiveBroadcastState(state: PersistedBroadcastState): void {
  db.prepare('INSERT OR REPLACE INTO app_state(key,value) VALUES(?,?)').run(
    'active_broadcast_state',
    JSON.stringify(state),
  );
}

export function getActiveBroadcastState(): PersistedBroadcastState | null {
  const row = db
    .prepare('SELECT value FROM app_state WHERE key = ?')
    .get('active_broadcast_state') as { value: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value) as PersistedBroadcastState;
  } catch {
    return null;
  }
}

export function clearActiveBroadcastState(): void {
  db.prepare('DELETE FROM app_state WHERE key = ?').run('active_broadcast_state');
}


// Persisted live-chat overlay editor configuration (separate from global donation settings).
export function getChatOverlayConfig(): Record<string, unknown> | null {
  const row = db.prepare("SELECT value FROM app_state WHERE key = 'chat_overlay_config'").get() as { value: string } | undefined;
  if (!row) return null;
  try { return JSON.parse(row.value) as Record<string, unknown>; } catch { return null; }
}

export function saveChatOverlayConfig(config: Record<string, unknown>): void {
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('chat_overlay_config', ?)").run(JSON.stringify(config));
}


export interface QueuedChatMessage {
  id: string;
  authorName: string;
  authorAvatar: string | null;
  authorChannelId: string | null;
  text: string;
  publishedAt: string;
  kind?: 'chat' | 'donation' | 'system';
  amountDisplay?: string;
}

/** Persist an incoming chat message for the single-message OBS display worker. */
export function enqueueChatDisplayMessage(message: QueuedChatMessage): boolean {
  if (!message.id || !message.text) return false;
  const result = db.prepare(
    'INSERT OR IGNORE INTO chat_display_queue(message_id, payload_json, received_at) VALUES(?, ?, ?)',
  ).run(message.id, JSON.stringify(message), Date.now());
  return Number(result.changes) > 0;
}

/** Return the oldest not-yet-acknowledged message without removing it. */
export function getNextChatDisplayMessage(): QueuedChatMessage | null {
  const row = db.prepare(
    'SELECT payload_json FROM chat_display_queue ORDER BY queue_id ASC LIMIT 1',
  ).get() as { payload_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.payload_json) as QueuedChatMessage;
  } catch {
    // A corrupt queue row must not permanently block all later messages.
    db.prepare('DELETE FROM chat_display_queue WHERE queue_id = (SELECT queue_id FROM chat_display_queue ORDER BY queue_id ASC LIMIT 1)').run();
    return getNextChatDisplayMessage();
  }
}

/** Delete only the current head after the overlay confirms its display duration ended. */
export function acknowledgeChatDisplayMessage(messageId: string): boolean {
  const existing = db.prepare(
    'SELECT message_id FROM chat_display_queue WHERE message_id = ?',
  ).get(messageId) as { message_id: string } | undefined;
  // Idempotent ACK: if the response to a prior successful delete was lost, retry succeeds.
  if (!existing) return true;
  const head = db.prepare(
    'SELECT message_id FROM chat_display_queue ORDER BY queue_id ASC LIMIT 1',
  ).get() as { message_id: string } | undefined;
  if (!head || head.message_id !== messageId) return false;
  const result = db.prepare('DELETE FROM chat_display_queue WHERE message_id = ?').run(messageId);
  return Number(result.changes) > 0;
}

export function getChatDisplayQueueCount(): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM chat_display_queue').get() as { count: number };
  return Number(row.count || 0);
}
