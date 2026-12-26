import crypto from 'node:crypto';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  getDonorBattleState,
  getLeaderboardData,
  getSettings,
  sanitizeSettingsForPublic,
} from './db.ts';
import {
  SESSION_COOKIE_NAME,
  isLocalHostHeader,
  isLocalOriginUrl,
  isValidSession,
  parseCookieHeader,
} from './oauthHelpers.ts';
import type {
  DonationEvent,
  DonorBattleState,
  ObsSyncSummary,
  PublicAppSettings,
  RealtimeClientsSummary,
  YouTubeConnectionStatus,
} from '../src/types/donation.ts';

export type RealtimeMessage =
  | {
      type: 'init';
      settings: PublicAppSettings;
      status: YouTubeConnectionStatus;
      donorBattle: DonorBattleState;
      latestSeq: number;
    }
  | { type: 'keepalive'; ts: number; latestSeq?: number }
  | { type: 'donation_event'; event: DonationEvent; seq?: number }
  | { type: 'chat_message'; message: LiveChatComment; seq?: number }
  | { type: 'settings_update'; settings: PublicAppSettings; revision?: number }
  | { type: 'status_update'; status: YouTubeConnectionStatus }
  | { type: 'leaderboard_update'; mode: 'stream' | 'all_time' | 'monthly' }
  | { type: 'donor_battle_update'; battle: DonorBattleState }
  | { type: 'replay_last'; event: DonationEvent }
  | { type: 'clear_alerts' }
  | { type: 'chat_overlay_config'; config: Record<string, unknown> };

export interface LiveChatComment {
  id: string;
  seq?: number;
  authorName: string;
  authorAvatar: string | null;
  authorChannelId: string | null;
  text: string;
  publishedAt: string;
}

const wsClients = new Set<WebSocket>();
const wsClientRoles = new WeakMap<WebSocket, 'dashboard' | 'overlay'>();
const wsAppliedRevisions = new WeakMap<WebSocket, number>();
const wsMissedPings = new WeakMap<WebSocket, number>();
const sseClients = new Set<Response>();
const sseClientRoles = new WeakMap<Response, 'dashboard' | 'overlay'>();

let eventSeqCounter = 0;
let messagesDispatchedCount = 0;
let lastDispatchedAt: string | null = null;
let lastOverlayAckAt: string | null = null;
let lastOverlayEventAt: string | null = null;
let lastOverlayEventSeq = 0;
let lastKnownObsAppliedRevision = 0;
let lastObsAckNotifyAt = 0;

export function getRealtimeClientsSummary(): RealtimeClientsSummary {
  let wsDashboard = 0;
  let wsOverlay = 0;
  for (const client of Array.from(wsClients)) {
    if (client.readyState !== WebSocket.OPEN) continue;
    const role = wsClientRoles.get(client);
    if (role === 'dashboard') {
      wsDashboard += 1;
    } else {
      wsOverlay += 1;
    }
  }
  return {
    wsTotal: wsDashboard + wsOverlay,
    wsDashboard,
    wsOverlay,
    sseTotal: sseClients.size,
  };
}

export function getObsSyncSummary(): ObsSyncSummary {
  const savedRevision = getSettings().settingsRevision ?? 1;
  let obsConnectedCount = 0;
  let minConnectedRevision = Number.POSITIVE_INFINITY;
  let maxConnectedRevision = 0;
  for (const client of Array.from(wsClients)) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (wsClientRoles.get(client) !== 'overlay') continue;
    obsConnectedCount += 1;
    const rev = wsAppliedRevisions.get(client) ?? 0;
    if (rev < minConnectedRevision) minConnectedRevision = rev;
    if (rev > maxConnectedRevision) maxConnectedRevision = rev;
  }
  const obsAppliedRevision =
    obsConnectedCount > 0 ? (minConnectedRevision === Number.POSITIVE_INFINITY ? 0 : minConnectedRevision) : lastKnownObsAppliedRevision;
  const synced =
    obsConnectedCount > 0
      ? obsAppliedRevision >= savedRevision
      : false;
  return {
    savedRevision,
    obsAppliedRevision: obsConnectedCount > 0 ? Math.max(obsAppliedRevision, maxConnectedRevision === savedRevision ? obsAppliedRevision : maxConnectedRevision) : lastKnownObsAppliedRevision,
    obsConnectedCount,
    synced,
    lastObsAckAt: lastOverlayAckAt,
    lastObsEventAt: lastOverlayEventAt,
    lastObsEventSeq: lastOverlayEventSeq,
  };
}

export function getDispatcherDiagnostics() {
  return {
    latestSeq: eventSeqCounter,
    messagesDispatchedCount,
    lastDispatchedAt,
    obsSync: getObsSyncSummary(),
  };
}

function notifyRealtimeClientsChanged(force = false): void {
  if (!statusProvider) return;
  const now = Date.now();
  if (!force && now - lastObsAckNotifyAt < 250) return;
  lastObsAckNotifyAt = now;
  const nextStatus = statusProvider();
  broadcastRealtime({ type: 'status_update', status: nextStatus });
}

export function recordOverlayAck(
  payload: { kind: 'settings' | 'event'; revision?: number; seq?: number },
  socket?: WebSocket,
): void {
  const nowIso = new Date().toISOString();
  const currentSettings = getSettings();
  const savedRevision = currentSettings.settingsRevision ?? 1;

  if (payload.kind === 'settings') {
    const ackRev =
      typeof payload.revision === 'number' && Number.isFinite(payload.revision) && payload.revision >= 0
        ? Math.floor(payload.revision)
        : 0;
    lastOverlayAckAt = nowIso;
    if (socket) {
      wsAppliedRevisions.set(socket, ackRev);
    }
    if (ackRev > lastKnownObsAppliedRevision || ackRev === savedRevision) {
      lastKnownObsAppliedRevision = ackRev;
    }
    // Auto-resync if OBS reports an older revision than the server's authoritative savedRevision
    if (socket && socket.readyState === WebSocket.OPEN && ackRev < savedRevision) {
      const resyncMsg: RealtimeMessage = {
        type: 'settings_update',
        settings: sanitizeSettingsForPublic(currentSettings),
        revision: savedRevision,
      };
      try {
        socket.send(JSON.stringify(resyncMsg));
      } catch {
        safeTerminateWs(socket);
      }
    }
    notifyRealtimeClientsChanged(ackRev >= savedRevision);
  } else if (payload.kind === 'event') {
    lastOverlayEventAt = nowIso;
    if (typeof payload.seq === 'number' && Number.isFinite(payload.seq) && payload.seq > lastOverlayEventSeq) {
      lastOverlayEventSeq = Math.floor(payload.seq);
    }
    notifyRealtimeClientsChanged(false);
  }
}

export function resetDispatcherForTests(): void {
  eventSeqCounter = 0;
  messagesDispatchedCount = 0;
  lastDispatchedAt = null;
  lastOverlayAckAt = null;
  lastOverlayEventAt = null;
  lastOverlayEventSeq = 0;
  lastKnownObsAppliedRevision = 0;
}

let lastBroadcastedEvent: DonationEvent | null = null;
let lastRealLeaderId: string | null = null;
let lastRealLeaderName: string | null = null;
let activeTestBattle: DonorBattleState | null = null;
let statusProvider: (() => YouTubeConnectionStatus) | null = null;

function buildFallbackStatus(): YouTubeConnectionStatus {
  return {
    oauthConfigured: false,
    connected: false,
    demoMode: true,
    channelId: null,
    channelTitle: null,
    channelThumbnail: null,
    broadcastId: null,
    broadcastTitle: null,
    liveChatId: null,
    liveChatStatus: 'idle',
    pollingIntervalMs: 5000,
    lastPollAt: null,
    lastError: null,
    processedCount: 0,
  };
}

export function getRecentChatMessages(): LiveChatComment[] {
  return [];
}

export function getCurrentDonorBattle(): DonorBattleState {
  if (activeTestBattle) {
    return activeTestBattle;
  }
  const state = getDonorBattleState('stream', lastRealLeaderId, lastRealLeaderName);
  if (state.leader) {
    lastRealLeaderId = state.leader.channelId;
    lastRealLeaderName = state.leader.displayName;
  }
  return state;
}

export function setTestDonorBattle(battle: DonorBattleState | null): void {
  activeTestBattle = battle;
  broadcastRealtime({
    type: 'donor_battle_update',
    battle: battle ?? getCurrentDonorBattle(),
  });
}

export function setStatusProvider(fn: () => YouTubeConnectionStatus): void {
  statusProvider = fn;
}

export function getLastBroadcastedEvent(): DonationEvent | null {
  return lastBroadcastedEvent;
}

function safeEqualToken(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isValidOverlayToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const expected = getSettings().overlayToken;
  return safeEqualToken(token, expected);
}

export function authorizeRealtimeConnection(
  req: IncomingMessage,
  role: string | null | undefined,
  token: string | null | undefined,
): { authorized: boolean; statusCode: number; reason: string } {
  if (req.headers['x-forwarded-host']) {
    return { authorized: false, statusCode: 403, reason: 'Forwarded host rejected' };
  }
  if (!isLocalHostHeader(req.headers.host)) {
    return { authorized: false, statusCode: 403, reason: 'Localhost host required' };
  }
  if (req.headers.origin && !isLocalOriginUrl(req.headers.origin)) {
    return { authorized: false, statusCode: 403, reason: 'Forbidden origin' };
  }

  if (role === 'dashboard') {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    if (!isValidSession(sid)) {
      return { authorized: false, statusCode: 401, reason: 'Valid dashboard session required' };
    }
    return { authorized: true, statusCode: 200, reason: 'OK' };
  }

  if (role === 'overlay') {
    if (!isValidOverlayToken(token)) {
      return { authorized: false, statusCode: 401, reason: 'Valid overlay token required' };
    }
    return { authorized: true, statusCode: 200, reason: 'OK' };
  }

  return { authorized: false, statusCode: 401, reason: 'Unknown realtime role rejected' };
}

function safeTerminateWs(ws: WebSocket): void {
  wsClients.delete(ws);
  try {
    ws.terminate();
  } catch {
    // Ignore termination errors
  }
}

export function initRealtimeServer(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });
  wss.on('error', (err) => {
    console.error('[realtime] WebSocketServer error:', err);
  });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    socket.on('error', () => {
      try {
        socket.destroy();
      } catch {
        // Ignore socket destroy errors
      }
    });
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      const role = reqUrl.searchParams.get('role');
      const token = reqUrl.searchParams.get('token');
      const auth = authorizeRealtimeConnection(req, role, token);

      if (!auth.authorized) {
        const statusText = auth.statusCode === 403 ? 'Forbidden' : 'Unauthorized';
        socket.write(`HTTP/1.1 ${auth.statusCode} ${statusText}\r\n\r\n`);
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    let role = 'overlay';
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      role = reqUrl.searchParams.get('role') || 'overlay';
    } catch {
      role = 'overlay';
    }

    const normalizedRole: 'dashboard' | 'overlay' = role === 'dashboard' ? 'dashboard' : 'overlay';
    wsClients.add(ws);
    wsClientRoles.set(ws, normalizedRole);
    wsAppliedRevisions.set(ws, 0);
    wsMissedPings.set(ws, 0);

    ws.on('pong', () => {
      wsMissedPings.set(ws, 0);
    });

    ws.on('message', (rawData) => {
      if (normalizedRole !== 'overlay') return;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        if (text.length > 512) return;
        const parsed = JSON.parse(text) as {
          type?: string;
          kind?: string;
          revision?: number;
          seq?: number;
        };
        if (parsed?.type !== 'overlay_ack') return;
        if (parsed.kind === 'settings' || parsed.kind === 'event') {
          recordOverlayAck(
            { kind: parsed.kind, revision: parsed.revision, seq: parsed.seq },
            ws,
          );
        }
      } catch {
        // Ignore malformed client ACKs
      }
    });

    const initMsg: RealtimeMessage = {
      type: 'init',
      settings: sanitizeSettingsForPublic(getSettings()),
      donorBattle: getCurrentDonorBattle(),
      status: statusProvider ? statusProvider() : buildFallbackStatus(),
      latestSeq: eventSeqCounter,
    };

    try {
      ws.send(JSON.stringify(initMsg));
    } catch {
      safeTerminateWs(ws);
      return;
    }

    notifyRealtimeClientsChanged(true);

    ws.on('close', () => {
      wsClients.delete(ws);
      notifyRealtimeClientsChanged(true);
    });
    ws.on('error', () => {
      wsClients.delete(ws);
      notifyRealtimeClientsChanged(true);
    });
  });

  // Periodic keepalive + dead-socket cleanup so one sleeping tab never blocks OBS Browser Sources
  const heartbeat = setInterval(() => {
    const keepalivePayload = JSON.stringify({
      type: 'keepalive',
      ts: Date.now(),
      latestSeq: eventSeqCounter,
    } satisfies RealtimeMessage);

    for (const client of Array.from(wsClients)) {
      if (client.readyState !== WebSocket.OPEN) {
        safeTerminateWs(client);
        continue;
      }
      if (client.bufferedAmount > 1024 * 1024) {
        safeTerminateWs(client);
        continue;
      }
      const missed = wsMissedPings.get(client) ?? 0;
      if (missed >= 3) {
        safeTerminateWs(client);
        continue;
      }
      wsMissedPings.set(client, missed + 1);
      try {
        client.ping();
        client.send(keepalivePayload);
      } catch {
        safeTerminateWs(client);
      }
    }

    for (const res of Array.from(sseClients)) {
      if (res.writableLength > 1024 * 1024) {
        sseClients.delete(res);
        res.destroy();
        continue;
      }
      try {
        res.write(`data: ${keepalivePayload}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
  }, 15000);
  heartbeat.unref();
}

export function registerSseClient(res: Response, role: 'dashboard' | 'overlay'): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);
  sseClientRoles.set(res, role);

  const initMsg: RealtimeMessage = {
    type: 'init',
    settings: sanitizeSettingsForPublic(getSettings()),
    donorBattle: getCurrentDonorBattle(),
    status: statusProvider ? statusProvider() : buildFallbackStatus(),
    latestSeq: eventSeqCounter,
  };

  try {
    res.write(`data: ${JSON.stringify(initMsg)}\n\n`);
  } catch {
    sseClients.delete(res);
  }

  res.on('close', () => {
    sseClients.delete(res);
    notifyRealtimeClientsChanged(true);
  });
  notifyRealtimeClientsChanged(true);
}

export function broadcastRealtime(message: RealtimeMessage): void {
  let outgoing: RealtimeMessage = message;
  if (message.type === 'donation_event') {
    eventSeqCounter += 1;
    messagesDispatchedCount += 1;
    lastDispatchedAt = new Date().toISOString();
    lastBroadcastedEvent = message.event;
    outgoing = { ...message, seq: eventSeqCounter };
  } else if (message.type === 'chat_message') {
    eventSeqCounter += 1;
    messagesDispatchedCount += 1;
    lastDispatchedAt = new Date().toISOString();
    const sequencedMsg: LiveChatComment = { ...message.message, seq: eventSeqCounter };
    outgoing = { ...message, message: sequencedMsg, seq: eventSeqCounter };
  } else if (message.type === 'settings_update') {
    outgoing = {
      ...message,
      revision: message.revision ?? message.settings.settingsRevision ?? 1,
    };
  }

  const serialized = JSON.stringify(outgoing);
  for (const ws of Array.from(wsClients)) {
    if (message.type === 'chat_message' && wsClientRoles.get(ws) === 'overlay') continue;
    if (ws.readyState !== WebSocket.OPEN) {
      wsClients.delete(ws);
      continue;
    }
    if (ws.bufferedAmount > 1024 * 1024) {
      safeTerminateWs(ws);
      continue;
    }
    try {
      ws.send(serialized);
    } catch {
      safeTerminateWs(ws);
    }
  }

  for (const res of Array.from(sseClients)) {
    if (message.type === 'chat_message' && sseClientRoles.get(res) === 'overlay') continue;
    if (res.writableLength > 1024 * 1024) {
      sseClients.delete(res);
      res.destroy();
      continue;
    }
    try {
      res.write(`data: ${serialized}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function broadcastSettingsUpdate(): void {
  const settings = sanitizeSettingsForPublic(getSettings());
  broadcastRealtime({
    type: 'settings_update',
    settings,
    revision: settings.settingsRevision ?? 1,
  });
}

export function broadcastLeaderboardSnapshots(): void {
  getLeaderboardData('stream');
  const nextBattle = getDonorBattleState('stream', lastRealLeaderId, lastRealLeaderName);
  if (nextBattle.leader) {
    lastRealLeaderId = nextBattle.leader.channelId;
    lastRealLeaderName = nextBattle.leader.displayName;
  }
  activeTestBattle = null;
  broadcastRealtime({ type: 'leaderboard_update', mode: 'stream' });
  broadcastRealtime({ type: 'donor_battle_update', battle: nextBattle });
}
