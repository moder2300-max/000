import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeMessage } from '../../server/realtime.ts';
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
  onChatMessage?: (message: { id: string; authorName: string; authorAvatar: string | null; authorChannelId: string | null; text: string; publishedAt: string }) => void;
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
  onClearAlerts,
  onChatOverlayConfig,
}: UseRealtimeOptions) {
  const [settings, setSettings] = useState<AppSettings | PublicAppSettings | null>(null);
  const [status, setStatus] = useState<YouTubeConnectionStatus | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [donorBattle, setDonorBattle] = useState<DonorBattleState | null>(null);
  const [connected, setConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const onDonationRef = useRef(onDonationEvent);
  const onClearRef = useRef(onClearAlerts);
  const onChatRef = useRef(onChatMessage);
  const onChatOverlayConfigRef = useRef(onChatOverlayConfig);
  onDonationRef.current = onDonationEvent;
  onClearRef.current = onClearAlerts;
  onChatRef.current = onChatMessage;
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
        const [setRes, statRes, lbRes, battleRes] = await Promise.all([
          fetch('/api/settings', { credentials: 'include' }),
          fetch('/api/auth/status', { credentials: 'include' }),
          fetch(`/api/leaderboard?mode=${encodeURIComponent(leaderboardMode)}`, {
            credentials: 'include',
          }),
          fetch('/api/donor-battle', { credentials: 'include' }),
        ]);
        if (setRes.status === 401 || statRes.status === 401) {
          setAuthError('Authentication required');
          return;
        }
        if (setRes.ok) setSettings((await setRes.json()) as AppSettings);
        if (statRes.ok) setStatus((await statRes.json()) as YouTubeConnectionStatus);
        if (lbRes.ok) setLeaderboard((await lbRes.json()) as LeaderboardData);
        if (battleRes.ok) setDonorBattle((await battleRes.json()) as DonorBattleState);
        setAuthError(null);
      } catch {
        // Ignore transient network errors
      }
    }
  }, [enabled, role, token, leaderboardMode]);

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

    const mergePublicSettings = (
      prev: AppSettings | PublicAppSettings | null,
      incoming: PublicAppSettings,
    ): AppSettings | PublicAppSettings => {
      if (prev && 'overlayToken' in prev && prev.overlayToken) {
        return { ...incoming, overlayToken: prev.overlayToken };
      }
      return incoming;
    };

    const handleMsg = (raw: string) => {
      try {
        const msg = JSON.parse(raw) as RealtimeMessage;
        if (msg.type === 'init') {
          setSettings((prev) => mergePublicSettings(prev, msg.settings));
          setStatus(msg.status);
          setDonorBattle(msg.donorBattle);
          setConnected(true);
        } else if (msg.type === 'settings_update') {
          setSettings((prev) => mergePublicSettings(prev, msg.settings));
        } else if (msg.type === 'status_update') {
          setStatus(msg.status);
        } else if (msg.type === 'leaderboard_update') {
          void fetchLeaderboard();
        } else if (msg.type === 'donor_battle_update') {
          setDonorBattle(msg.battle);
        } else if (msg.type === 'chat_message') {
          onChatRef.current?.(msg.message);
        } else if (msg.type === 'donation_event' || msg.type === 'replay_last') {
          onDonationRef.current?.(msg.event);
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
      const params = new URLSearchParams({ role });
      if (role === 'overlay' && token) params.set('token', token);
      sse = new EventSource(`/api/events/stream?${params.toString()}`, {
        withCredentials: true,
      });
      sse.onopen = () => setConnected(true);
      sse.onmessage = (ev) => handleMsg(ev.data);
      sse.onerror = () => {
        setConnected(false);
        sse?.close();
        sse = null;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
    };

    const connectWs = () => {
      if (disposed) return;
      const isLocalHost =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const proto = isLocalHost
        ? 'ws:'
        : window.location.protocol === 'https:'
          ? 'wss:'
          : 'ws:';
      const host = isLocalHost ? window.location.host : window.location.host;
      const params = new URLSearchParams({ role });
      if (role === 'overlay' && token) params.set('token', token);
      const wsUrl = `${proto}//${host}/ws?${params.toString()}`;

      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          setConnected(true);
        };
        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') handleMsg(ev.data);
        };
        ws.onerror = () => {
          ws?.close();
        };
        ws.onclose = () => {
          setConnected(false);
          ws = null;
          if (!disposed) {
            connectSseFallback();
          }
        };
      } catch {
        connectSseFallback();
      }
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
      sse?.close();
    };
  }, [enabled, role, token, fetchLeaderboard]);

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
    authError,
  };
}
