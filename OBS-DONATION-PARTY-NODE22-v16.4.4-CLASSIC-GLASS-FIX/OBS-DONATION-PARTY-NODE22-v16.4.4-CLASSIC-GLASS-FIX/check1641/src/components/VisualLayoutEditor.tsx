import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gift,
  Grid,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  Palette,
  Play,
  Plus,
  Redo,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Undo,
  Unlock,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { EVENT_LABELS } from '../i18n/translations.ts';
import type {
  CustomLayoutPreset,
  DonationEvent,
  DonationEventType,
  LayerLayout,
  LayoutPresetName,
  ObsSyncSummary,
  PublicAppSettings,
  VisualLayoutState,
} from '../types/donation.ts';
import { CelebrationOverlay } from './CelebrationOverlay.tsx';
import streamStageBackground from '../assets/images/stream_stage_bg_1796997408616.jpg';

interface VisualLayoutEditorProps {
  settings: PublicAppSettings;
  obsSync?: ObsSyncSummary;
  onSaveLayout: (
    updatedConfigs: Record<DonationEventType | 'large_vip' | 'default', VisualLayoutState>,
    customPresets?: CustomLayoutPreset[],
    globalPatch?: Partial<Pick<PublicAppSettings, 'messageBoxBg' | 'messageBoxBorderColor' | 'messageBoxTextColor' | 'supportMessageSize'>>,
  ) => void | Promise<void>;
  onTriggerTestEvent: (eventType: DonationEventType) => void;
  lang: 'ar' | 'en';
}

type LayerKey = keyof VisualLayoutState['layers'];
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const PRESET_BUILDERS: Record<
  LayoutPresetName,
  (w: number, h: number) => VisualLayoutState['layers']
> = {
  right_news: (w, h) => ({
    panel: { x: w - 640, y: 120, width: 580, height: 440, align: 'right', visible: true, locked: false },
    title: { x: w - 600, y: 150, width: 500, height: 45, align: 'right', visible: true, locked: false },
    donorName: { x: w - 600, y: 215, width: 500, height: 75, align: 'right', visible: true, locked: false },
    amount: { x: w - 600, y: 310, width: 500, height: 60, align: 'right', visible: true, locked: false },
    message: { x: w - 600, y: 390, width: 500, height: 120, align: 'right', visible: true, locked: false },
    graphics: { x: w - 350, y: 55, width: 140, height: 70, align: 'center', visible: true, locked: false },
    particles: { x: w - 700, y: 30, width: 680, height: 600, align: 'center', visible: true, locked: false },
    confetti: { x: w - 700, y: 30, width: 680, height: 600, align: 'center', visible: true, locked: false },
  }),
  left_side: (_w, _h) => ({
    panel: { x: 60, y: 120, width: 580, height: 440, align: 'left', visible: true, locked: false },
    title: { x: 100, y: 150, width: 500, height: 45, align: 'left', visible: true, locked: false },
    donorName: { x: 100, y: 215, width: 500, height: 75, align: 'left', visible: true, locked: false },
    amount: { x: 100, y: 310, width: 500, height: 60, align: 'left', visible: true, locked: false },
    message: { x: 100, y: 390, width: 500, height: 120, align: 'left', visible: true, locked: false },
    graphics: { x: 280, y: 55, width: 140, height: 70, align: 'center', visible: true, locked: false },
    particles: { x: 40, y: 30, width: 680, height: 600, align: 'center', visible: true, locked: false },
    confetti: { x: 40, y: 30, width: 680, height: 600, align: 'center', visible: true, locked: false },
  }),
  bottom_center: (w, h) => ({
    panel: { x: (w - 760) / 2, y: h - 480, width: 760, height: 420, align: 'center', visible: true, locked: false },
    title: { x: (w - 660) / 2, y: h - 450, width: 660, height: 45, align: 'center', visible: true, locked: false },
    donorName: { x: (w - 660) / 2, y: h - 390, width: 660, height: 75, align: 'center', visible: true, locked: false },
    amount: { x: (w - 660) / 2, y: h - 305, width: 660, height: 60, align: 'center', visible: true, locked: false },
    message: { x: (w - 660) / 2, y: h - 230, width: 660, height: 140, align: 'center', visible: true, locked: false },
    graphics: { x: (w - 140) / 2, y: h - 540, width: 140, height: 70, align: 'center', visible: true, locked: false },
    particles: { x: (w - 860) / 2, y: h - 560, width: 860, height: 530, align: 'center', visible: true, locked: false },
    confetti: { x: (w - 860) / 2, y: h - 560, width: 860, height: 530, align: 'center', visible: true, locked: false },
  }),
  top_center: (w, _h) => ({
    panel: { x: (w - 760) / 2, y: 50, width: 760, height: 400, align: 'center', visible: true, locked: false },
    title: { x: (w - 660) / 2, y: 70, width: 660, height: 45, align: 'center', visible: true, locked: false },
    donorName: { x: (w - 660) / 2, y: 130, width: 660, height: 70, align: 'center', visible: true, locked: false },
    amount: { x: (w - 660) / 2, y: 210, width: 660, height: 55, align: 'center', visible: true, locked: false },
    message: { x: (w - 660) / 2, y: 280, width: 660, height: 120, align: 'center', visible: true, locked: false },
    graphics: { x: (w - 140) / 2, y: 10, width: 140, height: 50, align: 'center', visible: true, locked: false },
    particles: { x: (w - 860) / 2, y: 20, width: 860, height: 500, align: 'center', visible: true, locked: false },
    confetti: { x: (w - 860) / 2, y: 20, width: 860, height: 500, align: 'center', visible: true, locked: false },
  }),
  full_screen: (w, h) => ({
    panel: { x: (w - 1200) / 2, y: (h - 760) / 2, width: 1200, height: 760, align: 'center', visible: true, locked: false },
    title: { x: (w - 1000) / 2, y: (h - 760) / 2 + 50, width: 1000, height: 60, align: 'center', visible: true, locked: false },
    donorName: { x: (w - 1000) / 2, y: (h - 760) / 2 + 130, width: 1000, height: 120, align: 'center', visible: true, locked: false },
    amount: { x: (w - 1000) / 2, y: (h - 760) / 2 + 270, width: 1000, height: 85, align: 'center', visible: true, locked: false },
    message: { x: (w - 1000) / 2, y: (h - 760) / 2 + 380, width: 1000, height: 200, align: 'center', visible: true, locked: false },
    graphics: { x: (w - 200) / 2, y: (h - 760) / 2 - 30, width: 200, height: 90, align: 'center', visible: true, locked: false },
    particles: { x: 40, y: 40, width: w - 80, height: h - 80, align: 'center', visible: true, locked: false },
    confetti: { x: 40, y: 40, width: w - 80, height: h - 80, align: 'center', visible: true, locked: false },
  }),
  custom: (w, h) => PRESET_BUILDERS['right_news'](w, h),
};

const DEFAULT_SOLID_BG = '#141038';
const DEFAULT_MESSAGE_BOX_BG = 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)';
const DEFAULT_MESSAGE_BOX_BORDER = '#F472B6';
const DEFAULT_MESSAGE_BOX_TEXT = '#FFFFFF';
const REF_IMAGE_STORAGE_KEY = 'obs_donation_party_ref_image';

interface ModernVisualTheme {
  id: string;
  nameAr: string;
  nameEn: string;
  panelBackground: string;
  panelBorderColor: string;
  messageBoxBg: string;
  messageBoxBorderColor: string;
  messageBoxTextColor: string;
  neonColorPalette: string[];
  borderAnimation: 'pulse' | 'flow' | 'static';
  glowIntensity: number;
}

const ULTRA_MODERN_THEMES: ModernVisualTheme[] = [
  {
    id: 'electric_fiesta',
    nameAr: 'نيون فييستا المبهج',
    nameEn: 'Electric Fiesta',
    panelBackground: '#141038',
    panelBorderColor: '#00F0FF',
    messageBoxBg: 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)',
    messageBoxBorderColor: '#F472B6',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#00F0FF', '#A855F7', '#EC4899', '#F59E0B'],
    borderAnimation: 'flow',
    glowIntensity: 92,
  },
  {
    id: 'sunset_joy',
    nameAr: 'غروب المانجو والذهب',
    nameEn: 'Sunset Joy',
    panelBackground: '#290d28',
    panelBorderColor: '#FBBF24',
    messageBoxBg: 'linear-gradient(135deg, #db2777, #ea580c, #f59e0b)',
    messageBoxBorderColor: '#FDE047',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#FBBF24', '#FB7185', '#F97316', '#FDE047'],
    borderAnimation: 'flow',
    glowIntensity: 90,
  },
  {
    id: 'aurora_mint',
    nameAr: 'أورورا الزمرد المشرق',
    nameEn: 'Aurora Mint',
    panelBackground: '#07242b',
    panelBorderColor: '#34D399',
    messageBoxBg: 'linear-gradient(135deg, #059669, #0891b2, #2563eb)',
    messageBoxBorderColor: '#6EE7B7',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#34D399', '#22D3EE', '#38BDF8', '#A7F3D0'],
    borderAnimation: 'pulse',
    glowIntensity: 88,
  },
  {
    id: 'berry_candy',
    nameAr: 'كاندي بوب المبهج',
    nameEn: 'Berry Pop Candy',
    panelBackground: '#240b36',
    panelBorderColor: '#FB7185',
    messageBoxBg: 'linear-gradient(135deg, #e11d48, #9333ea, #2563eb)',
    messageBoxBorderColor: '#FDA4AF',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#FB7185', '#C084FC', '#38BDF8', '#F472B6'],
    borderAnimation: 'flow',
    glowIntensity: 95,
  },
  {
    id: 'royal_gala',
    nameAr: 'الحفل الملكي الذهبي',
    nameEn: 'Royal Gala',
    panelBackground: '#1c0f33',
    panelBorderColor: '#F59E0B',
    messageBoxBg: 'linear-gradient(135deg, #6d28d9, #b45309, #eab308)',
    messageBoxBorderColor: '#FDE68A',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#F59E0B', '#A855F7', '#FDE047', '#FB923C'],
    borderAnimation: 'pulse',
    glowIntensity: 92,
  },
  {
    id: 'cyber_arcade',
    nameAr: 'سايبر أركيد 2026',
    nameEn: 'Cyber Arcade',
    panelBackground: '#0b1536',
    panelBorderColor: '#38BDF8',
    messageBoxBg: 'linear-gradient(135deg, #2563eb, #06b6d4, #7c3aed)',
    messageBoxBorderColor: '#67E8F9',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#38BDF8', '#818CF8', '#22D3EE', '#C084FC'],
    borderAnimation: 'flow',
    glowIntensity: 90,
  },
  {
    id: 'golden_carnival',
    nameAr: 'كرنفال الأبطال',
    nameEn: 'Golden Carnival',
    panelBackground: '#2b1019',
    panelBorderColor: '#FDE047',
    messageBoxBg: 'linear-gradient(135deg, #be123c, #ea580c, #eab308)',
    messageBoxBorderColor: '#FEF08A',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#FDE047', '#FB7185', '#F97316', '#FBBF24'],
    borderAnimation: 'pulse',
    glowIntensity: 95,
  },
  {
    id: 'diamond_prism',
    nameAr: 'بريق الألماس السماوي',
    nameEn: 'Diamond Prism',
    panelBackground: '#0a1930',
    panelBorderColor: '#67E8F9',
    messageBoxBg: 'linear-gradient(135deg, #0284c7, #4f46e5, #06b6d4)',
    messageBoxBorderColor: '#A5F3FC',
    messageBoxTextColor: '#FFFFFF',
    neonColorPalette: ['#67E8F9', '#60A5FA', '#A78BFA', '#E0F2FE'],
    borderAnimation: 'flow',
    glowIntensity: 88,
  },
];

const JOYFUL_MESSAGE_BOX_SWATCHES = [
  { label: 'نيون مبهج', bg: 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)', border: '#F472B6' },
  { label: 'شروق ذهبي', bg: 'linear-gradient(135deg, #db2777, #ea580c, #f59e0b)', border: '#FDE047' },
  { label: 'زمردي منعش', bg: 'linear-gradient(135deg, #059669, #0891b2, #2563eb)', border: '#6EE7B7' },
  { label: 'توت وبنفسج', bg: 'linear-gradient(135deg, #e11d48, #9333ea, #2563eb)', border: '#FDA4AF' },
  { label: 'أزرق سماوي', bg: 'linear-gradient(135deg, #0284c7, #2563eb, #7c3aed)', border: '#67E8F9' },
  { label: 'ذهبي ملكي', bg: 'linear-gradient(135deg, #b45309, #d97706, #7c3aed)', border: '#FDE68A' },
];

const ALL_LAYOUT_KEYS: Array<DonationEventType | 'large_vip' | 'default'> = [
  'default',
  'new_member',
  'super_chat',
  'super_sticker',
  'gift_membership',
  'membership_renewal',
  'member_milestone',
  'large_vip',
];

function cloneLayout(layout: VisualLayoutState): VisualLayoutState {
  return JSON.parse(JSON.stringify(layout)) as VisualLayoutState;
}

/** Keep saved canvas coordinates in sync with the resolution selected in the editor. */
function scaleLayoutToCanvas(
  layout: VisualLayoutState,
  targetWidth: number,
  targetHeight: number,
): VisualLayoutState {
  const sourceWidth = Math.max(1, layout.canvasWidth || targetWidth);
  const sourceHeight = Math.max(1, layout.canvasHeight || targetHeight);
  if (sourceWidth === targetWidth && sourceHeight === targetHeight) return layout;

  const scaleX = targetWidth / sourceWidth;
  const scaleY = targetHeight / sourceHeight;
  const layers = Object.fromEntries(
    Object.entries(layout.layers).map(([key, layer]) => [
      key,
      {
        ...layer,
        x: Math.round(layer.x * scaleX),
        y: Math.round(layer.y * scaleY),
        width: Math.max(1, Math.round(layer.width * scaleX)),
        height: Math.max(1, Math.round(layer.height * scaleY)),
      },
    ]),
  ) as VisualLayoutState['layers'];

  return {
    ...layout,
    canvasWidth: targetWidth,
    canvasHeight: targetHeight,
    layers,
  };
}

export function VisualLayoutEditor({
  settings,
  obsSync,
  onSaveLayout,
  onTriggerTestEvent,
  lang,
}: VisualLayoutEditorProps) {
  const isAr = lang === 'ar';
  const configs = settings.visualLayoutConfigs || {};
  const [selectedEventType, setSelectedEventType] = useState<
    DonationEventType | 'large_vip' | 'default'
  >('default');
  const [applyScope, setApplyScope] = useState<'current' | 'all'>('current');
  const [resolution, setResolution] = useState<'1920x1080' | '1280x720' | '1080x1920'>('1920x1080');
  const [activeLayerKey, setActiveLayerKey] = useState<LayerKey>('panel');
  const [renderMode, setRenderMode] = useState<'wireframe' | 'live'>('live');
  const [enforceBounds, setEnforceBounds] = useState(false);
  const [lockAspect, setLockAspect] = useState(false);
  const [snapGrid, setSnapGrid] = useState(false);
  const [gridSize, setGridSize] = useState<10 | 20 | 50>(20);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);
  const [liveApplyPhase, setLiveApplyPhase] = useState<'idle' | 'local' | 'saving' | 'saved'>('idle');
  const [newPresetName, setNewPresetName] = useState('');
  const [showSavePresetModal, setShowSavePresetModal] = useState(false);

  // Reference Image State (Strictly local to editor preview)
  const [referenceImageUrl, setReferenceImageUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem(REF_IMAGE_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  // Target canvas dimensions
  const [canvasW, canvasH] =
    resolution === '1280x720'
      ? [1280, 720]
      : resolution === '1080x1920'
        ? [1080, 1920]
        : [1920, 1080];

  // Resolve current layout state
  const initialCurrentState = configs[selectedEventType] || {
    presetName: selectedEventType === 'large_vip' ? 'full_screen' : 'right_news',
    canvasWidth: canvasW,
    canvasHeight: canvasH,
    panelBackground: DEFAULT_SOLID_BG,
    panelBorderColor: '#00F0FF',
    neonColorPalette: ['#00F0FF', '#38BDF8', '#A855F7', '#F59E0B'],
    neonAnimationSpeed: 3,
    glowIntensity: 85,
    colorIntensity: 100,
    borderAnimation: 'pulse' as const,
    particleDensity: 'medium' as const,
    snapToGrid: false,
    gridSize: 20,
    lockAspectRatio: false,
    layers: PRESET_BUILDERS[selectedEventType === 'large_vip' ? 'full_screen' : 'right_news'](
      canvasW,
      canvasH,
    ),
  };

  const [layoutState, setLayoutState] = useState<VisualLayoutState>(initialCurrentState);
  const layoutStateRef = useRef<VisualLayoutState>(initialCurrentState);
  const configsRef = useRef(configs);
  const onSaveLayoutRef = useRef(onSaveLayout);
  const suppressAutoSaveRef = useRef(true);
  const autoSaveTimerRef = useRef<number | null>(null);
  configsRef.current = configs;
  onSaveLayoutRef.current = onSaveLayout;
  useEffect(() => { layoutStateRef.current = layoutState; }, [layoutState]);

  // When applyScope is 'all' or editing the default template, push the layout
  // to every event type (including large VIP). Otherwise update only the selected event.
  const buildConfigsForSave = useCallback(
    (layout: VisualLayoutState, forceAll = false) => {
      const stamped: VisualLayoutState = { ...cloneLayout(layout), updatedAt: Date.now() };
      const next = { ...configsRef.current };
      if (forceAll || applyScope === 'all' || selectedEventType === 'default') {
        for (const key of ALL_LAYOUT_KEYS) next[key] = cloneLayout(stamped);
      } else {
        next[selectedEventType] = cloneLayout(stamped);
      }
      return next as Record<DonationEventType | 'large_vip' | 'default', VisualLayoutState>;
    },
    [selectedEventType, applyScope],
  );

  const buildGlobalPatch = useCallback(
    (layout: VisualLayoutState) => {
      if (selectedEventType !== 'default' && selectedEventType !== 'super_chat') {
        return undefined;
      }
      const patch: Partial<
        Pick<
          PublicAppSettings,
          'messageBoxBg' | 'messageBoxBorderColor' | 'messageBoxTextColor' | 'supportMessageSize'
        >
      > = {};
      if (layout.messageBoxBg) patch.messageBoxBg = layout.messageBoxBg;
      if (layout.messageBoxBorderColor) patch.messageBoxBorderColor = layout.messageBoxBorderColor;
      if (layout.messageBoxTextColor) patch.messageBoxTextColor = layout.messageBoxTextColor;
      if (typeof layout.messageBoxTextSize === 'number') {
        patch.supportMessageSize = layout.messageBoxTextSize;
      }
      return Object.keys(patch).length > 0 ? patch : undefined;
    },
    [selectedEventType],
  );

  // Undo / Redo history stack
  const [history, setHistory] = useState<VisualLayoutState[]>([initialCurrentState]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Keep layoutState in sync when switching event type
  useEffect(() => {
    suppressAutoSaveRef.current = true;
    const nextConfig = configsRef.current[selectedEventType];
    if (nextConfig) {
      const normalized = scaleLayoutToCanvas(nextConfig, canvasW, canvasH);
      setLayoutState(normalized);
      setHistory([normalized]);
      setHistoryIndex(0);
    } else {
      const fresh: VisualLayoutState = {
        presetName: selectedEventType === 'large_vip' ? 'full_screen' : 'right_news',
        canvasWidth: canvasW,
        canvasHeight: canvasH,
        panelBackground: DEFAULT_SOLID_BG,
        panelBorderColor: '#00F0FF',
        neonColorPalette: ['#00F0FF', '#38BDF8', '#A855F7', '#F59E0B'],
        neonAnimationSpeed: 3,
        glowIntensity: 85,
        colorIntensity: 100,
        borderAnimation: 'pulse',
        particleDensity: 'medium',
        snapToGrid: false,
        gridSize: 20,
        lockAspectRatio: false,
        layers: PRESET_BUILDERS[selectedEventType === 'large_vip' ? 'full_screen' : 'right_news'](
          canvasW,
          canvasH,
        ),
      };
      setLayoutState(fresh);
      setHistory([fresh]);
      setHistoryIndex(0);
    }
  }, [selectedEventType, canvasW, canvasH]);

  const pushHistory = useCallback(
    (newState: VisualLayoutState) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        if (sliced.length >= 30) sliced.shift();
        return [...sliced, newState];
      });
      setHistoryIndex((prev) => Math.min(prev + 1, 29));
    },
    [historyIndex],
  );

  const handleUndo = () => {
    if (historyIndex > 0) {
      const nextIndex = historyIndex - 1;
      setHistoryIndex(nextIndex);
      setLayoutState(history[nextIndex]!);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setLayoutState(history[nextIndex]!);
    }
  };

  // Reference Image Handlers
  const handleReferenceImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      alert(isAr ? 'يرجى رفع صورة بصيغة PNG أو JPG أو WebP فقط' : 'Please upload a PNG, JPG, or WebP image');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setReferenceImageUrl(dataUrl);
      try {
        localStorage.setItem(REF_IMAGE_STORAGE_KEY, dataUrl);
      } catch {
        // LocalStorage quota fallback
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveReferenceImage = () => {
    setReferenceImageUrl(null);
    try {
      localStorage.removeItem(REF_IMAGE_STORAGE_KEY);
    } catch {
      // Ignored
    }
  };

  // Layer Update Handler
  const updateLayer = (
    key: LayerKey,
    patch: Partial<LayerLayout>,
    recordHistory = true,
  ) => {
    setLayoutState((prev) => {
      const updated: VisualLayoutState = {
        ...prev,
        presetName: 'custom',
        layers: {
          ...prev.layers,
          [key]: {
            ...prev.layers[key],
            ...patch,
          },
        },
      };
      layoutStateRef.current = updated;
      if (recordHistory) {
        pushHistory(updated);
      }
      return updated;
    });
  };

  // Preset Selection
  const handlePresetSelect = (presetName: LayoutPresetName) => {
    const newLayers = PRESET_BUILDERS[presetName](canvasW, canvasH);
    const updated: VisualLayoutState = {
      ...layoutState,
      presetName,
      canvasWidth: canvasW,
      canvasHeight: canvasH,
      layers: newLayers,
    };
    setLayoutState(updated);
    pushHistory(updated);
  };

  // Custom Preset Actions
  const handleSaveCustomPreset = () => {
    if (!newPresetName.trim()) return;
    const customPresets = settings.customSavedPresets ? [...settings.customSavedPresets] : [];
    const newPreset: CustomLayoutPreset = {
      id: `custom_${Date.now()}`,
      name: newPresetName.trim(),
      layout: JSON.parse(JSON.stringify(layoutState)),
      createdAt: new Date().toISOString(),
    };
    customPresets.push(newPreset);
    void onSaveLayout(
      buildConfigsForSave(layoutState),
      customPresets,
    );
    setNewPresetName('');
    setShowSavePresetModal(false);
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 2400);
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    if (!settings.customSavedPresets) return;
    const filtered = settings.customSavedPresets.filter((p) => p.id !== presetId);
    void onSaveLayout(configs, filtered);
  };

  const handleLoadCustomPreset = (custom: CustomLayoutPreset) => {
    const updated: VisualLayoutState = {
      ...custom.layout,
      canvasWidth: canvasW,
      canvasHeight: canvasH,
    };
    setLayoutState(updated);
    pushHistory(updated);
  };

  // Snap coordinate helper
  const snap = (val: number) => {
    if (!snapGrid) return val;
    return Math.round(val / gridSize) * gridSize;
  };

  // Alignment shortcuts
  const alignCurrentLayer = (type: 'centerX' | 'centerY' | 'centerBoth' | 'left' | 'right' | 'top' | 'bottom') => {
    const cur = layoutState.layers[activeLayerKey];
    let nx = cur.x;
    let ny = cur.y;

    if (type === 'centerX' || type === 'centerBoth') nx = snap((canvasW - cur.width) / 2);
    if (type === 'centerY' || type === 'centerBoth') ny = snap((canvasH - cur.height) / 2);
    if (type === 'left') nx = 0;
    if (type === 'right') nx = snap(canvasW - cur.width);
    if (type === 'top') ny = 0;
    if (type === 'bottom') ny = snap(canvasH - cur.height);

    updateLayer(activeLayerKey, { x: nx, y: ny });
  };

  // Keyboard navigation on active layer
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (['input', 'textarea', 'select'].includes((e.target as HTMLElement).tagName.toLowerCase())) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'z' || e.key === 'Z') {
          if (e.shiftKey) handleRedo();
          else handleUndo();
          e.preventDefault();
          return;
        }
        if (e.key === 'y' || e.key === 'Y') {
          handleRedo();
          e.preventDefault();
          return;
        }
      }

      const step = e.shiftKey ? 10 : 1;
      const cur = layoutState.layers[activeLayerKey];
      if (!cur || cur.locked) return;

      if (e.key === 'ArrowLeft') {
        updateLayer(activeLayerKey, { x: snap(cur.x - step) });
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        updateLayer(activeLayerKey, { x: snap(cur.x + step) });
        e.preventDefault();
      } else if (e.key === 'ArrowUp') {
        updateLayer(activeLayerKey, { y: snap(cur.y - step) });
        e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        updateLayer(activeLayerKey, { y: snap(cur.y + step) });
        e.preventDefault();
      }
    },
    [activeLayerKey, layoutState, snapGrid, gridSize],
  );

  // Mouse Drag & Resize Interactions
  const [dragState, setDragState] = useState<{
    mode: 'move' | ResizeHandle;
    layerKey: LayerKey;
    startX: number;
    startY: number;
    initialLayer: LayerLayout;
  } | null>(null);

  // Auto-save any visual setting/color/size/position change directly to server & OBS (debounced)
  useEffect(() => {
    if (suppressAutoSaveRef.current) {
      suppressAutoSaveRef.current = false;
      return;
    }
    if (dragState) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      const latest = layoutStateRef.current;
      const configsToPersist = buildConfigsForSave(latest);
      // Keep the editor's working config in sync before the async save starts;
      // a rapid subsequent edit must build on this exact latest layout.
      configsRef.current = configsToPersist;
      void Promise.resolve(
        onSaveLayoutRef.current(
          configsToPersist,
          undefined,
          buildGlobalPatch(latest),
        ),
      )
        .then(() => {
          setIsSavedFeedback(true);
          window.setTimeout(() => setIsSavedFeedback(false), 1600);
        })
        .catch(() => {
          // Leave feedback off on transient save failure
        });
    }, 350);
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [layoutState, dragState, buildConfigsForSave, buildGlobalPatch]);

  const startDragOrResize = (
    e: React.PointerEvent,
    layerKey: LayerKey,
    mode: 'move' | ResizeHandle,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    const layer = layoutState.layers[layerKey];
    if (layer.locked) return;

    setActiveLayerKey(layerKey);
    setDragState({
      mode,
      layerKey,
      startX: e.clientX,
      startY: e.clientY,
      initialLayer: { ...layer },
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragState || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const scaleX = canvasW / rect.width;
      const scaleY = canvasH / rect.height;

      const deltaX = (e.clientX - dragState.startX) * scaleX;
      const deltaY = (e.clientY - dragState.startY) * scaleY;

      const init = dragState.initialLayer;
      const minW = 140;
      const minH = 60;

      let nx = init.x;
      let ny = init.y;
      let nw = init.width;
      let nh = init.height;

      if (dragState.mode === 'move') {
        nx = snap(init.x + deltaX);
        ny = snap(init.y + deltaY);
        if (enforceBounds) {
          nx = Math.max(0, Math.min(canvasW - nw, nx));
          ny = Math.max(0, Math.min(canvasH - nh, ny));
        }
      } else {
        // Handle resizing
        const handle = dragState.mode;
        const initialAspect = init.width / init.height;

        if (handle.includes('e')) {
          nw = Math.max(minW, snap(init.width + deltaX));
          if (lockAspect) nh = Math.max(minH, nw / initialAspect);
        }
        if (handle.includes('s')) {
          nh = Math.max(minH, snap(init.height + deltaY));
          if (lockAspect) nw = Math.max(minW, nh * initialAspect);
        }
        if (handle.includes('w')) {
          const maxLeftShift = init.width - minW;
          const proposedDeltaX = Math.min(deltaX, maxLeftShift);
          nx = snap(init.x + proposedDeltaX);
          nw = snap(init.width - (nx - init.x));
          if (lockAspect) nh = Math.max(minH, nw / initialAspect);
        }
        if (handle.includes('n')) {
          const maxTopShift = init.height - minH;
          const proposedDeltaY = Math.min(deltaY, maxTopShift);
          ny = snap(init.y + proposedDeltaY);
          nh = snap(init.height - (ny - init.y));
          if (lockAspect) nw = Math.max(minW, nh * initialAspect);
        }

        if (enforceBounds) {
          nx = Math.max(0, nx);
          ny = Math.max(0, ny);
          if (nx + nw > canvasW) nw = canvasW - nx;
          if (ny + nh > canvasH) nh = canvasH - ny;
        }
      }

      updateLayer(dragState.layerKey, { x: nx, y: ny, width: nw, height: nh }, false);
    };

    const handleMouseUp = () => {
      if (dragState) {
        const finalLayout = layoutStateRef.current;
        pushHistory(finalLayout);
        suppressAutoSaveRef.current = true;
        setDragState(null);
        const configsToPersist = buildConfigsForSave(finalLayout);
        configsRef.current = configsToPersist;
        // Persist the final drag/resize immediately so the production OBS overlay receives it.
        void Promise.resolve(
          onSaveLayoutRef.current(
            configsToPersist,
            settings.customSavedPresets,
            buildGlobalPatch(finalLayout),
          ),
        )
          .then(() => {
            setIsSavedFeedback(true);
            window.setTimeout(() => setIsSavedFeedback(false), 1800);
          })
          .catch(() => {
            setIsSavedFeedback(false);
            alert(isAr ? 'تعذر حفظ موضع التنبيه. تحقق من اتصال الخادم المحلي.' : 'Could not save overlay position. Check the local server.');
          });
      }
    };

    window.addEventListener('pointermove', handleMouseMove);
    window.addEventListener('pointerup', handleMouseUp);
    return () => {
      window.removeEventListener('pointermove', handleMouseMove);
      window.removeEventListener('pointerup', handleMouseUp);
    };
  }, [dragState, canvasW, canvasH, snapGrid, gridSize, enforceBounds, lockAspect, layoutState, buildConfigsForSave, buildGlobalPatch, settings.customSavedPresets, isAr]);

  // Save Layout to Server Settings
  const handleSaveAll = async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const current = layoutStateRef.current;
    setLiveApplyPhase('saving');
    try {
      await onSaveLayout(buildConfigsForSave(current), undefined, buildGlobalPatch(current));
      setLiveApplyPhase('saved');
      setIsSavedFeedback(true);
      setTimeout(() => setIsSavedFeedback(false), 2400);
    } catch {
      setLiveApplyPhase('local');
    }
  };

  const handleApplyToAllEvents = async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const current = layoutStateRef.current;
    setLiveApplyPhase('saving');
    try {
      await onSaveLayout(buildConfigsForSave(current, true), undefined, buildGlobalPatch(current));
      setLiveApplyPhase('saved');
      setIsSavedFeedback(true);
      setTimeout(() => setIsSavedFeedback(false), 2400);
    } catch {
      setLiveApplyPhase('local');
    }
  };

  const applyModernTheme = async (theme: ModernVisualTheme) => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const updated: VisualLayoutState = {
      ...layoutStateRef.current,
      panelBackground: theme.panelBackground,
      panelBorderColor: theme.panelBorderColor,
      messageBoxBg: theme.messageBoxBg,
      messageBoxBorderColor: theme.messageBoxBorderColor,
      messageBoxTextColor: theme.messageBoxTextColor,
      neonColorPalette: theme.neonColorPalette,
      borderAnimation: theme.borderAnimation,
      glowIntensity: theme.glowIntensity,
    };
    suppressAutoSaveRef.current = true;
    setLayoutState(updated);
    pushHistory(updated);
    setLiveApplyPhase('saving');
    try {
      await onSaveLayout(buildConfigsForSave(updated), undefined, buildGlobalPatch(updated));
      setLiveApplyPhase('saved');
      setIsSavedFeedback(true);
      setTimeout(() => setIsSavedFeedback(false), 2000);
    } catch {
      setLiveApplyPhase('local');
    }
  };

  const activeLayer = layoutState.layers[activeLayerKey];
  const activeSolidBg = layoutState.panelBackground || DEFAULT_SOLID_BG;
  const activeBorderColor = layoutState.panelBorderColor || '#00F0FF';
  const activeMessageBoxBg = layoutState.messageBoxBg || settings.messageBoxBg || DEFAULT_MESSAGE_BOX_BG;
  const activeMessageBoxBorder = layoutState.messageBoxBorderColor || settings.messageBoxBorderColor || DEFAULT_MESSAGE_BOX_BORDER;
  const activeMessageBoxText = layoutState.messageBoxTextColor || settings.messageBoxTextColor || DEFAULT_MESSAGE_BOX_TEXT;
  const activeMessageBoxTextSize = Math.max(
    14,
    Math.min(64, Number(layoutState.messageBoxTextSize ?? settings.supportMessageSize ?? 22)),
  );
  const activeGlowIntensity = layoutState.glowIntensity ?? 85;

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="space-y-6 outline-none focus:ring-1 focus:ring-amber-500/20"
    >
      {/* Top Header & Studio Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-black text-white">
              {isAr
                ? 'استوديو توزيع المواضع والتحكم البصري (OBS Visual Layout Studio)'
                : 'OBS Visual Positioning & Layout Studio'}
            </h2>
            <span className="rounded-full bg-cyan-500/15 border border-cyan-400/30 px-3 py-0.5 text-[11px] font-extrabold text-cyan-300">
              100% Solid Opaque
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            {isAr
              ? 'ارفع لقطة من شاشتك واستخدم الفأرة لسحب وتكبير وتصغير نافذة الاحتفال بدقة متناهية لمطابقة مسرح البث في OBS. اختيار «القالب الافتراضي لكل الأحداث» يطبّق المقاس والموضع على جميع أنواع التنبيهات، بما فيها أحداث VIP الكبيرة.'
              : 'Upload a stream screenshot, then drag and resize the alert. Saving “Default for All Events” applies that layout to every alert type, including large VIP events.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Target Event Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-400">{isAr ? 'الحدث:' : 'Event:'}</span>
            <select
              value={selectedEventType}
              onChange={(e) => setSelectedEventType(e.target.value as any)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
            >
              <option value="default">{isAr ? 'القالب الافتراضي لكل الأحداث' : 'Default for All Events'}</option>
              <option value="new_member">{EVENT_LABELS[lang].new_member}</option>
              <option value="super_chat">{EVENT_LABELS[lang].super_chat}</option>
              <option value="super_sticker">{EVENT_LABELS[lang].super_sticker}</option>
              <option value="gift_membership">{EVENT_LABELS[lang].gift_membership}</option>
              <option value="membership_renewal">{EVENT_LABELS[lang].membership_renewal}</option>
              <option value="member_milestone">{EVENT_LABELS[lang].member_milestone}</option>
              <option value="large_vip">{isAr ? 'احتفال VIP ضخم (Large VIP Event)' : 'Large VIP Event Takeover'}</option>
            </select>
          </div>

          {/* Canvas Resolution */}
          <select
            value={resolution}
            onChange={(e) => setResolution(e.target.value as any)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-bold text-white focus:border-cyan-400 focus:outline-none"
          >
            <option value="1920x1080">1920 × 1080 (FHD 16:9)</option>
            <option value="1280x720">1280 × 720 (HD 16:9)</option>
            <option value="1080x1920">1080 × 1920 (Vertical 9:16)</option>
          </select>

          {/* Apply Scope Selector */}
          {selectedEventType !== 'default' && (
            <div className="flex items-center rounded-xl border border-slate-700 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setApplyScope('current')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  applyScope === 'current'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? 'الحدث الحالي فقط' : 'Current Event'}
              </button>
              <button
                type="button"
                onClick={() => setApplyScope('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  applyScope === 'all'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? 'جميع الأحداث' : 'All Events'}
              </button>
            </div>
          )}

          {/* Apply to All Events Action */}
          <button
            type="button"
            onClick={() => void handleApplyToAllEvents()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 text-xs font-extrabold text-cyan-200 hover:bg-cyan-500/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{isAr ? 'تطبيق على الكل' : 'Apply to All'}</span>
          </button>

          {/* Save Button */}
          <button
            type="button"
            onClick={handleSaveAll}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black shadow-lg transition-all ${
              isSavedFeedback
                ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/30'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-amber-500/25'
            }`}
          >
            {isSavedFeedback ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            <span>
              {isSavedFeedback
                ? isAr
                  ? 'تم الحفظ والمزامنة!'
                  : 'Saved & Synced!'
                : isAr
                  ? 'حفظ وتطبيق فوري'
                  : 'Save & Live Apply'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Apply 3-Stage Revision Sync Status */}
      {(() => {
        const savedRev = obsSync?.savedRevision ?? settings.settingsRevision ?? 1;
        const obsRev = obsSync?.obsAppliedRevision ?? 0;
        const obsCount = obsSync?.obsConnectedCount ?? 0;
        const isSynced = obsCount > 0 && Boolean(obsSync?.synced);
        const phaseLabel =
          liveApplyPhase === 'saving'
            ? isAr
              ? 'جارٍ الحفظ على الخادم...'
              : 'Saving to server...'
            : liveApplyPhase === 'local'
              ? isAr
                ? 'تعديل محلي (انتظار التأكيد)'
                : 'Local edit (pending save)'
              : isAr
                ? 'محفوظ ومؤكد على الخادم'
                : 'Confirmed on server';

        return (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-2.5">
              <div className="text-[10px] font-semibold text-slate-400">
                {isAr ? '1. التعديل المحلي والمعاينة' : '1. Local Preview'}
              </div>
              <div className="mt-1 text-xs font-extrabold text-cyan-300">
                {dragState
                  ? isAr
                    ? 'سحب مباشر بدون إرسال طلبات متكررة'
                    : 'Dragging locally (0 spam requests)'
                  : phaseLabel}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-2.5">
              <div className="text-[10px] font-semibold text-slate-400">
                {isAr ? '2. آخر إصدار محفوظ بالخادم' : '2. Server Saved Revision'}
              </div>
              <div className="font-mono-num mt-1 text-xs font-extrabold text-white">
                Revision {savedRev}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-2.5">
              <div className="text-[10px] font-semibold text-slate-400">
                {isAr ? '3. تأكيد التطبيق الفعلي داخل OBS' : '3. OBS Live Apply Confirmation'}
              </div>
              <div
                className={`font-mono-num mt-1 text-xs font-extrabold ${
                  isSynced
                    ? 'text-emerald-300'
                    : obsCount > 0
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }`}
              >
                {obsCount === 0
                  ? isAr
                    ? 'بانتظار اتصال OBS Overlay'
                    : 'Waiting for OBS Overlay'
                  : isSynced
                    ? isAr
                      ? `متزامن ✓ · Revision ${obsRev}`
                      : `Synced ✓ · Revision ${obsRev}`
                    : isAr
                      ? `جارٍ المزامنة (OBS Rev ${obsRev} → ${savedRev})`
                      : `Resyncing (OBS Rev ${obsRev} → ${savedRev})`}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reference Image & Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        {/* Left Side: Reference Image Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleReferenceImageUpload}
            accept="image/png,image/jpeg,image/jpg,image/webp"
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-extrabold text-cyan-200 hover:bg-cyan-500/20 shadow-md"
          >
            <Camera className="h-4 w-4 text-cyan-400" />
            <span>
              {referenceImageUrl
                ? isAr
                  ? 'استبدال صورة المسرح المرجعية'
                  : 'Replace Reference Image'
                : isAr
                  ? 'رفع صورة مسرح البث المرجعية (Upload Reference)'
                  : 'Upload Reference Image'}
            </span>
          </button>

          {referenceImageUrl && (
            <button
              type="button"
              onClick={handleRemoveReferenceImage}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{isAr ? 'حذف الصورة' : 'Remove Image'}</span>
            </button>
          )}

          <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-medium text-slate-400 bg-slate-950/60 px-3 py-1.5 rounded-xl border border-slate-800">
            <span>🔒</span>
            <span>
              {isAr
                ? 'الصورة المرجعية للمعاينة فقط ولن تظهر في OBS'
                : 'Reference is preview-only & never appears in OBS'}
            </span>
          </div>
        </div>

        {/* Right Side: Zoom, Snapping, Undo, Redo */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Snap to grid */}
          <button
            type="button"
            onClick={() => setSnapGrid(!snapGrid)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
              snapGrid
                ? 'border-amber-500/80 bg-amber-500/20 text-amber-200'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span>Snap {snapGrid ? `(${gridSize}px)` : 'Off'}</span>
          </button>

          {snapGrid && (
            <select
              value={gridSize}
              onChange={(e) => setGridSize(Number(e.target.value) as any)}
              className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-amber-300"
            >
              <option value={10}>10px</option>
              <option value={20}>20px</option>
              <option value={50}>50px</option>
            </select>
          )}

          {/* Lock aspect ratio */}
          <button
            type="button"
            onClick={() => setLockAspect(!lockAspect)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
              lockAspect
                ? 'border-cyan-500/80 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
            }`}
            title="Lock Aspect Ratio during Corner Resizing"
          >
            {lockAspect ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            <span>Aspect Ratio</span>
          </button>

          {/* Enforce boundaries */}
          <button
            type="button"
            onClick={() => setEnforceBounds(!enforceBounds)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
              enforceBounds
                ? 'border-purple-500/80 bg-purple-500/20 text-purple-200'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            <span>Bounds {enforceBounds ? 'ON' : 'Free'}</span>
          </button>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white disabled:opacity-40"
              title="Undo (Ctrl+Z)"
            >
              <Undo className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white disabled:opacity-40"
              title="Redo (Ctrl+Y)"
            >
              <Redo className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => setRenderMode('live')}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                renderMode === 'live'
                  ? 'bg-amber-500 text-slate-950 font-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'عرض حي' : 'Live Mode'}
            </button>
            <button
              type="button"
              onClick={() => setRenderMode('wireframe')}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                renderMode === 'wireframe'
                  ? 'bg-cyan-500 text-slate-950 font-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'هيكل الطبقات' : 'Wireframe'}
            </button>
          </div>
        </div>
      </div>

      {/* Preset Toolbar & Quick Placement */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <span className="text-xs font-extrabold text-slate-300 mr-2 flex items-center gap-1">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          {isAr ? 'تخطيطات جاهزة:' : 'Presets:'}
        </span>

        {(
          [
            ['right_news', isAr ? 'لوحة الأخبار (يمين)' : 'Right News Panel'],
            ['left_side', isAr ? 'الجانب الأيسر' : 'Left Side'],
            ['bottom_center', isAr ? 'شريط أسفل المنتصف' : 'Bottom Center'],
            ['top_center', isAr ? 'شريط أعلى المنتصف' : 'Top Center'],
            ['full_screen', isAr ? 'احتفال ملء الشاشة' : 'Full Screen Celebration'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => handlePresetSelect(key)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
              layoutState.presetName === key
                ? 'border-amber-400 bg-amber-500/25 text-amber-200 shadow-md ring-1 ring-amber-400/50'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}

        {/* Custom Presets */}
        {settings.customSavedPresets &&
          settings.customSavedPresets.map((custom) => (
            <div
              key={custom.id}
              className="flex items-center rounded-xl border border-cyan-500/40 bg-cyan-950/40 pl-3 pr-1 py-0.5 text-xs font-bold text-cyan-200"
            >
              <button
                type="button"
                onClick={() => handleLoadCustomPreset(custom)}
                className="hover:text-white mr-2"
              >
                {custom.name}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCustomPreset(custom.id)}
                className="rounded-lg p-1 text-cyan-400 hover:bg-rose-500/20 hover:text-rose-300"
                title="Delete preset"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}

        <button
          type="button"
          onClick={() => setShowSavePresetModal(true)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white hover:border-slate-600"
        >
          <Plus className="h-3.5 w-3.5 text-amber-400" />
          <span>{isAr ? 'حفظ كقالب جديد' : 'Save As Preset'}</span>
        </button>

        {/* Alignment Shortcuts */}
        <div className="ml-auto flex items-center gap-1 border-l border-slate-800 pl-3">
          <button
            type="button"
            onClick={() => alignCurrentLayer('centerX')}
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            title="Center Horizontally"
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => alignCurrentLayer('centerY')}
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            title="Center Vertically"
          >
            <AlignJustify className="h-3.5 w-3.5 rotate-90" />
          </button>
          <button
            type="button"
            onClick={() => alignCurrentLayer('left')}
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            title="Align Left"
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => alignCurrentLayer('right')}
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            title="Align Right"
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Studio Workspace: Sidebar Controls + Interactive Canvas */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Layer Inspector & Neon Styling (4 Cols) */}
        <div className="space-y-5 lg:col-span-4">
          {/* Layer Hierarchy List */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <Layers className="h-4 w-4 text-amber-400" />
                <span>{isAr ? 'طبقات التخطيط المستقلة' : 'Independent Layers'}</span>
              </div>
              <span className="font-mono text-xs text-amber-400">
                {canvasW} × {canvasH}
              </span>
            </div>

            <div className="space-y-1.5">
              {(
                [
                  ['panel', isAr ? 'لوحة الاحتفال المصمتة الرئيسية' : 'Main Solid Panel', Crown],
                  ['title', isAr ? 'عنوان الحدث الترحيبي' : 'Event Title', Sparkles],
                  ['donorName', isAr ? 'اسم الداعم المشع' : 'Donor Name', Zap],
                  ['amount', isAr ? 'شارة المبلغ المتوهجة' : 'Amount Badge', Flame],
                  ['message', isAr ? 'رسالة الدعم والترحيب' : 'Support Message', AlignLeft],
                  ['graphics', isAr ? 'الأيقونة والشعار' : 'Logo / Emblem', Gift],
                  ['particles', isAr ? 'الجسيمات الضوئية' : 'Light Particles', Sparkles],
                  ['confetti', isAr ? 'تأثير الكونفيتي' : 'Confetti Blast', Sparkles],
                ] as const
              ).map(([key, label, IconComponent]) => {
                const layer = layoutState.layers[key];
                const isActive = activeLayerKey === key;
                return (
                  <div
                    key={key}
                    onClick={() => setActiveLayerKey(key)}
                    className={`flex items-center justify-between rounded-xl border p-2.5 cursor-pointer transition-all ${
                      isActive
                        ? 'border-amber-400/90 bg-amber-500/20 shadow-md ring-1 ring-amber-400/30'
                        : 'border-slate-800 bg-slate-950/80 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(key, { visible: !layer.visible });
                        }}
                        className="text-slate-400 hover:text-white"
                        title={layer.visible ? 'Hide' : 'Show'}
                      >
                        {layer.visible ? (
                          <Eye className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-rose-400" />
                        )}
                      </button>
                      <IconComponent className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span className="text-xs font-bold text-white truncate">{label}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] text-slate-400">
                        {Math.round(layer.width)}×{Math.round(layer.height)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(key, { locked: !layer.locked });
                        }}
                        className="text-slate-400 hover:text-white"
                        title={layer.locked ? 'Unlock' : 'Lock'}
                      >
                        {layer.locked ? (
                          <Lock className="h-3.5 w-3.5 text-amber-400" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Layer Numeric Coordinates & Alignment */}
          {activeLayer && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                  {isAr ? `إحداثيات الطبقة: ${activeLayerKey}` : `Coordinates: ${activeLayerKey}`}
                </div>
                <span className="text-[10px] text-slate-400 font-mono">
                  {activeLayer.locked ? 'LOCKED' : 'EDITABLE'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400">X Position (px)</label>
                  <input
                    type="number"
                    value={Math.round(activeLayer.x)}
                    onChange={(e) => updateLayer(activeLayerKey, { x: Number(e.target.value) || 0 })}
                    className="font-mono-num mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400">Y Position (px)</label>
                  <input
                    type="number"
                    value={Math.round(activeLayer.y)}
                    onChange={(e) => updateLayer(activeLayerKey, { y: Number(e.target.value) || 0 })}
                    className="font-mono-num mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400">Width (px)</label>
                  <input
                    type="number"
                    value={Math.round(activeLayer.width)}
                    onChange={(e) =>
                      updateLayer(activeLayerKey, {
                        width: Math.max(80, Number(e.target.value) || 120),
                      })
                    }
                    className="font-mono-num mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400">Height (px)</label>
                  <input
                    type="number"
                    value={Math.round(activeLayer.height)}
                    onChange={(e) =>
                      updateLayer(activeLayerKey, {
                        height: Math.max(40, Number(e.target.value) || 60),
                      })
                    }
                    className="font-mono-num mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              {/* Nudge Arrow Buttons */}
              <div>
                <label className="text-[11px] font-bold text-slate-400 mb-1.5 block">
                  {isAr ? 'التحريك الدقيق (أو استخدم أسهم الكيبورد)' : 'Precision Nudge (Or Use Arrow Keys)'}
                </label>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateLayer(activeLayerKey, { x: activeLayer.x - 5 })}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white"
                    title="Nudge Left 5px"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLayer(activeLayerKey, { y: activeLayer.y - 5 })}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white"
                    title="Nudge Up 5px"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLayer(activeLayerKey, { y: activeLayer.y + 5 })}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white"
                    title="Nudge Down 5px"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLayer(activeLayerKey, { x: activeLayer.x + 5 })}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-2 text-slate-300 hover:text-white"
                    title="Nudge Right 5px"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Ultra-Modern Themes Studio */}
          <div className="rounded-2xl border border-amber-500/30 bg-slate-900/70 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-xs font-black text-amber-300">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>
                  {isAr
                    ? 'ثيمات عصرية جداً (تطبيق وحفظ فوري في OBS)'
                    : 'Ultra-Modern Themes (Instant OBS Sync)'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {ULTRA_MODERN_THEMES.map((theme) => {
                const isCurrent =
                  activeSolidBg.toLowerCase() === theme.panelBackground.toLowerCase() &&
                  activeMessageBoxBg === theme.messageBoxBg;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => void applyModernTheme(theme)}
                    className={`group rounded-xl border p-2.5 text-start transition-all ${
                      isCurrent
                        ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                        : 'border-slate-800 bg-slate-950/90 hover:border-slate-600'
                    }`}
                  >
                    <div
                      className="mb-2 flex h-11 flex-col justify-between rounded-lg border p-1.5"
                      style={{
                        backgroundColor: theme.panelBackground,
                        borderColor: theme.panelBorderColor,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="h-1.5 w-8 rounded-full"
                          style={{ backgroundColor: theme.panelBorderColor }}
                        />
                        <span className="h-2 w-2 rounded-full bg-amber-300" />
                      </div>
                      <div
                        className="h-3.5 w-full rounded"
                        style={{
                          background: theme.messageBoxBg,
                          border: `1px solid ${theme.messageBoxBorderColor}`,
                        }}
                      />
                    </div>
                    <div className="truncate text-[11px] font-extrabold text-white">
                      {isAr ? theme.nameAr : theme.nameEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 100% Solid Opaque Panel Background, Joyful Message Box & Neon Border Customization */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
                <Palette className="h-4 w-4 text-cyan-400" />
                <span>{isAr ? 'ألوان اللوحة ومربع الكلام' : 'Panel & Message Box Colors'}</span>
              </div>
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                100% Solid
              </span>
            </div>

            {/* Joyful Message Subbox Background */}
            <div className="rounded-xl border border-pink-500/30 bg-slate-950/70 p-3 space-y-2.5">
              <label className="text-[11px] font-extrabold text-pink-300 block">
                {isAr
                  ? 'لون خلفية المربع تحت كلام السوبر شات والتبرع (ألوان مبهجة):'
                  : 'Super Chat / Donation Message Box Background:'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {JOYFUL_MESSAGE_BOX_SWATCHES.map((sw) => (
                  <button
                    key={sw.label}
                    type="button"
                    onClick={() =>
                      setLayoutState((prev) => ({
                        ...prev,
                        messageBoxBg: sw.bg,
                        messageBoxBorderColor: sw.border,
                      }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[10px] font-extrabold text-white shadow transition-transform hover:scale-[1.02] ${
                      activeMessageBoxBg === sw.bg ? 'ring-2 ring-white' : ''
                    }`}
                    style={{ background: sw.bg, borderColor: sw.border }}
                  >
                    {sw.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">{isAr ? 'لون ثابت:' : 'Solid:'}</span>
                  <input
                    type="color"
                    value={activeMessageBoxBg.startsWith('#') ? activeMessageBoxBg : '#6d28d9'}
                    onChange={(e) =>
                      setLayoutState((prev) => ({
                        ...prev,
                        messageBoxBg: e.target.value,
                      }))
                    }
                    className="h-8 w-10 cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-0.5"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">{isAr ? 'الإطار:' : 'Border:'}</span>
                  <input
                    type="color"
                    value={activeMessageBoxBorder.startsWith('#') ? activeMessageBoxBorder : '#F472B6'}
                    onChange={(e) =>
                      setLayoutState((prev) => ({
                        ...prev,
                        messageBoxBorderColor: e.target.value,
                      }))
                    }
                    className="h-8 w-10 cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-0.5"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">{isAr ? 'الكلام:' : 'Text:'}</span>
                  <input
                    type="color"
                    value={activeMessageBoxText.startsWith('#') ? activeMessageBoxText : '#FFFFFF'}
                    onChange={(e) =>
                      setLayoutState((prev) => ({
                        ...prev,
                        messageBoxTextColor: e.target.value,
                      }))
                    }
                    className="h-8 w-10 cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-0.5"
                  />
                </div>
              </div>
              <div className="mt-2.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-300">
                  <span>{isAr ? 'حجم نص رسالة الشكر / التبرع' : 'Thank-You Message Font Size'}</span>
                  <span className="font-mono text-amber-300">{activeMessageBoxTextSize}px</span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={64}
                  step={1}
                  value={activeMessageBoxTextSize}
                  onChange={(e) =>
                    setLayoutState((prev) => ({
                      ...prev,
                      messageBoxTextSize: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </div>
            </div>

            {/* Solid Background Color */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
                {isAr ? 'لون خلفية لوحة الاحتفال الرئيسية:' : 'Main Panel Solid Background:'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={activeSolidBg}
                  onChange={(e) => {
                    setLayoutState((prev) => ({
                      ...prev,
                      panelBackground: e.target.value,
                    }));
                  }}
                  className="h-9 w-12 cursor-pointer rounded-xl border border-slate-700 bg-slate-950 p-1"
                />
                <input
                  type="text"
                  value={activeSolidBg}
                  onChange={(e) => {
                    setLayoutState((prev) => ({
                      ...prev,
                      panelBackground: e.target.value,
                    }));
                  }}
                  className="font-mono text-xs w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
                {/* Swatches */}
                <div className="flex gap-1">
                  {[DEFAULT_SOLID_BG, '#290d28', '#07242b', '#240b36'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setLayoutState((prev) => ({ ...prev, panelBackground: hex }))}
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 rounded-lg border ${
                        activeSolidBg === hex ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-slate-700'
                      }`}
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Neon Border Color */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
                {isAr ? 'لون إطار النيون المتوهج:' : 'Neon Border Color:'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={activeBorderColor}
                  onChange={(e) => {
                    setLayoutState((prev) => ({
                      ...prev,
                      panelBorderColor: e.target.value,
                    }));
                  }}
                  className="h-9 w-12 cursor-pointer rounded-xl border border-slate-700 bg-slate-950 p-1"
                />
                <div className="flex gap-1.5">
                  {['#00F0FF', '#38BDF8', '#A855F7', '#EC4899', '#F59E0B', '#34D399'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setLayoutState((prev) => ({ ...prev, panelBorderColor: hex }))}
                      style={{ backgroundColor: hex }}
                      className={`h-7 w-7 rounded-lg border ${
                        activeBorderColor === hex ? 'border-white ring-2 ring-white/50' : 'border-slate-700'
                      }`}
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Border Animation Style */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
                {isAr ? 'حركة توهج الإطار النيوني:' : 'Border Animation Style:'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['pulse', isAr ? 'نبض نيون' : 'Pulse'],
                    ['flow', isAr ? 'تدفق لوني' : 'Flow'],
                    ['static', isAr ? 'ثابت' : 'Static'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setLayoutState((prev) => ({ ...prev, borderAnimation: mode }))}
                    className={`rounded-xl border py-2 text-xs font-bold transition-all ${
                      layoutState.borderAnimation === mode
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Glow Intensity Slider */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-1">
                <span>{isAr ? 'كثافة إشعاع النيون (Glow):' : 'Glow Intensity:'}</span>
                <span className="font-mono text-cyan-300">{activeGlowIntensity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={activeGlowIntensity}
                onChange={(e) =>
                  setLayoutState((prev) => ({ ...prev, glowIntensity: Number(e.target.value) }))
                }
                className="w-full accent-cyan-400"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Live Interactive Canvas (8 Cols) */}
        <div className="space-y-4 lg:col-span-8 flex flex-col">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black text-white">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>
                {isAr
                  ? 'مسرح التراكب التفاعلي (اسحب النافذة أو قم بتكبيرها من الحواف بالماوس)'
                  : 'Interactive Composition Stage (Click & Drag to Move or Resize via Handles)'}
              </span>
            </div>

            {/* Test Trigger Button */}
            <button
              type="button"
              onClick={() =>
                onTriggerTestEvent(
                  selectedEventType === 'default' || selectedEventType === 'large_vip'
                    ? 'super_chat'
                    : selectedEventType,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 px-3.5 py-1.5 text-xs font-extrabold text-amber-200 hover:bg-amber-500/30 shadow-md"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isAr ? 'تجربة الاحتفال المباشر' : 'Trigger Preview Celebration'}</span>
            </button>
          </div>

          {/* Canvas Viewport Frame */}
          <div
            ref={canvasRef}
            className="relative w-full overflow-hidden rounded-3xl border-2 border-slate-800 bg-[#020617] shadow-2xl select-none"
            style={{
              aspectRatio: `${canvasW}/${canvasH}`,
              maxWidth: `${Math.round((660 * canvasW) / canvasH)}px`,
              maxHeight: 'none',
              marginInline: 'auto',
              touchAction: 'none',
            }}
          >
            {/* Background Stream Screenshot Reference OR Studio Graphic */}
            {referenceImageUrl ? (
              <img
                src={referenceImageUrl}
                alt="Uploaded Livestream Screenshot Reference"
                className="absolute inset-0 h-full w-full object-contain pointer-events-none"
              />
            ) : (
              <>
                <img
                  src={streamStageBackground}
                  alt="Stream Stage Background Reference"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover opacity-20 pointer-events-none"
                />
                {/* Simulated Webcam Box (Reference Helper) */}
                <div className="absolute left-6 top-6 flex h-36 w-64 flex-col items-center justify-center rounded-2xl border border-slate-700/60 bg-slate-950/80 p-3 text-center shadow-lg pointer-events-none">
                  <div className="text-xs font-black text-slate-300">
                    🎥 {isAr ? 'منطقة كاميرا البث (Webcam)' : 'Stream Webcam Zone'}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono mt-1">1920×1080 Reference</div>
                </div>
              </>
            )}

            {/* Grid overlay when snap is enabled */}
            {snapGrid && (
              <div
                className="pointer-events-none absolute inset-0 opacity-15"
                style={{
                  backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)`,
                  backgroundSize: `${(gridSize / canvasW) * 100}% ${(gridSize / canvasH) * 100}%`,
                }}
              />
            )}

            {/* Render Main Panel Layer */}
            {(() => {
              const panel = layoutState.layers.panel;
              if (!panel || !panel.visible) return null;

              const isSelected = activeLayerKey === 'panel';
              const leftPct = (panel.x / canvasW) * 100;
              const topPct = (panel.y / canvasH) * 100;
              const widthPct = (panel.width / canvasW) * 100;
              const heightPct = (panel.height / canvasH) * 100;

              return (
                <div
                  key="panel"
                  onPointerDown={(e) => startDragOrResize(e, 'panel', 'move')}
                  className={`absolute rounded-3xl transition-shadow cursor-move ${
                    isSelected ? 'ring-2 ring-cyan-400 shadow-2xl z-30' : 'hover:ring-1 hover:ring-cyan-400/50 z-20'
                  }`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                >
                  {/* Inside Main Panel: 100% Solid Opaque Dark Background */}
                  <div
                    className="obs-panel-solid-opaque h-full w-full rounded-3xl border-2 overflow-hidden flex flex-col justify-between p-4 sm:p-6 text-center"
                    style={{
                      ['--obs-panel-bg' as string]: activeSolidBg,
                      background: activeSolidBg,
                      borderColor: activeBorderColor,
                      boxShadow: `0 0 ${Math.round(25 * (activeGlowIntensity / 100))}px ${activeBorderColor}aa, 0 16px 40px rgba(0,0,0,0.95)`,
                    }}
                  >
                    {/* Panel Header & Badge */}
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4" style={{ color: activeBorderColor }} />
                        <span
                          className="text-xs font-black tracking-wide"
                          style={{ color: activeBorderColor }}
                        >
                          {selectedEventType === 'large_vip'
                            ? isAr
                              ? 'احتفال VIP ضخم'
                              : 'VIP CELEBRATION'
                            : EVENT_LABELS[lang][selectedEventType === 'default' ? 'super_chat' : selectedEventType]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                        <span>
                          {Math.round(panel.x)}, {Math.round(panel.y)}
                        </span>
                        <span>·</span>
                        <span>
                          {Math.round(panel.width)}×{Math.round(panel.height)}
                        </span>
                      </div>
                    </div>

                    {/* Supporter Name Visual Centerpiece */}
                    <div className="my-auto py-2">
                      <div
                        className="font-black text-white leading-tight drop-shadow-md whitespace-normal break-words"
                        style={{
                          fontSize: 'clamp(1.1rem, 2.4vw, 2.2rem)',
                          textShadow: `0 0 16px ${activeBorderColor}cc, 0 0 30px rgba(0,0,0,0.9)`,
                        }}
                      >
                        {isAr ? 'الأستاذ أحمد محمد' : 'Ahmed Mohamed'}
                      </div>

                      {/* Amount Badge */}
                      <div className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-white/40 px-5 py-1.5 font-black text-slate-950 shadow-xl"
                        style={{
                          background: `linear-gradient(135deg, ${activeBorderColor}, #F59E0B, #A855F7)`,
                          boxShadow: `0 0 20px ${activeBorderColor}88`,
                        }}
                      >
                        <span className="font-mono-num text-sm sm:text-base">500.00 EGP</span>
                      </div>
                    </div>

                    {/* Support Message Subbox — 100% Solid Joyful Box */}
                    <div
                      className="obs-subbox-solid-opaque rounded-2xl border-2 px-3 py-2 text-start shadow-lg"
                      style={{
                        ['--obs-subbox-bg' as string]: activeMessageBoxBg,
                        ['--obs-subbox-border' as string]: activeMessageBoxBorder,
                        background: activeMessageBoxBg,
                        borderColor: activeMessageBoxBorder,
                      }}
                    >
                      <p
                        className="font-bold leading-relaxed whitespace-normal break-words"
                        style={{
                          color: activeMessageBoxText,
                          fontSize: `${Math.max(12, Math.round(activeMessageBoxTextSize * 0.72))}px`,
                        }}
                      >
                        {isAr
                          ? 'ألف شكر على المحتوى الرائع والمجهود الجبار في البث المباشر!'
                          : 'Thank you for the amazing livestream and continuous high energy!'}
                      </p>
                    </div>
                  </div>

                  {/* 8 Resize Handles on active layer */}
                  {isSelected && !panel.locked && (
                    <>
                      {/* Corners */}
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'nw')}
                        className="absolute -left-2 -top-2 h-4 w-4 rounded-full border-2 border-white bg-cyan-400 cursor-nwse-resize shadow-md hover:scale-125 transition-transform"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'ne')}
                        className="absolute -right-2 -top-2 h-4 w-4 rounded-full border-2 border-white bg-cyan-400 cursor-nesw-resize shadow-md hover:scale-125 transition-transform"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'se')}
                        className="absolute -right-2 -bottom-2 h-4 w-4 rounded-full border-2 border-white bg-cyan-400 cursor-nwse-resize shadow-md hover:scale-125 transition-transform"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'sw')}
                        className="absolute -left-2 -bottom-2 h-4 w-4 rounded-full border-2 border-white bg-cyan-400 cursor-nesw-resize shadow-md hover:scale-125 transition-transform"
                      />

                      {/* Edges */}
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'n')}
                        className="absolute left-1/2 -top-2 -translate-x-1/2 h-3.5 w-6 rounded-md border border-white bg-cyan-400 cursor-ns-resize shadow"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 's')}
                        className="absolute left-1/2 -bottom-2 -translate-x-1/2 h-3.5 w-6 rounded-md border border-white bg-cyan-400 cursor-ns-resize shadow"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'w')}
                        className="absolute -left-2 top-1/2 -translate-y-1/2 h-6 w-3.5 rounded-md border border-white bg-cyan-400 cursor-ew-resize shadow"
                      />
                      <div
                        onPointerDown={(e) => startDragOrResize(e, 'panel', 'e')}
                        className="absolute -right-2 top-1/2 -translate-y-1/2 h-6 w-3.5 rounded-md border border-white bg-cyan-400 cursor-ew-resize shadow"
                      />
                    </>
                  )}
                </div>
              );
            })()}

            {/* Wireframe Mode Sub-Layers rendering */}
            {renderMode === 'wireframe' &&
              (Object.entries(layoutState.layers) as [LayerKey, LayerLayout][]).map(
                ([key, layer]) => {
                  if (key === 'panel' || !layer.visible) return null;
                  const isSelected = activeLayerKey === key;
                  const leftPct = (layer.x / canvasW) * 100;
                  const topPct = (layer.y / canvasH) * 100;
                  const widthPct = (layer.width / canvasW) * 100;
                  const heightPct = (layer.height / canvasH) * 100;

                  return (
                    <div
                      key={key}
                      onPointerDown={(e) => startDragOrResize(e, key, 'move')}
                      className={`absolute rounded-xl border p-1.5 cursor-move transition-all ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/30 ring-2 ring-amber-400 shadow-xl z-40'
                          : 'border-cyan-500/40 bg-cyan-500/10 hover:border-cyan-400 z-20'
                      }`}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px] font-extrabold text-white">
                        <span className="rounded bg-slate-950/90 px-1.5 py-0.5 font-mono text-cyan-300">
                          {key}
                        </span>
                        {layer.locked && <Lock className="h-3 w-3 text-amber-400" />}
                      </div>

                      {/* 4 Corner handles for wireframe items */}
                      {isSelected && !layer.locked && (
                        <>
                          <div
                            onPointerDown={(e) => startDragOrResize(e, key, 'nw')}
                            className="absolute -left-1.5 -top-1.5 h-3 w-3 rounded-full bg-amber-400 cursor-nwse-resize"
                          />
                          <div
                            onPointerDown={(e) => startDragOrResize(e, key, 'ne')}
                            className="absolute -right-1.5 -top-1.5 h-3 w-3 rounded-full bg-amber-400 cursor-nesw-resize"
                          />
                          <div
                            onPointerDown={(e) => startDragOrResize(e, key, 'se')}
                            className="absolute -right-1.5 -bottom-1.5 h-3 w-3 rounded-full bg-amber-400 cursor-nwse-resize"
                          />
                          <div
                            onPointerDown={(e) => startDragOrResize(e, key, 'sw')}
                            className="absolute -left-1.5 -bottom-1.5 h-3 w-3 rounded-full bg-amber-400 cursor-nesw-resize"
                          />
                        </>
                      )}
                    </div>
                  );
                },
              )}
          </div>
        </div>
      </div>

      {/* Save Custom Preset Modal */}
      {showSavePresetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-white">
              {isAr ? 'حفظ الموضع الحالي كقالب مخصص' : 'Save As Custom Preset'}
            </h3>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'أدخل اسمًا مميزًا لهذا القالب لتتمكن من تطبيقه بضغطة زر لاحقًا.'
                : 'Enter a name for this custom positioning preset to re-apply it anytime.'}
            </p>
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder={isAr ? 'مثال: أسفل الشاشة للكاميرا الأفقية' : 'e.g., Bottom Left Webcam Layout'}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              autoFocus
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSavePresetModal(false)}
                className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveCustomPreset}
                disabled={!newPresetName.trim()}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {isAr ? 'حفظ القالب' : 'Save Preset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
