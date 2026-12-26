import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents.ts';

type Msg = {
  id: string;
  authorName: string;
  authorAvatar: string | null;
  authorChannelId: string | null;
  text: string;
  publishedAt: string;
};
type Rect = { x: number; y: number; width: number; height: number };
type Config = {
  font: string;
  fontSize: number;
  nameSize: number;
  duration: number;
  animation: string;
  animationDuration?: number;
  sound: boolean;
  soundVolume: number;
  textColor: string;
  bgColor: string;
  width: number;
  x: number;
  y: number;
  accent: string;
  boxShadow?: string;
  panelColor?: string;
  panelOpacity?: number;
  panelRadius?: number;
  messageRadius?: number;
  panelVisible?: boolean;
  pinnedPreview?: boolean;
  panel?: Rect;
  message?: Rect;
  author?: Rect;
  messageOpacity?: number;
  themeStyle?: string;
  glassBlur?: number;
  badge?: Rect;
  badgeColor?: string;
  layerOrder?: string[];
  layerVisibility?: Record<string, boolean>;
};

const defaults: Config = {
  font: 'Alexandria',
  fontSize: 26,
  nameSize: 20,
  duration: 7,
  animation: 'pop',
  animationDuration: 560,
  sound: true,
  soundVolume: 25,
  textColor: '#ffffff',
  bgColor: 'linear-gradient(135deg, #047857, #0284c7, #4f46e5)',
  width: 760,
  x: 4,
  y: 70,
  accent: '#6ee7b7',
  boxShadow: '0 16px 38px rgba(16, 185, 129, 0.35)',
  panelColor: 'transparent',
  panelOpacity: 0,
  panelRadius: 26,
  messageRadius: 26,
  panelVisible: false,
  pinnedPreview: false,
  panel: { x: 28, y: 52, width: 900, height: 380 },
  author: { x: 40, y: 45, width: 760, height: 72 },
  badge: { x: 104, y: 126, width: 300, height: 46 },
  badgeColor: '#10b981',
  message: { x: 40, y: 130, width: 760, height: 170 },
  messageOpacity: 100,
};

const SAMPLE_PREVIEW_MSG: Msg = {
  id: 'obs-live-preview',
  authorName: 'أحمد الداعم 💎',
  authorAvatar: null,
  authorChannelId: null,
  text: 'عاش يا بطل! تصميم المحادثة المباشرة يظهر هنا لحظياً مع أي تعديل ✨💎👑',
  publishedAt: new Date().toISOString(),
};

export function ChatOverlayView() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get('token') || '';
  const previewMode = params.get('preview') === '1';

  const cfg = useMemo(() => {
    try {
      const raw = params.get('cfg');
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(decodeURIComponent(escape(atob(raw)))) } as Config;
    } catch {
      return defaults;
    }
  }, [params]);

  const [liveCfg, setLiveCfg] = useState<Config>(cfg);
  const activeCfg = liveCfg || cfg;
  // Recover visual mode for older saved configs where themeStyle may be absent.
  const savedThemeId = String((activeCfg as Config & { theme?: string }).theme || '');
  const resolvedThemeStyle = activeCfg.themeStyle === 'glass' || savedThemeId.startsWith('glass-') ? 'glass' : 'classic';
  const [active, setActive] = useState<Msg | null>(null);

  const activeRef = useRef<Msg | null>(null);
  const shownAtRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastSoundAtRef = useRef<number>(0);
  const soundEnabledRef = useRef<boolean>(activeCfg.sound);
  const soundVolumeRef = useRef<number>(activeCfg.soundVolume);

  activeRef.current = active;
  soundEnabledRef.current = activeCfg.sound;
  soundVolumeRef.current = activeCfg.soundVolume;

  const queueFetchInFlightRef = useRef(false);
  const queueAckInFlightRef = useRef(false);

  const onOverlayConfig = useCallback((next: Record<string, unknown>) => {
    setLiveCfg((prev) => ({ ...prev, ...next }) as Config);
  }, []);

  // Keep the authenticated realtime channel for live editor/config synchronization. Chat itself uses the durable FIFO API.
  const { authError } = useRealtimeEvents({
    role: 'overlay',
    token,
    enabled: Boolean(token),
    onChatOverlayConfig: onOverlayConfig,
  });

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/overlay/chat-config?token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.config) setLiveCfg((prev) => ({ ...prev, ...data.config }) as Config);
      })
      .catch(() => {});
  }, [token]);

  // Reuse a single AudioContext with cooldown so rapid chat bursts never hit Chromium's context cap
  useEffect(() => {
    if (!active || !soundEnabledRef.current || previewMode) return;
    const now = Date.now();
    if (now - lastSoundAtRef.current < 350) return;
    lastSoundAtRef.current = now;
    try {
      const Ctx = window.AudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 780;
      gain.gain.value = Math.max(0, Math.min(1, soundVolumeRef.current / 100)) * 0.055;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {
      // Ignore blocked autoplay
    }
  }, [active?.id, previewMode]);

  // Durable FIFO consumer: the server keeps every received chat message until this
  // overlay finishes displaying it and acknowledges deletion. OBS never controls ingestion.
  useEffect(() => {
    if (!token || previewMode || active || queueFetchInFlightRef.current) return;
    let cancelled = false;
    let retryTimer: number | null = null;

    const fetchNext = async () => {
      if (cancelled || activeRef.current || queueFetchInFlightRef.current) return;
      queueFetchInFlightRef.current = true;
      try {
        const response = await fetch(`/api/overlay/chat-queue/next?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`Queue fetch failed: ${response.status}`);
        const data = (await response.json()) as { message: Msg | null };
        if (cancelled) return;
        if (data.message?.id) {
          activeRef.current = data.message;
          shownAtRef.current = Date.now();
          setActive(data.message);
        } else {
          retryTimer = window.setTimeout(fetchNext, 450);
        }
      } catch {
        if (!cancelled) retryTimer = window.setTimeout(fetchNext, 1200);
      } finally {
        queueFetchInFlightRef.current = false;
      }
    };

    void fetchNext();
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [token, previewMode, active?.id]);

  // Keep one message visible for its full configured duration. Delete it from SQLite
  // only after the display interval ends and the server confirms the ACK.
  useEffect(() => {
    if (!active || previewMode) return;
    if (!shownAtRef.current) shownAtRef.current = Date.now();
    const targetMs = Math.max(2500, Math.min(20000, (activeCfg.duration || 7) * 1000));
    const remaining = Math.max(0, targetMs - (Date.now() - shownAtRef.current));
    let retryTimer: number | null = null;
    let cancelled = false;

    const acknowledge = async () => {
      if (cancelled || queueAckInFlightRef.current) return;
      queueAckInFlightRef.current = true;
      try {
        const response = await fetch(`/api/overlay/chat-queue/ack?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: active.id }),
        });
        if (!response.ok) throw new Error(`Queue ACK failed: ${response.status}`);
        if (activeRef.current?.id === active.id) {
          activeRef.current = null;
          shownAtRef.current = 0;
          setActive(null);
        }
      } catch {
        if (!cancelled) retryTimer = window.setTimeout(acknowledge, 1000);
      } finally {
        queueAckInFlightRef.current = false;
      }
    };

    const timer = window.setTimeout(() => void acknowledge(), remaining);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [active?.id, activeCfg.duration, previewMode, token]);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.style.background = '';
      document.body.style.background = '';
    };
  }, []);

  if (authError && !previewMode) {
    return <div className="p-3 text-xs text-red-300">{authError}</div>;
  }

  const displayMsg = active || (previewMode || activeCfg.pinnedPreview ? SAMPLE_PREVIEW_MSG : null);
  if (!displayMsg) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const motionName = ['fade', 'pop', 'rise', 'slide', 'blur', 'flip', 'elastic', 'glide', 'glow'].includes(activeCfg.animation)
    ? activeCfg.animation
    : 'pop';
  const motion = `chat-motion-${motionName}`;
  const motionStyle = { '--chat-motion-duration': `${Math.max(250, Math.min(1400, activeCfg.animationDuration ?? 560))}ms` } as CSSProperties;

  const panel = activeCfg.panel || defaults.panel!;
  const message = activeCfg.message || { x: cfg.x * 19.2, y: cfg.y * 10.8, width: cfg.width, height: 220 };
  const panelStyle: CSSProperties = {
    position: 'absolute',
    left: `${(panel.x / 1920) * 100}%`,
    top: `${(panel.y / 1080) * 100}%`,
    width: `${(panel.width / 1920) * 100}%`,
    height: `${(panel.height / 1080) * 100}%`,
    background: activeCfg.panelColor || 'transparent',
    opacity: (activeCfg.panelOpacity ?? 0) / 100,
    borderRadius: activeCfg.panelRadius ?? 24,
    // Glass effects belong only to Glass themes. Classic themes must render
    // their selected panel gradient/color plainly, without blur or saturation.
    backdropFilter: resolvedThemeStyle === 'glass' ? `blur(${activeCfg.glassBlur ?? 18}px) saturate(145%)` : 'none',
    WebkitBackdropFilter: resolvedThemeStyle === 'glass' ? `blur(${activeCfg.glassBlur ?? 18}px) saturate(145%)` : 'none',
    pointerEvents: 'none',
    transition: 'all 180ms ease',
  };
  const messageStyle: CSSProperties = {
    position: 'absolute',
    left: `${(message.x / 1920) * 100}%`,
    top: `${(message.y / 1080) * 100}%`,
    width: `${(message.width / 1920) * 100}%`,
    height: `${(message.height / 1080) * 100}%`,
    background: activeCfg.bgColor,
    color: activeCfg.textColor,
    fontFamily: activeCfg.font,
    border: resolvedThemeStyle === 'glass' ? '1px solid rgba(255,255,255,0.32)' : `2px solid ${activeCfg.accent}`,
    borderRadius: activeCfg.messageRadius ?? 24,
    opacity: (activeCfg.messageOpacity ?? 100) / 100,
    boxSizing: 'border-box',
    padding: '2%',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 8,
    boxShadow: activeCfg.boxShadow || `0 14px 34px rgba(0,0,0,0.32), 0 0 18px ${activeCfg.accent}44`,
    backdropFilter: resolvedThemeStyle === 'glass' ? `blur(${activeCfg.glassBlur ?? 18}px) saturate(155%)` : 'none',
    WebkitBackdropFilter: resolvedThemeStyle === 'glass' ? `blur(${activeCfg.glassBlur ?? 18}px) saturate(155%)` : 'none',
    backgroundImage: resolvedThemeStyle === 'glass' ? `linear-gradient(135deg, rgba(255,255,255,0.12), rgba(255,255,255,0.025)), ${activeCfg.bgColor}` : 'none',
    pointerEvents: 'none',
    transition: 'background 180ms ease, border-color 180ms ease, border-radius 180ms ease, color 180ms ease',
  };

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-transparent"
      style={{ background: 'transparent' }}
      dir="rtl"
    >
      {activeCfg.layerVisibility?.panel !== false && activeCfg.panelVisible && (
        <div
          style={{
            ...panelStyle,
            zIndex: 10 + (activeCfg.layerOrder || ['panel', 'message', 'badge', 'author']).indexOf('panel'),
          }}
        />
      )}
      {activeCfg.layerVisibility?.author !== false && (
        <div
          key={displayMsg.id}
          className={motion}
          style={{
            ...motionStyle,
            zIndex: 10 + (activeCfg.layerOrder || ['panel', 'message', 'badge', 'author']).indexOf('author'),
            position: 'absolute',
            left: `${((activeCfg.author || defaults.author!).x / 1920) * 100}%`,
            top: `${((activeCfg.author || defaults.author!).y / 1080) * 100}%`,
            width: `${((activeCfg.author || defaults.author!).width / 1920) * 100}%`,
            height: `${((activeCfg.author || defaults.author!).height / 1080) * 100}%`,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '6px 10px',
            boxSizing: 'border-box',
            pointerEvents: 'none',
          }}
        >
          {displayMsg.authorAvatar ? (
            <img
              src={displayMsg.authorAvatar}
              alt={displayMsg.authorName}
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                objectFit: 'cover',
                border: `3px solid ${activeCfg.accent}`,
                boxShadow: `0 0 20px ${activeCfg.accent}88`,
              }}
            />
          ) : (
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: `linear-gradient(135deg, ${activeCfg.accent}, #4f46e5)`,
                border: `3px solid ${activeCfg.accent}`,
                boxShadow: `0 0 20px ${activeCfg.accent}77`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#0f172a',
                fontWeight: 900,
                fontSize: 22,
              }}
            >
              {displayMsg.authorName.trim().charAt(0) || '★'}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5, minWidth: 0 }}>
            <strong
              style={{
                fontSize: activeCfg.nameSize,
                direction: 'ltr',
                unicodeBidi: 'plaintext',
                textAlign: 'left',
                color: activeCfg.accent,
                fontFamily: activeCfg.font,
                textShadow: '0 2px 6px rgba(0,0,0,0.8)',
                lineHeight: 1.1,
              }}
            >
              {displayMsg.authorName}
            </strong>
          </div>
        </div>
      )}
      {activeCfg.layerVisibility?.badge !== false && (
        <div
          style={{
            zIndex: 10 + (activeCfg.layerOrder || ['panel', 'message', 'badge', 'author']).indexOf('badge'),
            position: 'absolute',
            left: `${((activeCfg.badge || defaults.badge!).x / 1920) * 100}%`,
            top: `${((activeCfg.badge || defaults.badge!).y / 1080) * 100}%`,
            width: `${((activeCfg.badge || defaults.badge!).width / 1920) * 100}%`,
            height: `${((activeCfg.badge || defaults.badge!).height / 1080) * 100}%`,
            background: activeCfg.badgeColor || '#10b981',
            border: `1px solid ${activeCfg.badgeColor || '#10b981'}`,
            borderRadius: 10,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            transition: 'all 180ms ease',
          }}
        />
      )}
      {activeCfg.layerVisibility?.message !== false && (
        <div
          key={`${displayMsg.id}-text`}
          className={motion}
          style={{
            ...motionStyle,
            ...messageStyle,
            zIndex: 10 + (activeCfg.layerOrder || ['panel', 'message', 'badge', 'author']).indexOf('message'),
            height: 'auto',
            minHeight: 70,
            maxHeight: '78vh',
            overflowY: 'auto',
            display: 'block',
            padding: '12px 16px',
          }}
        >
          <div
            style={{
              fontSize: activeCfg.fontSize,
              fontFamily: activeCfg.font,
              overflowWrap: 'anywhere',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.45,
            }}
          >
            {displayMsg.text}
          </div>
        </div>
      )}
      <style>{`html,body,#root{background:transparent!important}`}</style>
    </div>
  );
}
