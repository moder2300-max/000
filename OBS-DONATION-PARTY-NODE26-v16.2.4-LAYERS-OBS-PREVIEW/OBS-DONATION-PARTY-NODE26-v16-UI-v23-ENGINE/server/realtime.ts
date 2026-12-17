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
  PublicAppSettings,
  YouTubeConnectionStatus,
} from '../src/types/donation.ts';

export type RealtimeMessage =
  | {
      type: 'init';
      settings: PublicAppSettings;
      status: YouTubeConnectionStatus;
      donorBattle: DonorBattleState;
    }
  | { type: 'donation_event'; event: DonationEvent }
  | { type: 'chat_message'; message: LiveChatComment }
  | { type: 'settings_update'; settings: PublicAppSettings }
  | { type: 'status_update'; status: YouTubeConnectionStatus }
  | { type: 'leaderboard_update'; mode: 'stream' | 'all_time' | 'monthly' }
  | { type: 'donor_battle_update'; battle: DonorBattleState }
  | { type: 'replay_last'; event: DonationEvent }
  | { type: 'clear_alerts' }
  | { type: 'chat_overlay_config'; config: Record<string, unknown> };

export interface LiveChatComment { id: string; authorName: string; authorAvatar: string | null; authorChannelId: string | null; text: string; publishedAt: string; }

const wsClients = new Set<WebSocket>();
const sseClients = new Set<Response>();
let lastBroadcastedEvent: DonationEvent | null = null;
let lastRealLeaderId: string | null = null;
let lastRealLeaderName: string | null = null;
let activeTestBattle: DonorBattleState | null = null;
let statusProvider: (() => YouTubeConnectionStatus) | null = null;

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

export function initRealtimeServer(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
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

  wss.on('connection', (ws: WebSocket) => {
    wsClients.add(ws);

    const initMsg: RealtimeMessage = {
      type: 'init',
      settings: sanitizeSettingsForPublic(getSettings()),
      donorBattle: getCurrentDonorBattle(),
      status: statusProvider
        ? statusProvider()
        : {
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
          },
    };
    ws.send(JSON.stringify(initMsg));

    ws.on('close', () => {
      wsClients.delete(ws);
    });
    ws.on('error', () => {
      wsClients.delete(ws);
    });
  });

  // Periodic lightweight heartbeat so OBS Browser Sources never time out idle connections
  const heartbeat = setInterval(() => {
    for (const client of wsClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
    for (const res of sseClients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
  heartbeat.unref();
}

export function registerSseClient(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);

  const initMsg: RealtimeMessage = {
    type: 'init',
    settings: sanitizeSettingsForPublic(getSettings()),
    donorBattle: getCurrentDonorBattle(),
    status: statusProvider
      ? statusProvider()
      : {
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
        },
  };
  res.write(`data: ${JSON.stringify(initMsg)}\n\n`);

  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function broadcastRealtime(message: RealtimeMessage): void {
  if (message.type === 'donation_event') {
    lastBroadcastedEvent = message.event;
  }
  const serialized = JSON.stringify(message);
  for (const ws of wsClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
  for (const res of sseClients) {
    try {
      res.write(`data: ${serialized}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function broadcastSettingsUpdate(): void {
  broadcastRealtime({
    type: 'settings_update',
    settings: sanitizeSettingsForPublic(getSettings()),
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
