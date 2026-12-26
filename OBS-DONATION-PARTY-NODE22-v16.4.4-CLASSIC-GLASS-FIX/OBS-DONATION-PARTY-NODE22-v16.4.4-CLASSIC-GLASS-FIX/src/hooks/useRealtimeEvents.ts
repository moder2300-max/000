import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveChatComment, RealtimeMessage } from '../../server/realtime.ts';
import type {
  AppSettings,
  DonationEvent,
  DonorBattleState,
  LeaderboardData,
  LeaderboardMode,
  PublicAppSettings,
  YouTubeConnectionStatus,
} from '../types/donation.ts';

interface UseRealtimeOptions {
  role: 'dashboard' | 'overlay';
  token?: string;
  enabled?: boolean;
  leaderboardMode?: LeaderboardMode;
  onDonationEvent?: (event: DonationEvent) => void;
  onChatMessage?: (message: LiveChatComment) => void;
  onRecentChatMessages?: (messages: LiveChatComment[]) => void;
  onClearAlerts?: () => void;
  onChatOverlayConfig?: (config: Record<string, unknown>) => void;
}

export function useRealtimeEvents({
  role,
  token,
  enabled = true,
  leaderboardMode = 'stream',
  onDonationEvent,
  onChatMessage,
  onRecentChatMessages,
  onClearAlerts,
  onChatOverlayConfig,
}: UseRealtimeOptions) {
  const [settings, setSettings] = useState<AppSettings | PublicAppSettings | null>(null);
  const [status, setStatus] = useState<YouTubeConnectionStatus | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [donorBattle, setDonorBattle] = useState<DonorBattleState | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'ws_open' | 'sse_fallback' | 'reconnecting' | 'disconnected'
  >('connecting');
  const [lastPacketTs, setLastPacketTs] = useState<number | null>(null);
  const [lastClientChatAt, setLastClientChatAt] = useState<string | null>(null);
  const [lastClientDonationAt, setLastClientDonationAt] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const onDonationRef = useRef(onDonationEvent);
  const onClearRef = useRef(onClearAlerts);
  const onChatRef = useRef(onChatMessage);
  const onRecentChatRef = useRef(onRecentChatMessages);
  const onChatOverlayConfigRef = useRef(onChatOverlayConfig);
  onDonationRef.current = onDonationEvent;
  onClearRef.current = onClearAlerts;
  onChatRef.current = onChatMessage;
  onRecentChatRef.current = onRecentChatMessages;
  onChatOverlayConfigRef.current = onChatOverlayConfig;

  const fetchLeaderboard = useCallback(async () => {
    if (!enabled) return;
    try {
      const url =
        role === 'overlay' && token
          ? `/api/overlay/bootstrap?token=${encodeURIComponent(token)}&mode=${encodeURIComponent(leaderboardMode)}`
          : `/api/leaderboard?mode=${encodeURIComponent(leaderboardMode)}`;
      const res = await fetch(url, { credentials: 'include' });
      if (res.ok) {
        if (role === 'overlay') {
          const data = (await res.json()) as { leaderboard: LeaderboardData };
          setLeaderboard(data.leaderboard);
        } else {
          setLeaderboard((await res.json()) as LeaderboardData);
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, [enabled, role, token, leaderboardMode]);

  const bootstrap = useCallback(async () => {
    if (!enabled) return;

    if (role === 'overlay') {
      if (!token) {
        setAuthError('Missing overlay token in URL (?token=...)');
        return;
      }
      try {
        const res = await fetch(
          `/api/overlay/bootstrap?token=${encodeURIComponent(token)}&mode=${encodeURIComponent(leaderboardMode)}`,
        );
        if (res.status === 401 || res.status === 403) {
          setAuthError('Unauthorized overlay access: valid overlay token required');
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            settings: PublicAppSettings;
            leaderboard: LeaderboardData;
            donorBattle: DonorBattleState;
            status: YouTubeConnectionStatus;
          };
          setSettings(data.settings);
          setLeaderboard(data.leaderboard);
          setDonorBattle(data.donorBattle);
          setStatus(data.status);
          setAuthError(null);
        }
      } catch {
        // Will retry via realtime reconnect
      }
    } else {
      try {
        const [setRes, statRes, lbRes, battleRes, chatRes] = await Promise.all([
          fetch('/api/settings', { credentials: 'include' }),
          fetch('/api/auth/status', { credentials: 'include' }),
          fetch(`/api/leaderboard?mode=${encodeURIComponent(leaderboardMode)}`, {
            credentials: 'include',
          }),
          fetch('/api/donor-battle', { credentials: 'include' }),
          fetch('/api/chat-messages/recent', { credentials: 'include' }),
        ]);
        if (setRes.status === 401 || statRes.status === 401) {
          setAuthError('Authentication required');
          return;
        }
        if (setRes.ok) setSettings((await setRes.json()) as AppSettings);
        if (statRes.ok) setStatus((await statRes.json()) as YouTubeConnectionStatus);
        if (lbRes.ok) setLeaderboard((await lbRes.json()) as LeaderboardData);
        if (battleRes.ok) setDonorBattle((await battleRes.json()) as DonorBattleState);
        if (chatRes.ok) {
          const chatData = (await chatRes.json()) as { messages?: LiveChatComment[] };
          if (Array.isArray(chatData.messages) && chatData.messages.length > 0) {
            onRecentChatRef.current?.(chatData.messages);
          }
        }
        setAuthError(null);
      } catch {
        // Ignore transient network errors
      }
    }
  }, [enabled, role, token, leaderboardMode]);

  const fetchLeaderboardRef = useRef(fetchLeaderboard);
  const bootstrapRef = useRef(bootstrap);
  fetchLeaderboardRef.current = fetchLeaderboard;
  bootstrapRef.current = bootstrap;

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!enabled) return;
    if (role === 'overlay' && !token) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let sse: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let lastPacketAt = Date.now();
    let lastWakeSyncAt = 0;
    let lastSeenSeq = 0;
    let lastEventAckSentAt = 0;
    let lastAckedRevision = 0;

    const sendOverlayAck = (payload: { kind: 'settings' | 'event'; revision?: number; seq?: number }) => {
      if (role !== 'overlay') return;
      if (payload.kind === 'event') {
        const now = Date.now();
        if (now - lastEventAckSentAt < 600) return;
        lastEventAckSentAt = now;
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'overlay_ack', ...payload }));
          return;
        } catch {
          // Fall through to HTTP fallback
        }
      }
      if (token) {
        void fetch(`/api/overlay/ack?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {
          // Best-effort ACK fallback
        });
      }
    };

    const cleanupSockets = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // Ignore close errors
        }
        ws = null;
      }
      if (sse) {
        try {
          sse.onopen = null;
          sse.onmessage = null;
          sse.onerror = null;
          sse.close();
        } catch {
          // Ignore close errors
        }
        sse = null;
      }
    };

    const mergePublicSettings = (
      prev: AppSettings | PublicAppSettings | null,
      incoming: PublicAppSettings,
    ): AppSettings | PublicAppSettings => {
      const prevRev = prev?.settingsRevision ?? 0;
      const incomingRev = incoming.settingsRevision ?? 0;
      if (prev && prevRev > 0 && incomingRev > 0 && incomingRev < prevRev) {
        return prev;
      }
      let mergedLayouts = incoming.visualLayoutConfigs;
      if (prev?.visualLayoutConfigs && incoming.visualLayoutConfigs) {
        mergedLayouts = { ...prev.visualLayoutConfigs };
        for (const key of Object.keys(incoming.visualLayoutConfigs) as Array<
          keyof PublicAppSettings['visualLayoutConfigs']
        >) {
          const nextLayout = incoming.visualLayoutConfigs[key];
          if (!nextLayout) continue;
          const prevLayout = prev.visualLayoutConfigs[key];
          const prevTs = prevLayout?.updatedAt ?? 0;
          const nextTs = nextLayout.updatedAt ?? 0;
          if (!prevLayout || nextTs >= prevTs || (nextTs === 0 && prevTs === 0)) {
            mergedLayouts[key] = nextLayout;
          }
        }
      }
      const next: PublicAppSettings = {
        ...incoming,
        settingsRevision: Math.max(prevRev, incomingRev) || incomingRev || 1,
        visualLayoutConfigs: mergedLayouts,
      };
      if (prev && 'overlayToken' in prev && prev.overlayToken) {
        return { ...next, overlayToken: prev.overlayToken };
      }
      return next;
    };

    const handleMsg = (raw: string) => {
      const nowMs = Date.now();
      lastPacketAt = nowMs;
      setLastPacketTs(nowMs);
      try {
        const msg = JSON.parse(raw) as RealtimeMessage;
        if (msg.type === 'keepalive') {
          setConnected(true);
          return;
        }
        if (msg.type === 'init') {
          setSettings((prev) => mergePublicSettings(prev, msg.settings));
          setStatus(msg.status);
          setDonorBattle(msg.donorBattle);
          if (typeof msg.latestSeq === 'number' && msg.latestSeq > lastSeenSeq) {
            lastSeenSeq = msg.latestSeq;
          }
          const rev = msg.settings.settingsRevision ?? 1;
          if (role === 'overlay' && rev >= lastAckedRevision) {
            lastAckedRevision = rev;
            sendOverlayAck({ kind: 'settings', revision: rev });
          }
          setConnected(true);
        } else if (msg.type === 'settings_update') {
          setSettings((prev) => mergePublicSettings(prev, msg.settings));
          const rev = msg.revision ?? msg.settings.settingsRevision ?? 1;
          if (role === 'overlay' && rev >= lastAckedRevision) {
            lastAckedRevision = rev;
            sendOverlayAck({ kind: 'settings', revision: rev });
          }
        } else if (msg.type === 'status_update') {
          setStatus(msg.status);
        } else if (msg.type === 'leaderboard_update') {
          void fetchLeaderboardRef.current();
        } else if (msg.type === 'donor_battle_update') {
          setDonorBattle(msg.battle);
        } else if (msg.type === 'chat_message') {
          if (typeof msg.seq === 'number' && msg.seq > lastSeenSeq) {
            lastSeenSeq = msg.seq;
          } else if (typeof msg.message.seq === 'number' && msg.message.seq > lastSeenSeq) {
            lastSeenSeq = msg.message.seq;
          }
          setLastClientChatAt(new Date(nowMs).toISOString());
          onChatRef.current?.(msg.message);
          if (role === 'overlay') {
            sendOverlayAck({ kind: 'event', seq: msg.seq ?? msg.message.seq ?? lastSeenSeq });
          }
        } else if (msg.type === 'donation_event' || msg.type === 'replay_last') {
          if (msg.type === 'donation_event' && typeof msg.seq === 'number' && msg.seq > lastSeenSeq) {
            lastSeenSeq = msg.seq;
          }
          if (msg.type === 'donation_event' && !msg.event.isTest) {
            setLastClientDonationAt(new Date(nowMs).toISOString());
          }
          onDonationRef.current?.(msg.event);
          if (role === 'overlay' && msg.type === 'donation_event') {
            sendOverlayAck({ kind: 'event', seq: msg.seq ?? lastSeenSeq });
          }
        } else if (msg.type === 'clear_alerts') {
          onClearRef.current?.();
        } else if (msg.type === 'chat_overlay_config') {
          onChatOverlayConfigRef.current?.(msg.config);
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    const connectSseFallback = () => {
      if (disposed || sse) return;
      setConnectionState('reconnecting');
      const params = new URLSearchParams({ role });
      if (role === 'overlay' && token) params.set('token', token);
      sse = new EventSource(`/api/events/stream?${params.toString()}`, {
        withCredentials: true,
      });
      sse.onopen = () => {
        const nowMs = Date.now();
        lastPacketAt = nowMs;
        setLastPacketTs(nowMs);
        setConnected(true);
        setConnectionState('sse_fallback');
      };
      sse.onmessage = (ev) => handleMsg(ev.data);
      sse.onerror = () => {
        setConnected(false);
        setConnectionState('reconnecting');
        sse?.close();
        sse = null;
        if (!disposed) {
          if (reconnectTimer !== null) {
            window.clearTimeout(reconnectTimer);
          }
          reconnectTimer = window.setTimeout(connectWs, 1500);
        }
      };
    };

    const connectWs = () => {
      if (disposed) return;
      cleanupSockets();
      setConnectionState('connecting');
      const isLocalHost =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const proto = isLocalHost
        ? 'ws:'
        : window.location.protocol === 'https:'
          ? 'wss:'
          : 'ws:';
      const host = window.location.host;
      const params = new URLSearchParams({ role });
      if (role === 'overlay' && token) params.set('token', token);
      const wsUrl = `${proto}//${host}/ws?${params.toString()}`;

      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          const nowMs = Date.now();
          lastPacketAt = nowMs;
          setLastPacketTs(nowMs);
          setConnected(true);
          setConnectionState('ws_open');
        };
        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') handleMsg(ev.data);
        };
        ws.onerror = () => {
          ws?.close();
        };
        ws.onclose = () => {
          setConnected(false);
          setConnectionState(disposed ? 'disconnected' : 'reconnecting');
          ws = null;
          if (!disposed) {
            connectSseFallback();
          }
        };
      } catch {
        connectSseFallback();
      }
    };

    const forceReconnectAndSync = (refreshState: boolean) => {
      if (disposed) return;
      const wsHealthy = ws && ws.readyState === WebSocket.OPEN;
      const sseHealthy = sse && sse.readyState === EventSource.OPEN;
      const stale = Date.now() - lastPacketAt > 28_000;

      if ((!wsHealthy && !sseHealthy) || stale) {
        connectWs();
      }
      if (refreshState && Date.now() - lastWakeSyncAt > 4000) {
        lastWakeSyncAt = Date.now();
        void bootstrapRef.current();
      }
    };

    const handleWakeUp = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      forceReconnectAndSync(true);
    };

    const healthCheckInterval = window.setInterval(() => {
      if (disposed) return;
      const stale = Date.now() - lastPacketAt > 36_000;
      const wsActiveOrConnecting =
        ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING);
      const sseActiveOrConnecting =
        sse && (sse.readyState === EventSource.OPEN || sse.readyState === EventSource.CONNECTING);
      if (stale || (!wsActiveOrConnecting && !sseActiveOrConnecting)) {
        connectWs();
      }
    }, 10_000);

    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWakeUp);
    window.addEventListener('online', handleWakeUp);

    connectWs();

    return () => {
      disposed = true;
      window.clearInterval(healthCheckInterval);
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('focus', handleWakeUp);
      window.removeEventListener('online', handleWakeUp);
      cleanupSockets();
    };
  }, [enabled, role, token]);

  return {
    settings,
    setSettings,
    status,
    setStatus,
    leaderboard,
    donorBattle,
    refreshLeaderboard: fetchLeaderboard,
    refreshBootstrap: bootstrap,
    connected,
    connectionState,
    lastPacketTs,
    lastClientChatAt,
    lastClientDonationAt,
    authError,
  };
}
