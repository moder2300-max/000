import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Gem,
  Maximize2,
  Move,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';

type ChatMessage = {
  id: string;
  authorName: string;
  authorAvatar: string | null;
  authorChannelId: string | null;
  text: string;
  publishedAt: string;
};
type LayerKey = 'panel' | 'message' | 'author' | 'badge';
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type Rect = { x: number; y: number; width: number; height: number };

type Theme = {
  id: string;
  name: string;
  panel: string;
  message: string;
  text: string;
  accent: string;
  badgeColor: string;
  radius: number;
  style: string;
  opacity: number;
  shadow: string;
  tag: string;
  blur?: number;
};

const themes: Theme[] = [
  {
    id: 'aurora-fiesta',
    name: 'أورورا البهجة 2026',
    panel: 'linear-gradient(135deg, rgba(6,78,59,0.55), rgba(30,58,138,0.55))',
    message: 'linear-gradient(135deg, #047857, #0284c7, #4f46e5)',
    text: '#ffffff',
    accent: '#6ee7b7',
    badgeColor: '#10b981',
    radius: 26,
    style: 'modern-gradient',
    opacity: 100,
    shadow: '0 16px 38px rgba(16, 185, 129, 0.35), 0 0 0 1px rgba(110, 231, 183, 0.35)',
    tag: 'عصري',
  },
  {
    id: 'candy-pop',
    name: 'كاندي بوب حيوي',
    panel: 'linear-gradient(135deg, rgba(131,24,67,0.45), rgba(79,70,229,0.45))',
    message: 'linear-gradient(135deg, #be185d, #7e22ce, #4338ca)',
    text: '#ffffff',
    accent: '#f9a8d4',
    badgeColor: '#ec4899',
    radius: 28,
    style: 'modern-gradient',
    opacity: 100,
    shadow: '0 16px 38px rgba(236, 72, 153, 0.38)',
    tag: 'مبهج',
  },
  {
    id: 'sunset-mango',
    name: 'غروب المانجو',
    panel: 'linear-gradient(135deg, rgba(154,52,18,0.42), rgba(159,18,57,0.42))',
    message: 'linear-gradient(135deg, #ea580c, #db2777, #9333ea)',
    text: '#fffbeb',
    accent: '#fde047',
    badgeColor: '#f59e0b',
    radius: 24,
    style: 'modern-gradient',
    opacity: 100,
    shadow: '0 16px 38px rgba(245, 158, 11, 0.34)',
    tag: 'دافئ',
  },
  {
    id: 'cyber-prism',
    name: 'سايبر بريزم 2026',
    panel: 'rgba(6, 11, 25, 0.58)',
    message: 'linear-gradient(135deg, #090d1f, #172554, #312e81)',
    text: '#f0f9ff',
    accent: '#22d3ee',
    badgeColor: '#06b6d4',
    radius: 16,
    style: 'cyber',
    opacity: 98,
    shadow: '0 14px 36px rgba(34, 211, 238, 0.32)',
    tag: 'نيون',
  },
  {
    id: 'royal-gala',
    name: 'الحفل الملكي',
    panel: 'rgba(30, 27, 75, 0.45)',
    message: 'linear-gradient(135deg, #1e1b4b, #4c1d95, #701a75)',
    text: '#fefce8',
    accent: '#fcd34d',
    badgeColor: '#d97706',
    radius: 24,
    style: 'gradient',
    opacity: 100,
    shadow: '0 16px 38px rgba(251, 191, 36, 0.28)',
    tag: 'ملكي',
  },
  {
    id: 'emerald-jewels',
    name: 'جواهر الزمرد',
    panel: 'rgba(6, 78, 59, 0.38)',
    message: 'linear-gradient(135deg, #065f46, #0d9488, #0369a1)',
    text: '#ecfdf5',
    accent: '#5eead4',
    badgeColor: '#14b8a6',
    radius: 22,
    style: 'gradient',
    opacity: 100,
    shadow: '0 14px 34px rgba(20, 184, 166, 0.34)',
    tag: 'جواهر',
  },
  {
    id: 'diamond-ice',
    name: 'كريستال الماس',
    panel: 'rgba(241, 245, 249, 0.3)',
    message: 'linear-gradient(135deg, #ffffff, #e0f2fe)',
    text: '#0f172a',
    accent: '#0284c7',
    badgeColor: '#0ea5e9',
    radius: 22,
    style: 'minimal',
    opacity: 98,
    shadow: '0 14px 32px rgba(14, 165, 233, 0.26)',
    tag: 'مضيء',
  },
  {
    id: 'berry-arcade',
    name: 'توت النيون الحيوي',
    panel: 'rgba(46, 16, 101, 0.4)',
    message: 'linear-gradient(135deg, #4c1d95, #be185d)',
    text: '#fdf4ff',
    accent: '#38bdf8',
    badgeColor: '#a855f7',
    radius: 26,
    style: 'bubble',
    opacity: 100,
    shadow: '0 14px 34px rgba(168, 85, 247, 0.36)',
    tag: 'أركيد',
  },
  {
    id: 'golden-carnival',
    name: 'كرنفال الذهب',
    panel: 'rgba(69, 26, 3, 0.45)',
    message: 'linear-gradient(135deg, #78350f, #b45309, #9f1239)',
    text: '#fffbeb',
    accent: '#fde047',
    badgeColor: '#f59e0b',
    radius: 20,
    style: 'cinema',
    opacity: 100,
    shadow: '0 14px 36px rgba(245, 158, 11, 0.35)',
    tag: 'احتفالي',
  },
  {
    id: 'velvet-lavender',
    name: 'لافندر ناعم',
    panel: 'transparent',
    message: 'linear-gradient(135deg, #f3e8ff, #fce7f3)',
    text: '#3b0764',
    accent: '#9333ea',
    badgeColor: '#a855f7',
    radius: 26,
    style: 'minimal',
    opacity: 98,
    shadow: '0 14px 30px rgba(147, 51, 234, 0.24)',
    tag: 'ناعم',
  },
  {
    id: 'neon',
    name: 'نيون زجاجي',
    panel: 'rgba(7,15,31,.72)',
    message: 'rgba(13,20,39,.92)',
    text: '#f8fafc',
    accent: '#67e8f9',
    badgeColor: '#06b6d4',
    radius: 22,
    style: 'glass',
    opacity: 94,
    shadow: '0 12px 30px rgba(6, 182, 212, 0.28)',
    tag: 'كلاسيك',
  },
  {
    id: 'gaming',
    name: 'واجهة جيمينج HUD',
    panel: 'transparent',
    message: 'linear-gradient(135deg, #0f172a, #1e293b)',
    text: '#f0fdf4',
    accent: '#a3e635',
    badgeColor: '#65a30d',
    radius: 10,
    style: 'gaming',
    opacity: 98,
    shadow: '0 12px 28px rgba(163, 230, 53, 0.25)',
    tag: 'HUD',
  },
  {
    id: 'glass-aurora',
    name: 'زجاج أورورا',
    panel: 'linear-gradient(135deg, rgba(15, 23, 42, 0.34), rgba(30, 64, 175, 0.22))',
    message: 'linear-gradient(135deg, rgba(15, 23, 42, 0.72), rgba(30, 64, 175, 0.48))',
    text: '#f8fafc', accent: '#7dd3fc', badgeColor: '#38bdf8', radius: 24,
    style: 'glass', opacity: 100, blur: 20,
    shadow: '0 18px 48px rgba(2, 132, 199, 0.24), inset 0 1px 0 rgba(255,255,255,0.24)', tag: 'زجاجي',
  },
  {
    id: 'glass-amethyst',
    name: 'زجاج بنفسجي',
    panel: 'linear-gradient(135deg, rgba(46, 16, 101, 0.34), rgba(88, 28, 135, 0.2))',
    message: 'linear-gradient(135deg, rgba(46, 16, 101, 0.72), rgba(126, 34, 206, 0.44))',
    text: '#faf5ff', accent: '#d8b4fe', badgeColor: '#c084fc', radius: 24,
    style: 'glass', opacity: 100, blur: 22,
    shadow: '0 18px 48px rgba(147, 51, 234, 0.24), inset 0 1px 0 rgba(255,255,255,0.25)', tag: 'زجاجي',
  },
  {
    id: 'glass-emerald',
    name: 'زجاج زمردي',
    panel: 'linear-gradient(135deg, rgba(6, 78, 59, 0.32), rgba(15, 118, 110, 0.2))',
    message: 'linear-gradient(135deg, rgba(6, 78, 59, 0.72), rgba(13, 148, 136, 0.44))',
    text: '#ecfdf5', accent: '#6ee7b7', badgeColor: '#34d399', radius: 24,
    style: 'glass', opacity: 100, blur: 20,
    shadow: '0 18px 48px rgba(16, 185, 129, 0.22), inset 0 1px 0 rgba(255,255,255,0.22)', tag: 'زجاجي',
  },
  {
    id: 'glass-frost',
    name: 'زجاج بلوري',
    panel: 'linear-gradient(135deg, rgba(226, 232, 240, 0.22), rgba(125, 211, 252, 0.16))',
    message: 'linear-gradient(135deg, rgba(241, 245, 249, 0.82), rgba(186, 230, 253, 0.68))',
    text: '#0f172a', accent: '#38bdf8', badgeColor: '#0284c7', radius: 24,
    style: 'glass', opacity: 100, blur: 18,
    shadow: '0 18px 46px rgba(14, 165, 233, 0.18), inset 0 1px 0 rgba(255,255,255,0.72)', tag: 'بلوري',
  },
];

const CHAT_CARD_SWATCHES = [
  { id: 'fiesta', label: 'أورورا مبهج', value: 'linear-gradient(135deg, #047857, #0284c7, #4f46e5)' },
  { id: 'candy', label: 'كاندي وردي', value: 'linear-gradient(135deg, #be185d, #7e22ce, #4338ca)' },
  { id: 'mango', label: 'مانجو مشرق', value: 'linear-gradient(135deg, #ea580c, #db2777, #9333ea)' },
  { id: 'jewel', label: 'زمردي لامع', value: 'linear-gradient(135deg, #065f46, #0d9488, #0284c7)' },
  { id: 'royal', label: 'ملكي ذهبي', value: 'linear-gradient(135deg, #312e81, #6d28d9, #a21caf)' },
  { id: 'diamond', label: 'أبيض لؤلؤي', value: 'linear-gradient(135deg, #ffffff, #e0f2fe)' },
];

const themeTypography: Record<string, { fontSize: number; nameSize: number }> = {
  'aurora-fiesta': { fontSize: 26, nameSize: 20 },
  'candy-pop': { fontSize: 26, nameSize: 20 },
  'sunset-mango': { fontSize: 26, nameSize: 20 },
  'cyber-prism': { fontSize: 25, nameSize: 19 },
  'royal-gala': { fontSize: 26, nameSize: 20 },
  'emerald-jewels': { fontSize: 25, nameSize: 19 },
  'diamond-ice': { fontSize: 24, nameSize: 19 },
  'berry-arcade': { fontSize: 26, nameSize: 20 },
  'golden-carnival': { fontSize: 26, nameSize: 20 },
  'velvet-lavender': { fontSize: 24, nameSize: 18 },
  neon: { fontSize: 24, nameSize: 18 },
  gaming: { fontSize: 24, nameSize: 18 },
};

const initialPanel: Rect = { x: 28, y: 52, width: 900, height: 380 };
const initialMessage: Rect = { x: 40, y: 130, width: 760, height: 170 };
const initialAuthor: Rect = { x: 40, y: 45, width: 760, height: 72 };
const initialBadge: Rect = { x: 104, y: 126, width: 300, height: 46 };
const handles: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function ChatEditorPanel({
  messages,
  overlayToken,
}: {
  messages: ChatMessage[];
  overlayToken: string;
}) {
  const [theme, setTheme] = useState('glass-aurora');
  const [themeCategory, setThemeCategory] = useState<'glass' | 'classic'>('glass');
  const activeTheme = themes.find((t) => t.id === theme) || themes[0];
  const [font, setFont] = useState('Alexandria');
  const [fontSize, setFontSize] = useState(26);
  const [nameSize, setNameSize] = useState(20);
  const [duration, setDuration] = useState(7);
  const [animation, setAnimation] = useState('pop');
  const [animationDuration, setAnimationDuration] = useState(560);
  const [sound, setSound] = useState(true);
  const [soundVolume, setSoundVolume] = useState(25);
  const [textColor, setTextColor] = useState('');
  const [accentColor, setAccentColor] = useState('');
  const [panelColor, setPanelColor] = useState('');
  const [messageColor, setMessageColor] = useState('');
  const [panelOpacity, setPanelOpacity] = useState(0);
  const [messageOpacity, setMessageOpacity] = useState(100);
  const [glassBlur, setGlassBlur] = useState(18);
  const [panelRadius, setPanelRadius] = useState(26);
  const [messageRadius, setMessageRadius] = useState(26);
  const [panelVisible, setPanelVisible] = useState(false);
  const [pinnedPreview, setPinnedPreview] = useState(true);
  const [panel, setPanel] = useState<Rect>(initialPanel);
  const [message, setMessage] = useState<Rect>(initialMessage);
  const [author, setAuthor] = useState<Rect>(initialAuthor);
  const [badge, setBadge] = useState<Rect>(initialBadge);
  const [badgeColor, setBadgeColor] = useState('#10b981');
  const [configLoaded, setConfigLoaded] = useState(false);
  const [syncState, setSyncState] = useState<'loading' | 'syncing' | 'synced' | 'error'>('loading');
  const pendingConfigRef = useRef<typeof config | null>(null);
  const configSaveInFlightRef = useRef(false);
  const [copiedLive, setCopiedLive] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [testSentFeedback, setTestSentFeedback] = useState(false);
  const [selected, setSelected] = useState<LayerKey>('message');
  const [layerOrder, setLayerOrder] = useState<LayerKey[]>(['panel', 'message', 'badge', 'author']);
  const [layerVisibility, setLayerVisibility] = useState<Record<LayerKey, boolean>>({
    panel: true,
    message: true,
    author: true,
    badge: true,
  });
  const [layerLocks, setLayerLocks] = useState<Record<LayerKey, boolean>>({
    panel: false,
    message: false,
    author: false,
    badge: false,
  });
  const [showGrid, setShowGrid] = useState(true);
  const [drag, setDrag] = useState<{
    layer: LayerKey;
    mode: 'move' | ResizeHandle;
    startX: number;
    startY: number;
    origin: Rect;
  } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [previewOn, setPreviewOn] = useState(true);

  const livePreview = messages[messages.length - 1] || {
    id: 'preview',
    authorName: 'أحمد الداعم 💎',
    authorAvatar: null,
    authorChannelId: null,
    text: 'عاش يا بطل! بث رائع ومبهج جداً ✨💎👑',
    publishedAt: new Date().toISOString(),
  };
  const preview = livePreview;

  const resolvedAccent = accentColor || activeTheme.accent;

  const config = useMemo(
    () => ({
      theme,
      font,
      fontSize,
      nameSize,
      duration,
      animation,
      animationDuration,
      sound,
      soundVolume,
      textColor: textColor || activeTheme.text,
      bgColor: messageColor || activeTheme.message,
      accent: resolvedAccent,
      boxShadow: activeTheme.shadow,
      themeStyle: activeTheme.style,
      glassBlur,
      panelColor: panelColor || activeTheme.panel,
      panelOpacity,
      panelRadius,
      messageRadius,
      panelVisible,
      pinnedPreview,
      panel,
      message,
      author,
      badge,
      badgeColor,
      layerOrder,
      layerVisibility,
      layerLocks,
      messageOpacity,
    }),
    [
      theme,
      font,
      fontSize,
      nameSize,
      duration,
      animation,
      animationDuration,
      sound,
      soundVolume,
      textColor,
      activeTheme,
      messageColor,
      resolvedAccent,
      panelColor,
      panelOpacity,
      panelRadius,
      messageRadius,
      panelVisible,
      pinnedPreview,
      panel,
      message,
      author,
      badge,
      badgeColor,
      layerOrder,
      layerVisibility,
      layerLocks,
      messageOpacity,
      glassBlur,
    ],
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/api/chat-overlay/config', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const c = data?.config;
        if (c) {
          if (typeof c.theme === 'string') {
            setTheme(c.theme);
            const savedTheme = themes.find((item) => item.id === c.theme);
            if (savedTheme) setThemeCategory(savedTheme.style === 'glass' ? 'glass' : 'classic');
          }
          if (typeof c.font === 'string') setFont(c.font);
          if (typeof c.fontSize === 'number') setFontSize(c.fontSize);
          if (typeof c.nameSize === 'number') setNameSize(c.nameSize);
          if (typeof c.duration === 'number') setDuration(c.duration);
          if (typeof c.animation === 'string') setAnimation(c.animation);
          if (typeof c.animationDuration === 'number') setAnimationDuration(Math.max(250, Math.min(1400, c.animationDuration)));
          if (typeof c.sound === 'boolean') setSound(c.sound);
          if (typeof c.soundVolume === 'number') setSoundVolume(c.soundVolume);
          if (typeof c.textColor === 'string') setTextColor(c.textColor);
          if (typeof c.accent === 'string') setAccentColor(c.accent);
          if (typeof c.panelColor === 'string') setPanelColor(c.panelColor);
          if (typeof c.bgColor === 'string') setMessageColor(c.bgColor);
          if (typeof c.panelOpacity === 'number') setPanelOpacity(c.panelOpacity);
          if (typeof c.messageOpacity === 'number') setMessageOpacity(c.messageOpacity);
          if (typeof c.glassBlur === 'number') setGlassBlur(Math.max(0, Math.min(32, c.glassBlur)));
          if (typeof c.panelRadius === 'number') setPanelRadius(c.panelRadius);
          if (typeof c.messageRadius === 'number') setMessageRadius(c.messageRadius);
          if (typeof c.panelVisible === 'boolean') setPanelVisible(c.panelVisible);
          if (typeof c.pinnedPreview === 'boolean') setPinnedPreview(c.pinnedPreview);
          if (c.panel) setPanel(c.panel);
          if (c.message) setMessage(c.message);
          if (c.author) setAuthor(c.author);
          if (c.badge) setBadge(c.badge);
          if (typeof c.badgeColor === 'string') setBadgeColor(c.badgeColor);
          if (Array.isArray(c.layerOrder))
            setLayerOrder(
              c.layerOrder.filter((k: unknown): k is LayerKey =>
                ['panel', 'message', 'author', 'badge'].includes(String(k)),
              ),
            );
          if (c.layerVisibility) setLayerVisibility((v) => ({ ...v, ...c.layerVisibility }));
          if (c.layerLocks) setLayerLocks((v) => ({ ...v, ...c.layerLocks }));
        }
        setConfigLoaded(true);
        setSyncState('synced');
      })
      .catch(() => {
        setConfigLoaded(true);
        setSyncState('synced');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pushConfigToObs = useCallback((payload: typeof config) => {
    // Keep only the newest pending layout and serialize writes. Rapid pointer-drag
    // updates must never let an older, slower POST overwrite the final position.
    pendingConfigRef.current = payload;
    if (configSaveInFlightRef.current) return;

    configSaveInFlightRef.current = true;
    const flushLatestConfig = async () => {
      while (pendingConfigRef.current) {
        const nextConfig = pendingConfigRef.current;
        pendingConfigRef.current = null;
        setSyncState('syncing');
        try {
          const response = await fetch('/api/chat-overlay/config', {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextConfig),
          });
          if (!response.ok) {
            throw new Error(`Config save failed: HTTP ${response.status}`);
          }
          if (!pendingConfigRef.current) setSyncState('synced');
        } catch {
          if (!pendingConfigRef.current) setSyncState('error');
        }
      }
      configSaveInFlightRef.current = false;
    };

    void flushLatestConfig();
  }, []);

  useEffect(() => {
    if (!configLoaded) return;
    const timer = window.setTimeout(() => {
      pushConfigToObs(config);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [config, configLoaded, pushConfigToObs]);

  // Clean permanent URL that listens live via WebSocket to every change in OBS!
  const liveObsUrl = `${window.location.origin}/overlay/chat?token=${encodeURIComponent(overlayToken)}`;
  const obsPreviewUrl = `${liveObsUrl}&preview=1`;

  const copyLiveUrl = () => {
    void navigator.clipboard?.writeText(liveObsUrl);
    setCopiedLive(true);
    window.setTimeout(() => setCopiedLive(false), 1800);
  };

  const openObsPreview = () => {
    void navigator.clipboard?.writeText(obsPreviewUrl);
    window.open(obsPreviewUrl, '_blank', 'noopener,noreferrer');
  };

  const sendInstantTestComment = async () => {
    setSendingTest(true);
    try {
      const res = await fetch('/api/chat-overlay/test-message', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: 'كريم الداعم 💎',
          text: 'مبروك! تصميم المحادثة العصرية شغال لحظياً في OBS ✨💎👑',
        }),
      });
      if (res.ok) {
        setTestSentFeedback(true);
        window.setTimeout(() => setTestSentFeedback(false), 2000);
      }
    } finally {
      setSendingTest(false);
    }
  };

  const applyChatTheme = (t: Theme) => {
    setTheme(t.id);
    setTextColor('');
    setAccentColor('');
    setPanelColor('');
    setMessageColor('');
    setBadgeColor(t.badgeColor);
    setPanelRadius(t.radius);
    setMessageRadius(t.radius);
    // A selected theme must reveal its own panel background. Previously the
    // panel could remain hidden with opacity 0 from the initial/default state.
    setPanelOpacity(100);
    setPanelVisible(t.panel !== 'transparent');
    setMessageOpacity(t.opacity);
    setGlassBlur(t.blur ?? 18);
    setFontSize(themeTypography[t.id]?.fontSize ?? 25);
    setNameSize(themeTypography[t.id]?.nameSize ?? 19);
  };

  const start = (e: ReactPointerEvent, layer: LayerKey, mode: 'move' | ResizeHandle) => {
    e.preventDefault();
    e.stopPropagation();
    if (layerLocks[layer]) return;
    const rect =
      layer === 'panel' ? panel : layer === 'author' ? author : layer === 'badge' ? badge : message;
    setSelected(layer);
    setDrag({ layer, mode, startX: e.clientX, startY: e.clientY, origin: { ...rect } });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = ((e.clientX - drag.startX) * 1920) / rect.width;
      const dy = ((e.clientY - drag.startY) * 1080) / rect.height;
      const a = drag.origin;
      let x = a.x;
      let y = a.y;
      let width = a.width;
      let height = a.height;
      if (drag.mode === 'move') {
        x = Math.max(0, Math.min(1920 - a.width, a.x + dx));
        y = Math.max(0, Math.min(1080 - a.height, a.y + dy));
      } else {
        if (drag.mode.includes('e'))
          width = Math.max(drag.layer === 'badge' ? 20 : 180, a.width + dx);
        if (drag.mode.includes('s'))
          height = Math.max(drag.layer === 'badge' ? 12 : 80, a.height + dy);
        if (drag.mode.includes('w')) {
          const shift = Math.min(dx, a.width - (drag.layer === 'badge' ? 20 : 180));
          x = a.x + shift;
          width = a.width - shift;
        }
        if (drag.mode.includes('n')) {
          const shift = Math.min(dy, a.height - (drag.layer === 'badge' ? 12 : 80));
          y = a.y + shift;
          height = a.height - shift;
        }
        width = Math.min(width, 1920 - x);
        height = Math.min(height, 1080 - y);
      }
      const next = { x, y, width, height };
      if (drag.layer === 'panel') setPanel(next);
      else if (drag.layer === 'author') setAuthor(next);
      else if (drag.layer === 'badge') setBadge(next);
      else setMessage(next);
    };
    const up = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag, panel, message, author, badge]);

  const reset = () => {
    setPanel(initialPanel);
    setMessage(initialMessage);
    setAuthor(initialAuthor);
    setBadge(initialBadge);
    setBadgeColor(activeTheme.badgeColor);
    setSelected('message');
  };

  const bgFor = (layer: LayerKey) =>
    layer === 'panel' ? panelColor || activeTheme.panel : messageColor || activeTheme.message;

  const boxStyle = (layer: LayerKey) => {
    const r =
      layer === 'panel' ? panel : layer === 'author' ? author : layer === 'badge' ? badge : message;
    return {
      position: 'absolute' as const,
      left: `${(r.x / 1920) * 100}%`,
      top: `${(r.y / 1080) * 100}%`,
      width: `${(r.width / 1920) * 100}%`,
      height: `${(r.height / 1080) * 100}%`,
      background:
        layer === 'panel'
          ? panelVisible
            ? bgFor('panel')
            : 'transparent'
          : layer === 'author'
            ? 'transparent'
            : layer === 'badge'
              ? badgeColor
              : bgFor('message'),
      opacity: layer === 'panel' ? panelOpacity / 100 : layer === 'message' ? messageOpacity / 100 : 1,
      borderRadius: `${layer === 'panel' ? panelRadius : layer === 'badge' ? 10 : layer === 'author' ? 0 : messageRadius}px`,
      border:
        layer === 'panel'
          ? '1px solid rgba(255,255,255,.25)'
          : layer === 'author'
            ? '1px dashed rgba(255,255,255,.35)'
            : layer === 'badge'
              ? `1px solid ${badgeColor}`
              : activeTheme.style === 'glass' && layer === 'message'
                ? '1px solid rgba(255,255,255,0.32)'
                : `2px solid ${resolvedAccent}`,
      boxSizing: 'border-box' as const,
      // Glass effects are exclusive to Glass themes; Classic stays plain.
      backdropFilter: activeTheme.style === 'glass' && (layer === 'panel' || layer === 'message') ? `blur(${glassBlur}px) saturate(${layer === 'panel' ? 145 : 155}%)` : 'none',
      WebkitBackdropFilter: activeTheme.style === 'glass' && (layer === 'panel' || layer === 'message') ? `blur(${glassBlur}px) saturate(${layer === 'panel' ? 145 : 155}%)` : 'none',
    };
  };

  const renderHandles = (layer: LayerKey) => (
    <>
      {handles.map((h) => {
        const pos: Record<ResizeHandle, CSSProperties> = {
          nw: { left: -6, top: -6, cursor: 'nwse-resize' },
          n: { left: '50%', top: -6, transform: 'translateX(-50%)', cursor: 'ns-resize' },
          ne: { right: -6, top: -6, cursor: 'nesw-resize' },
          e: { right: -6, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' },
          se: { right: -6, bottom: -6, cursor: 'nwse-resize' },
          s: { left: '50%', bottom: -6, transform: 'translateX(-50%)', cursor: 'ns-resize' },
          sw: { left: -6, bottom: -6, cursor: 'nesw-resize' },
          w: { left: -6, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' },
        };
        return (
          <div
            key={h}
            onPointerDown={(e) => start(e, layer, h)}
            style={{
              position: 'absolute',
              width: 13,
              height: 13,
              borderRadius: 4,
              background: '#f59e0b',
              border: '2px solid white',
              zIndex: 30,
              ...pos[h],
            }}
          />
        );
      })}
    </>
  );

  const panelBox = boxStyle('panel');
  const messageBox = boxStyle('message');
  const authorBox = boxStyle('author');
  const badgeBox = boxStyle('badge');
  const layerNames: Record<LayerKey, string> = {
    panel: 'الخلفية',
    message: 'صندوق التعليق',
    author: 'اسم وصورة صاحب التعليق',
    badge: 'الشريط / المربع أسفل الاسم',
  };

  const moveLayer = (key: LayerKey, delta: number) =>
    setLayerOrder((order) => {
      const next = [...order];
      const i = next.indexOf(key);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= next.length) return order;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const toggleLayer = (key: LayerKey) => setLayerVisibility((v) => ({ ...v, [key]: !v[key] }));
  const toggleLock = (key: LayerKey) => setLayerLocks((v) => ({ ...v, [key]: !v[key] }));
  const layerZ = (key: LayerKey) => 10 + layerOrder.indexOf(key);

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-white">محرر المحادثة المباشرة (مزامنة لحظية مع OBS)</h2>
          <p className="mt-1 text-sm text-slate-400">
            ثيمات عصرية 2026 مع تعديل بصري بالماوس — أي تعديل هنا ينعكس فوراً داخل OBS دون إعادة إضافة الرابط.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${
              syncState === 'synced'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : syncState === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${syncState === 'syncing' ? 'animate-pulse' : ''}`} />
            <span>
              {syncState === 'synced'
                ? 'تم حفظ التخطيط ومزامنته مع OBS'
                : syncState === 'error'
                  ? 'تعذر حفظ التخطيط — غيّر الإعداد لإعادة المحاولة'
                  : 'جاري إرسال التخطيط إلى OBS...'}
            </span>
          </span>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-white hover:bg-slate-800"
          >
            <RotateCcw className="ml-1 inline h-4 w-4" />
            إعادة ضبط
          </button>
          <button
            type="button"
            onClick={() => setPreviewOn((v) => !v)}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-white hover:bg-slate-800"
          >
            {previewOn ? <EyeOff className="ml-1 inline h-4 w-4" /> : <Eye className="ml-1 inline h-4 w-4" />}
            {previewOn ? 'إخفاء المعاينة' : 'إظهار المعاينة'}
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[.92fr_1.08fr]">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-bold text-white">
                <Sparkles className="h-4 w-4 text-fuchsia-400" />
                <span>ثيمات زجاجية Glass 2026</span>
              </h3>
              <p className="text-xs text-slate-400">
                اختر طبقة زجاجية شفافة بتمويه وإضاءة ناعمة؛ ستظهر في المعاينة وOBS لحظياً.
              </p>
            </div>
          </div>

          <div className="flex gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-1">
            <button type="button" onClick={() => { setThemeCategory('glass'); const first = themes.find((t) => t.id.startsWith('glass-')); if (first) applyChatTheme(first); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${themeCategory === 'glass' ? 'bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-400/30' : 'text-slate-400 hover:text-white'}`}>
              مجموعة Glass
            </button>
            <button type="button" onClick={() => { setThemeCategory('classic'); const first = themes.find((t) => t.style !== 'glass'); if (first) applyChatTheme(first); }} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${themeCategory === 'classic' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}>
              الثيمات الكلاسيكية
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {themes.filter((t) => themeCategory === 'glass' ? t.style === 'glass' : t.style !== 'glass').map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyChatTheme(t)}
                className={`rounded-xl border p-2 text-right transition ${
                  theme === t.id
                    ? 'border-amber-400 bg-amber-400/10 ring-1 ring-amber-400/40'
                    : 'border-slate-700 hover:border-slate-500'
                }`}
              >
                <div
                  className="mb-2 flex h-12 items-center gap-2 rounded-lg p-2"
                  style={{
                    background: t.message,
                    border: `2px solid ${t.accent}`,
                    borderRadius: Math.min(18, t.radius),
                    boxShadow: t.shadow,
                    backdropFilter: t.style === 'glass' ? `blur(${t.blur ?? 18}px) saturate(155%)` : 'none',
                    WebkitBackdropFilter: t.style === 'glass' ? `blur(${t.blur ?? 18}px) saturate(155%)` : 'none',
                  }}
                >
                  <span className="h-5 w-5 shrink-0 rounded-full" style={{ background: t.accent }} />
                  <span className="h-2 flex-1 rounded" style={{ background: t.text }} />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-bold text-slate-100">{t.name}</span>
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                    {t.tag}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {activeTheme.style === 'glass' && (
            <div className="rounded-xl border border-cyan-400/20 bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-cyan-100">
                <span>قوة التمويه الزجاجي</span>
                <span className="tabular-nums">{glassBlur}px</span>
              </div>
              <input
                type="range"
                min="0"
                max="32"
                step="1"
                value={glassBlur}
                onChange={(e) => setGlassBlur(Number(e.target.value))}
                className="w-full accent-cyan-400"
                aria-label="قوة التمويه الزجاجي"
              />
              <p className="text-[11px] text-slate-400">يزيد وضوح تأثير الزجاج المصنفر في خلفية التعليق.</p>
            </div>
          )}

          {/* Quick joyful gradients for message card */}
          <div className="rounded-xl border border-fuchsia-500/25 bg-slate-950/70 p-3 space-y-2">
            <div className="text-xs font-bold text-fuchsia-200">
              تدرجات ألوان مبهجة لبطاقة الكلام (تسمع لحظياً في OBS)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CHAT_CARD_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => {
                    setMessageColor(sw.value);
                    if (sw.id === 'diamond') setTextColor('#0f172a');
                    else setTextColor('#ffffff');
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                    (messageColor || activeTheme.message) === sw.value
                      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded"
                    style={{ background: sw.value }}
                  />
                  <span className="truncate">{sw.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-300">
              الطبقة المحددة
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value as LayerKey)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"
              >
                <option value="author">اسم وصورة صاحب التعليق</option>
                <option value="badge">الشريط / المربع أسفل الاسم</option>
                <option value="message">صندوق الكلام</option>
                <option value="panel">المربع الخلفي</option>
              </select>
            </label>
            <label className="text-xs text-slate-300">
              الخط
              <select
                value={font}
                onChange={(e) => setFont(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"
              >
                <option>Alexandria</option>
                <option>Cairo</option>
                <option>Rubik</option>
                <option>Tajawal</option>
                <option>Outfit</option>
                <option>Tahoma</option>
              </select>
            </label>
            <label className="text-xs text-slate-300">
              حجم الكلام {fontSize}px
              <input
                type="range"
                min="14"
                max="44"
                value={fontSize}
                onChange={(e) => setFontSize(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <label className="text-xs text-slate-300">
              تكبير اسم صاحب التعليق {nameSize}px
              <input
                type="range"
                min="12"
                max="72"
                step="1"
                value={nameSize}
                onChange={(e) => setNameSize(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
              <span className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>صغير</span>
                <span>حتى 72px</span>
                <span>كبير</span>
              </span>
            </label>
            <label className="text-xs text-slate-300">
              لون الإطار والاسم
              <input
                type="color"
                value={resolvedAccent.startsWith('#') ? resolvedAccent : '#6ee7b7'}
                onChange={(e) => setAccentColor(e.target.value)}
                className="mt-1 block h-9 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="text-xs text-slate-300">
              لون الشريط أسفل الاسم
              <input
                type="color"
                value={badgeColor.startsWith('#') ? badgeColor : '#10b981'}
                onChange={(e) => setBadgeColor(e.target.value)}
                className="mt-1 block h-9 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="text-xs text-slate-300">
              لون الكلام
              <input
                type="color"
                value={(textColor || activeTheme.text).startsWith('#') ? textColor || activeTheme.text : '#ffffff'}
                onChange={(e) => setTextColor(e.target.value)}
                className="mt-1 block h-9 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="text-xs text-slate-300">
              لون موحد لبطاقة الكلام
              <input
                type="color"
                value={messageColor && messageColor.startsWith('#') ? messageColor : '#4f46e5'}
                onChange={(e) => setMessageColor(e.target.value)}
                className="mt-1 block h-9 w-full cursor-pointer rounded bg-transparent"
              />
            </label>
            <label className="text-xs text-slate-300">
              شفافية بطاقة الكلام {messageOpacity}%
              <input
                type="range"
                min="0"
                max="100"
                value={messageOpacity}
                onChange={(e) => setMessageOpacity(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <label className="text-xs text-slate-300">
              استدارة الزوايا {messageRadius}px
              <input
                type="range"
                min="0"
                max="40"
                value={messageRadius}
                onChange={(e) => setMessageRadius(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <label className="text-xs text-slate-300">
              مدة ظهور الرسالة {duration} ث
              <input
                type="range"
                min="3"
                max="30"
                value={duration}
                onChange={(e) => setDuration(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <label className="text-xs text-slate-300">
              حركة الظهور
              <select
                value={animation}
                onChange={(e) => setAnimation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2"
              >
                <option value="pop">انبثاق عصري</option>
                <option value="slide">انزلاق</option>
                <option value="fade">تلاشي</option>
                <option value="rise">صعود</option>
                <option value="blur">كشف زجاجي</option>
                <option value="flip">قلب ثلاثي الأبعاد</option>
                <option value="elastic">ارتداد مرن</option>
                <option value="glide">انزلاق سينمائي</option>
                <option value="glow">توهج ضوئي</option>
              </select>
            </label>
            <label className="text-xs text-slate-300">
              سرعة الحركة {animationDuration} مللي ثانية
              <input
                type="range"
                min="250"
                max="1400"
                step="50"
                value={animationDuration}
                onChange={(e) => setAnimationDuration(+e.target.value)}
                className="mt-2 w-full accent-cyan-400"
              />
            </label>
            <label className="text-xs text-slate-300">
              شفافية الخلفية {panelOpacity}%
              <input
                type="range"
                min="0"
                max="100"
                value={panelOpacity}
                onChange={(e) => { const value = +e.target.value; setPanelOpacity(value); if (value > 0) setPanelVisible(true); }}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={panelVisible}
                  onChange={(e) => setPanelVisible(e.target.checked)}
                />
                إظهار المربع الخلفي
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />
                صوت تنبيه التعليقات
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="flex-1 text-xs text-slate-300">
              مستوى الصوت {soundVolume}%
              <input
                type="range"
                min="0"
                max="100"
                value={soundVolume}
                onChange={(e) => setSoundVolume(+e.target.value)}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
            <Volume2 className="h-5 w-5 text-slate-400" />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-white">مساحة العمل 1920 × 1080</h3>
            <span className="text-xs text-slate-400">
              اسحب العنصر للتحريك ومقابضه الثمانية لتغيير الحجم
            </span>
          </div>

          {/* Instant OBS Sync Controls */}
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="flex items-center gap-1.5 text-sm font-black text-emerald-200">
                  <Gem className="h-4 w-4 text-cyan-300" />
                  <span>التسميع اللحظي داخل OBS أثناء التعديل</span>
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  أضف الرابط المباشر في OBS مرة واحدة فقط — سيتحدث التصميم والألوان والموضع لحظياً بدون إعادة تحميل!
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={sendingTest}
                  onClick={() => void sendInstantTestComment()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {testSentFeedback ? 'تم الإرسال لـ OBS!' : 'إرسال تعليق تجريبي لحظي إلى OBS'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openObsPreview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>نافذة معاينة OBS</span>
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-slate-950/70 px-3 py-2 text-xs font-bold text-emerald-100 cursor-pointer">
              <input
                type="checkbox"
                checked={pinnedPreview}
                onChange={(e) => setPinnedPreview(e.target.checked)}
                className="h-4 w-4 accent-emerald-400"
              />
              <span>
                تثبيت المعاينة الحية داخل OBS أثناء التعديل (يُبقي رسالة المعاينة ظاهرة في OBS لتشاهد تغييراتك لحظياً — أطفئه قبل بدء البث الحقيقي)
              </span>
            </label>
          </div>

          <div
            ref={stageRef}
            className="relative mx-auto w-full overflow-hidden rounded-xl border border-slate-600 select-none"
            style={{
              aspectRatio: '16 / 9',
              backgroundColor: '#111827',
              backgroundImage: showGrid
                ? 'linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px)'
                : 'none',
              backgroundSize: '32px 32px',
              touchAction: 'none',
            }}
          >
            {previewOn && (
              <>
                {layerVisibility.panel && panelVisible && (
                  <div
                    onPointerDown={(e) => start(e, 'panel', 'move')}
                    style={{
                      ...panelBox,
                      zIndex: layerZ('panel'),
                      background: bgFor('panel'),
                      border: '1px dashed rgba(255,255,255,.65)',
                      cursor: layerLocks.panel ? 'default' : 'move',
                    }}
                  >
                    {selected === 'panel' && !layerLocks.panel && renderHandles('panel')}
                  </div>
                )}
                {layerVisibility.author && (
                  <div
                    className={`chat-motion-preview chat-motion-${animation}`}
                    onPointerDown={(e) => start(e, 'author', 'move')}
                    style={{ ...({ '--chat-motion-duration': `${animationDuration}ms` } as React.CSSProperties),
                      ...authorBox,
                      zIndex: layerZ('author'),
                      cursor: layerLocks.author ? 'default' : 'move',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '6px 10px',
                      boxSizing: 'border-box',
                    }}
                  >
                    <div
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-600"
                      style={{
                        border: `3px solid ${resolvedAccent}`,
                        boxShadow: `0 0 18px ${resolvedAccent}88`,
                      }}
                    >
                      {preview.authorAvatar && (
                        <img src={preview.authorAvatar} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: 5,
                        minWidth: 0,
                      }}
                    >
                      <strong
                        style={{
                          fontFamily: font,
                          fontSize: `${nameSize}px`,
                          color: resolvedAccent,
                          textShadow: '0 2px 6px rgba(0,0,0,0.75)',
                          lineHeight: 1.1,
                        }}
                      >
                        {preview.authorName}
                      </strong>
                    </div>
                    {selected === 'author' && !layerLocks.author && renderHandles('author')}
                  </div>
                )}
                {layerVisibility.badge && (
                  <div
                    onPointerDown={(e) => start(e, 'badge', 'move')}
                    style={{
                      ...badgeBox,
                      zIndex: layerZ('badge'),
                      cursor: layerLocks.badge ? 'default' : 'move',
                    }}
                  >
                    {selected === 'badge' && !layerLocks.badge && renderHandles('badge')}
                  </div>
                )}
                {layerVisibility.message && (
                  <div
                    className={`chat-motion-preview chat-motion-${animation}`}
                    onPointerDown={(e) => start(e, 'message', 'move')}
                    style={{ ...({ '--chat-motion-duration': `${animationDuration}ms` } as React.CSSProperties),
                      ...messageBox,
                      zIndex: layerZ('message'),
                      background: bgFor('message'),
                      color: textColor || activeTheme.text,
                      border: activeTheme.style === 'glass' ? '1px solid rgba(255,255,255,0.32)' : `2px solid ${resolvedAccent}`,
                      backgroundImage: activeTheme.style === 'glass' ? `linear-gradient(135deg, rgba(255,255,255,0.12), rgba(255,255,255,0.025)), ${bgFor('message')}` : undefined,
                      cursor: layerLocks.message ? 'default' : 'move',
                      padding: '12px 16px',
                      overflow: 'hidden',
                      boxShadow: activeTheme.shadow,
                      backdropFilter: activeTheme.style === 'glass' ? `blur(${glassBlur}px) saturate(155%)` : 'none',
                      WebkitBackdropFilter: activeTheme.style === 'glass' ? `blur(${glassBlur}px) saturate(155%)` : 'none',
                      display: 'block',
                      minHeight: Math.max(70, message.height),
                      height: 'auto',
                      maxHeight: 500,
                      boxSizing: 'border-box',
                    }}
                  >
                    <div
                      style={{
                        fontFamily: font,
                        fontSize: `${fontSize}px`,
                        overflowWrap: 'anywhere',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.45,
                      }}
                    >
                      {preview.text}
                    </div>
                    {selected === 'message' && !layerLocks.message && renderHandles('message')}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-white">نظام الطبقات</h4>
              <span className="text-[10px] text-slate-400">من الخلف إلى الأمام</span>
            </div>
            {[...layerOrder].reverse().map((key) => (
              <div
                key={key}
                className={`flex items-center gap-2 rounded-lg border p-2 ${
                  selected === key
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-slate-700 bg-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelected(key)}
                  className="flex-1 text-right text-xs font-bold text-slate-100"
                >
                  {layerNames[key]}
                </button>
                <button
                  type="button"
                  onClick={() => moveLayer(key, 1)}
                  className="rounded bg-slate-800 px-2 py-1 text-xs text-white"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveLayer(key, -1)}
                  className="rounded bg-slate-800 px-2 py-1 text-xs text-white"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => toggleLayer(key)}
                  className="rounded bg-slate-800 px-2 py-1 text-xs text-white"
                >
                  {layerVisibility[key] ? '◉' : '○'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleLock(key)}
                  className="rounded bg-slate-800 px-2 py-1 text-xs text-white"
                >
                  {layerLocks[key] ? '🔒' : '🔓'}
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelected('author')}
              className={`rounded-lg px-3 py-2 text-xs ${
                selected === 'author' ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-white'
              }`}
            >
              تحديد الاسم والصورة
            </button>
            <button
              type="button"
              onClick={() => setSelected('badge')}
              className={`rounded-lg px-3 py-2 text-xs ${
                selected === 'badge' ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-white'
              }`}
            >
              تحديد الشريط أسفل الاسم
            </button>
            <button
              type="button"
              onClick={() => setSelected('message')}
              className={`rounded-lg px-3 py-2 text-xs ${
                selected === 'message' ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-white'
              }`}
            >
              <Move className="ml-1 inline h-3 w-3" />
              تحديد الكلام
            </button>
            <button
              type="button"
              onClick={() => setSelected('panel')}
              className={`rounded-lg px-3 py-2 text-xs ${
                selected === 'panel' ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-white'
              }`}
            >
              <Maximize2 className="ml-1 inline h-3 w-3" />
              تحديد المربع الخلفي
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-white"
            >
              {showGrid ? 'إخفاء الشبكة' : 'إظهار الشبكة'}
            </button>
            <button
              type="button"
              onClick={copyLiveUrl}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400"
            >
              {copiedLive ? <Check className="ml-1 inline h-4 w-4" /> : <Copy className="ml-1 inline h-4 w-4" />}
              {copiedLive ? 'تم نسخ رابط OBS!' : 'نسخ رابط OBS المباشر (يتحدث لحظياً)'}
            </button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-slate-400">
            <span>
              الموضع: {Math.round(message.x)}، {Math.round(message.y)}
            </span>
            <span>
              الحجم: {Math.round(message.width)} × {Math.round(message.height)}
            </span>
            <span>التعليقات: {messages.length}</span>
            <span>المزامنة: {configLoaded ? 'تلقائية فورية عبر WebSocket' : 'جارٍ التحميل'}</span>
          </div>

          <div dir="ltr" className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-[11px] font-mono text-amber-200 break-all select-all text-left">
            {liveObsUrl}
          </div>
        </section>
      </div>
    </div>
  );
}
