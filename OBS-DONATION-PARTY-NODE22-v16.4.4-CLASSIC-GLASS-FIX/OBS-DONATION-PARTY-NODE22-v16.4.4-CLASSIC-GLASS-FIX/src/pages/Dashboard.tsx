import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  MessageSquare,
  CheckCircle2,
  Coffee,
  Crown,
  Download,
  ExternalLink,
  Flame,
  Gem,
  Gift,
  History,
  Languages,
  LayoutDashboard,
  Link2,
  Lock,
  Palette,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Sparkles,
  Sticker,
  Swords,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { CelebrationOverlay } from '../components/CelebrationOverlay.tsx';
import { DonorBattleBar } from '../components/DonorBattleBar.tsx';
import { ObsGuidesPanel } from '../components/ObsGuidesPanel.tsx';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents.ts';
import { ANIMATION_STYLE_LABELS, EVENT_LABELS, UI_TEXT } from '../i18n/translations.ts';
import { VisualLayoutEditor } from '../components/VisualLayoutEditor.tsx';
import { ChatEditorPanel } from '../components/ChatEditorPanel.tsx';
import streamStageBackground from '../assets/images/stream_stage_bg_1796997408616.jpg';
import type {
  AnimationStyleId,
  AppSettings,
  DonationEvent,
  DonationEventType,
  FontFamily,
  LeaderboardMode,
  VirtualGiftKind,
  VisualLayoutState,
} from '../types/donation.ts';
import { playSynthCelebrationSound } from '../utils/audioEngine.ts';

type DashboardTab =
  | 'overview'
  | 'testCenter'
  | 'leaderboard'
  | 'customization'
  | 'eventsAudio'
  | 'layoutEditor'
  | 'chatEditor'
  | 'obsUrls'
  | 'history';

function formatCurrencyTotals(totals: Record<string, number>): string {
  const entries = Object.entries(totals);
  if (entries.length === 0) return '0';
  return entries.map(([cur, amt]) => `${amt.toLocaleString('en-US')} ${cur}`).join(' · ');
}

export function Dashboard() {
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [leaderboardMode, setLeaderboardMode] = useState<LeaderboardMode>('stream');
  const [previewEvent, setPreviewEvent] = useState<DonationEvent | null>(null);
  const [testDonorName, setTestDonorName] = useState('كريم البطل');
  const [testMessage, setTestMessage] = useState('عاش يا أسطورة! استمر في البث 🔥');
  const [testCustomAmount, setTestCustomAmount] = useState(250);
  const [testCurrency, setTestCurrency] = useState<'EGP' | 'USD' | 'SAR' | 'AED' | 'JEWELS'>('EGP');
  const [testGiftKind, setTestGiftKind] = useState<'auto' | VirtualGiftKind>('auto');
  const [battleContenderA, setBattleContenderA] = useState('كريم الأسطورة');
  const [battleContenderB, setBattleContenderB] = useState('يوسف الملك');
  const [battleAmountA, setBattleAmountA] = useState(850);
  const [battleAmountB, setBattleAmountB] = useState(920);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [historyEvents, setHistoryEvents] = useState<DonationEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<Array<{id:string;authorName:string;authorAvatar:string|null;authorChannelId:string|null;text:string;publishedAt:string}>>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<DonationEventType | 'all'>('all');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [broadcastCheckLoading, setBroadcastCheckLoading] = useState(false);
  const [broadcastCheckMessage, setBroadcastCheckMessage] = useState<string | null>(null);

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [authFormError, setAuthFormError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [gateLang, setGateLang] = useState<'ar' | 'en'>('ar');
  const [nonLocalBlocked, setNonLocalBlocked] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef(false);
  const pendingSavePatchRef = useRef<Partial<AppSettings> | null>(null);
  const saveRevisionRef = useRef(0);
  const saveFeedbackTimerRef = useRef<number | null>(null);
  const saveWaitersRef = useRef<Array<(ok: boolean) => void>>([]);
  const hasSettingsRef = useRef(false);

  const checkSessionStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { credentials: 'include' });
      if (res.status === 403) {
        setNonLocalBlocked(true);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated: boolean;
          setupRequired: boolean;
        };
        setNonLocalBlocked(false);
        setAuthenticated(data.authenticated);
        setSetupRequired(data.setupRequired);
      }
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkSessionStatus();
  }, [checkSessionStatus]);

  const handleIncomingDonation = useCallback((ev: DonationEvent) => {
    setPreviewEvent(ev);
  }, []);

  const handleClearAlerts = useCallback(() => {
    setPreviewEvent(null);
  }, []);

  const handleChatMessage = useCallback(
    (message: {
      id: string;
      authorName: string;
      authorAvatar: string | null;
      authorChannelId: string | null;
      text: string;
      publishedAt: string;
    }) => {
      setChatMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev.slice(-99), message],
      );
    },
    [],
  );

  const handleRecentChatMessages = useCallback(
    (
      recent: Array<{
        id: string;
        authorName: string;
        authorAvatar: string | null;
        authorChannelId: string | null;
        text: string;
        publishedAt: string;
      }>,
    ) => {
      setChatMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const merged = [...prev];
        for (const msg of recent) {
          if (!seen.has(msg.id)) {
            seen.add(msg.id);
            merged.push(msg);
          }
        }
        return merged.slice(-100);
      });
    },
    [],
  );

  const {
    settings,
    setSettings,
    status,
    leaderboard,
    donorBattle,
    refreshLeaderboard,
    refreshBootstrap,
    connected: wsConnected,
    connectionState: wsConnectionState,
    lastPacketTs,
    lastClientChatAt,
    lastClientDonationAt,
  } = useRealtimeEvents({
    role: 'dashboard',
    enabled: authenticated,
    leaderboardMode,
    onDonationEvent: handleIncomingDonation,
    onChatMessage: handleChatMessage,
    onRecentChatMessages: handleRecentChatMessages,
    onClearAlerts: handleClearAlerts,
  });

  hasSettingsRef.current = Boolean(settings);

  const lang = settings?.language ?? 'ar';
  const isAr = lang === 'ar';
  const t = UI_TEXT[lang];

  const stopOAuthPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopOAuthPolling();
        popupRef.current = null;
        setConnectingOAuth(false);
        setOauthError(null);
        void refreshBootstrap();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopOAuthPolling();
        popupRef.current = null;
        setConnectingOAuth(false);
        setOauthError(String(event.data.error || 'OAuth failed'));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopOAuthPolling();
    };
  }, [refreshBootstrap]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams({
        type: historyTypeFilter,
        limit: '120',
      });
      if (historySearch.trim()) params.set('search', historySearch.trim());
      const res = await fetch(`/api/events?${params.toString()}`, { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { events: DonationEvent[] };
        setHistoryEvents(data.events);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [historySearch, historyTypeFilter]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadHistory();
    }
  }, [activeTab, loadHistory]);

  const mergeSettingsPatches = (
    base: Partial<AppSettings>,
    incoming: Partial<AppSettings>,
  ): Partial<AppSettings> => {
    const merged: Partial<AppSettings> = { ...base, ...incoming };
    if (base.visualLayoutConfigs || incoming.visualLayoutConfigs) {
      const nextLayouts: Partial<AppSettings['visualLayoutConfigs']> = {
        ...(base.visualLayoutConfigs || {}),
      };
      if (incoming.visualLayoutConfigs) {
        for (const key of Object.keys(incoming.visualLayoutConfigs) as Array<
          keyof AppSettings['visualLayoutConfigs']
        >) {
          const nextLayout = incoming.visualLayoutConfigs[key];
          if (!nextLayout) continue;
          const prevLayout = nextLayouts[key];
          const prevTs = prevLayout?.updatedAt ?? 0;
          const nextTs = nextLayout.updatedAt ?? 0;
          if (!prevLayout || nextTs >= prevTs || (nextTs === 0 && prevTs === 0)) {
            nextLayouts[key] = nextLayout;
          }
        }
      }
      merged.visualLayoutConfigs = nextLayouts as AppSettings['visualLayoutConfigs'];
    }
    if (base.enabledEvents || incoming.enabledEvents) {
      merged.enabledEvents = {
        ...(base.enabledEvents || {}),
        ...(incoming.enabledEvents || {}),
      } as AppSettings['enabledEvents'];
    }
    if (base.eventPriorities || incoming.eventPriorities) {
      merged.eventPriorities = {
        ...(base.eventPriorities || {}),
        ...(incoming.eventPriorities || {}),
      } as AppSettings['eventPriorities'];
    }
    if (base.customSounds || incoming.customSounds) {
      merged.customSounds = {
        ...(base.customSounds || {}),
        ...(incoming.customSounds || {}),
      };
    }
    if (base.intensityThresholds || incoming.intensityThresholds) {
      merged.intensityThresholds = {
        ...(base.intensityThresholds || {}),
        ...(incoming.intensityThresholds || {}),
      } as AppSettings['intensityThresholds'];
    }
    return merged;
  };

  const flushSettingsSaveQueue = async (): Promise<void> => {
    if (saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    try {
      while (pendingSavePatchRef.current) {
        const patchToSend = pendingSavePatchRef.current;
        const sentRevision = saveRevisionRef.current;
        const waiters = saveWaitersRef.current;
        pendingSavePatchRef.current = null;
        saveWaitersRef.current = [];

        let ok = false;
        try {
          const res = await fetch('/api/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(patchToSend),
          });
          if (res.ok) {
            ok = true;
            const updated = (await res.json()) as AppSettings;
            // Only overwrite React state when no newer local edits arrived while saving
            if (saveRevisionRef.current === sentRevision && !pendingSavePatchRef.current) {
              setSettings(updated);
            }
            setSaveFeedback(t.customization.saveSuccess);
            if (saveFeedbackTimerRef.current !== null) {
              window.clearTimeout(saveFeedbackTimerRef.current);
            }
            saveFeedbackTimerRef.current = window.setTimeout(() => {
              setSaveFeedback(null);
              saveFeedbackTimerRef.current = null;
            }, 2000);
          } else {
            if (!pendingSavePatchRef.current) {
              void refreshBootstrap();
            }
          }
        } catch {
          if (!pendingSavePatchRef.current) {
            void refreshBootstrap();
          }
        }

        for (const resolve of waiters) {
          resolve(ok);
        }
      }
    } finally {
      saveInFlightRef.current = false;
      if (pendingSavePatchRef.current) {
        void flushSettingsSaveQueue();
      }
    }
  };

  const saveSettingsPatch = (patch: Partial<AppSettings>): Promise<boolean> => {
    if (!hasSettingsRef.current) return Promise.resolve(false);
    saveRevisionRef.current += 1;
    setSettings((prev) =>
      prev ? ({ ...prev, ...mergeSettingsPatches(prev, patch) } as AppSettings) : prev,
    );
    pendingSavePatchRef.current = pendingSavePatchRef.current
      ? mergeSettingsPatches(pendingSavePatchRef.current, patch)
      : patch;

    return new Promise<boolean>((resolve) => {
      saveWaitersRef.current.push(resolve);
      void flushSettingsSaveQueue();
    });
  };

  const saveMessageBoxColors = async (patch: {
    messageBoxBg?: string;
    messageBoxBorderColor?: string;
    messageBoxTextColor?: string;
  }) => {
    if (!settings) return;
    const nowTs = Date.now();
    const nextLayouts = { ...(settings.visualLayoutConfigs || {}) };
    for (const key of Object.keys(nextLayouts) as Array<keyof typeof nextLayouts>) {
      const existing = nextLayouts[key];
      if (existing) {
        nextLayouts[key] = {
          ...existing,
          ...patch,
          updatedAt: nowTs,
        };
      }
    }
    await saveSettingsPatch({
      ...patch,
      visualLayoutConfigs: nextLayouts,
    });
  };

  const handleConnectYouTube = async () => {
    setOauthError(null);
    setConnectingOAuth(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'OAuth configuration missing');
      }
      const popup = window.open(data.url, 'youtube_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnectingOAuth(false);
        setOauthError(
          isAr
            ? 'يرجى السماح بالنوافذ المنبثقة (Popups) لإتمام ربط حساب يوتيوب.'
            : 'Please allow popups for this site to connect your YouTube account.',
        );
        return;
      }
      popupRef.current = popup;
      stopOAuthPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopOAuthPolling();
        popupRef.current = null;
        setConnectingOAuth(false);
        await refreshBootstrap();
      }, 500);
    } catch (err) {
      setConnectingOAuth(false);
      setOauthError(err instanceof Error ? err.message : 'Failed to start YouTube OAuth');
    }
  };

  const handleDisconnectYouTube = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    await refreshBootstrap();
  };

  const triggerTestEvent = async (
    eventTypeOrPayload:
      | DonationEventType
      | {
          eventType: DonationEventType;
          amountNumeric?: number;
          currency?: string;
          giftCount?: number;
          virtualGiftKind?: VirtualGiftKind;
          virtualGiftLabel?: string;
        },
  ) => {
    const payload =
      typeof eventTypeOrPayload === 'string'
        ? { eventType: eventTypeOrPayload }
        : eventTypeOrPayload;

    try {
      const response = await fetch('/api/test-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...payload,
          supporterName: testDonorName.trim() || 'أحمد الداعم',
          message: testMessage.trim(),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        event?: DonationEvent;
        error?: string;
      };
      if (!response.ok || !result.ok || !result.event) {
        alert(
          result.error ||
            (lang === 'ar' ? 'تعذر تشغيل الاختبار. تحقق من الخادم المحلي.' : 'Test event failed. Check the local server.'),
        );
        return;
      }
      // Render the local test preview immediately; the same event is also broadcast to OBS.
      setPreviewEvent(result.event);
    } catch {
      alert(lang === 'ar' ? 'تعذر الاتصال بالخادم المحلي لتشغيل الاختبار.' : 'Could not reach the local server to run the test.');
    }
  };

  const handleFileUpload = async (
    file: File,
    kind: 'logo' | 'sound',
    eventType?: DonationEventType,
  ) => {
    if (!settings) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = String(reader.result || '');
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          mimeType: file.type,
          base64Data,
          kind,
        }),
      });
      if (res.ok) {
        const { url } = (await res.json()) as { url: string };
        if (kind === 'logo') {
          await saveSettingsPatch({ customLogoUrl: url });
        } else if (kind === 'sound' && eventType) {
          await saveSettingsPatch({
            customSounds: {
              ...settings.customSounds,
              [eventType]: url,
            },
          });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFormError(null);
    if (setupRequired && passcodeInput.trim() !== passcodeConfirm.trim()) {
      setAuthFormError(
        gateLang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passcodes do not match.',
      );
      return;
    }
    setAuthSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { authenticated?: boolean; error?: string };
      if (!res.ok || !data.authenticated) {
        setAuthFormError(data.error || (gateLang === 'ar' ? 'بيانات الدخول غير صحيحة' : 'Invalid passcode'));
        return;
      }
      setPasscodeInput('');
      setPasscodeConfirm('');
      setSetupRequired(false);
      setAuthenticated(true);
    } catch {
      setAuthFormError(gateLang === 'ar' ? 'تعذر الاتصال بالخادم المحلي' : 'Local server error');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLockSession = async () => {
    await fetch('/api/auth/session/logout', { method: 'POST', credentials: 'include' });
    setAuthenticated(false);
    setSettings(null);
    void checkSessionStatus();
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-slate-300">
        <div className="text-sm font-semibold">جاري التحقق من الجلسة المحلية...</div>
      </div>
    );
  }

  if (!authenticated) {
    const gateIsAr = gateLang === 'ar';
    return (
      <div
        dir={gateIsAr ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-[#070B14] px-4 text-slate-100"
        style={{
          fontFamily: gateIsAr
            ? '"Alexandria", "Rubik", "Cairo", "Segoe UI", "Tahoma", system-ui, sans-serif'
            : '"Outfit", "Segoe UI", system-ui, sans-serif',
        }}
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0A101E] p-7 shadow-2xl">
          <div className="mb-6 flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-lg font-black text-white">OBS DONATION PARTY</div>
              <div className="font-mono-num mt-0.5 text-xs font-bold text-emerald-400">
                LOCAL MODE · 127.0.0.1:49173
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGateLang(gateIsAr ? 'en' : 'ar')}
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            >
              {gateIsAr ? 'English' : 'العربية'}
            </button>
          </div>

          <div className="mb-5 flex items-start gap-3">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white">
                {setupRequired
                  ? gateIsAr
                    ? 'إعداد رمز حماية لوحة التحكم المحلية'
                    : 'Set Local Dashboard Passcode'
                  : gateIsAr
                    ? 'فتح لوحة تحكم البث المباشر'
                    : 'Unlock Local Dashboard'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {setupRequired
                  ? gateIsAr
                    ? 'اختر رمز مرور محلي (8 أحرف على الأقل) لحماية الإعدادات وروابط OBS وسجلات الداعمين.'
                    : 'Create a local passcode (min 8 characters) to protect settings, OBS URLs, and donor records.'
                  : gateIsAr
                    ? 'أدخل رمز الحماية المحلي لبدء جلسة آمنة على هذا المتصفح.'
                    : 'Enter your local dashboard passcode to start an authenticated session.'}
              </p>
            </div>
          </div>

          {nonLocalBlocked && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs leading-relaxed text-amber-200">
              {gateIsAr
                ? 'الخادم مقيد أمنياً بالعمل محلياً على http://localhost:49173 (127.0.0.1) فقط ويرفض النطاقات الخارجية. لتشغيله على جهازك: نزّل ملفات المشروع من أيقونة التنزيل (Download app) في شريط Google AI Studio بالأعلى أو عبر Code، ثم شغّل start.bat.'
                : 'This server is strictly bound to http://localhost:49173 (127.0.0.1). Download the project from the Download app icon in Google AI Studio, then run start.bat locally.'}
            </div>
          )}

          {authFormError && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {authFormError}
            </div>
          )}

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-300">
                {gateIsAr ? 'رمز الحماية' : 'Dashboard Passcode'}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            {setupRequired && (
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-300">
                  {gateIsAr ? 'تأكيد رمز الحماية' : 'Confirm Passcode'}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={passcodeConfirm}
                  onChange={(e) => setPasscodeConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-black text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
            >
              {authSubmitting
                ? gateIsAr
                  ? 'جاري التحقق...'
                  : 'Verifying...'
                : setupRequired
                  ? gateIsAr
                    ? 'حفظ الرمز والدخول'
                    : 'Save Passcode & Enter'
                  : gateIsAr
                    ? 'دخول آمن'
                    : 'Unlock Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-slate-300">
        <div className="text-sm font-semibold">جاري تحميل OBS DONATION PARTY...</div>
      </div>
    );
  }

  const navItems: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'testCenter', label: t.nav.testCenter, icon: Zap },
    { id: 'leaderboard', label: t.nav.leaderboard, icon: Trophy },
    { id: 'customization', label: t.nav.customization, icon: Palette },
    { id: 'eventsAudio', label: t.nav.eventsAudio, icon: Volume2 },
    { id: 'layoutEditor', label: t.nav.layoutEditor, icon: Sparkles },
    { id: 'chatEditor', label: 'محرر المحادثة المباشرة', icon: MessageSquare },
    { id: 'obsUrls', label: t.nav.obsUrls, icon: Link2 },
    { id: 'history', label: t.nav.history, icon: History },
  ];

  const liveChatLabel = (() => {
    switch (status?.liveChatStatus) {
      case 'listening':
        return t.connection.listening;
      case 'no_broadcast':
        return t.connection.noBroadcast;
      case 'no_chat':
        return t.connection.noChat;
      case 'quota_exceeded':
        return t.connection.quotaExceeded;
      case 'auth_expired':
        return t.connection.authExpired;
      case 'error':
        return status.lastError || 'API Error';
      default:
        return t.connection.idle;
    }
  })();

  const allEventTypes: DonationEventType[] = [
    'super_chat',
    'super_sticker',
    'new_member',
    'gift_membership',
    'member_milestone',
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col"
      style={{
        fontFamily: isAr
          ? '"Alexandria", "Rubik", "Cairo", "Segoe UI", "Tahoma", system-ui, sans-serif'
          : '"Outfit", "Segoe UI", system-ui, sans-serif',
      }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-6 border-b border-slate-800/90 bg-[#090E1A]/95 px-6 py-3.5 backdrop-blur-md">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <span className="font-black tracking-tight text-lg text-white">
            OBS DONATION PARTY
          </span>
          <span className="text-slate-600">·</span>
          <span className="font-mono-num text-xs font-extrabold tracking-wide text-emerald-400">
            LOCAL MODE · http://localhost:49173
          </span>
        </div>

        <nav className="hidden xl:flex items-center gap-6 text-sm font-semibold text-slate-400">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${activeTab === 'overview' ? 'text-amber-400' : ''}`}
          >
            {t.nav.overview}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('testCenter')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${activeTab === 'testCenter' ? 'text-amber-400' : ''}`}
          >
            {t.nav.testCenter}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('leaderboard')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${activeTab === 'leaderboard' ? 'text-amber-400' : ''}`}
          >
            {t.nav.leaderboard}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('obsUrls')}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${activeTab === 'obsUrls' ? 'text-amber-400' : ''}`}
          >
            {t.nav.obsUrls}
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {status?.connected ? (
            <button
              type="button"
              onClick={() => void handleDisconnectYouTube()}
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              {t.connection.disconnectBtn}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnectYouTube()}
              disabled={connectingOAuth}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {connectingOAuth ? t.connection.connecting : t.connection.connectBtn}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleLockSession()}
            title={isAr ? 'قفل الجلسة' : 'Lock Session'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{isAr ? 'قفل' : 'Lock'}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace: Sidebar + Content Viewport */}
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 border-b border-slate-800/90 bg-[#0A101E] p-4 lg:w-64 lg:border-b-0 lg:border-e">
          <div className="mb-4 flex items-center justify-between gap-2 px-2">
            <span className="text-xs font-medium text-slate-400">
              {wsConnected ? (isAr ? 'مزامنة لحظية نشطة' : 'Realtime Active') : (isAr ? 'إعادة الاتصال...' : 'Reconnecting...')}
            </span>
            <button
              type="button"
              onClick={() => void saveSettingsPatch({ language: isAr ? 'en' : 'ar' })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{t.langToggle}</span>
            </button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Save toast */}
          {saveFeedback && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveFeedback}</span>
            </div>
          )}
        </aside>

        <main className="min-w-0 flex-1 p-5 sm:p-8">
          {/* Demo Mode Info Notice */}
          {status?.demoMode && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs sm:text-sm font-semibold text-sky-200">
              <span>{t.demoModeBanner}</span>
              <button
                type="button"
                onClick={() => setActiveTab('obsUrls')}
                className="text-amber-300 underline underline-offset-4 hover:text-amber-200 whitespace-nowrap shrink-0"
              >
                {t.nav.obsUrls}
              </button>
            </div>
          )}

          {oauthError && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-200"
            >
              {oauthError}
            </div>
          )}

          {/* TAB 1: OVERVIEW & CONNECTION STATUS */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <h1 className="text-2xl font-black text-white">{t.connection.title}</h1>
                  <p className="mt-1 text-sm text-slate-400">{t.subtitle}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <a
                    href="https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas?authuser=3&project=ultra-physics-517511-f9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-extrabold text-emerald-200 transition-colors hover:bg-emerald-500/20"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {isAr ? 'معدل استهلاك YouTube API v3' : 'YouTube API v3 Quota Usage'}
                  </a>
                  {status?.quotaStatus && (
                    <div className="max-w-[min(32rem,70vw)] text-right text-[11px] font-semibold text-slate-400" aria-live="polite">
                      <span className="text-emerald-300">{isAr ? 'استهلاك البرنامج المحسوب:' : 'App-accounted usage:'}</span>{' '}
                      <span className="font-mono-num text-slate-200">{status.quotaStatus.usedUnits.toLocaleString()} / {status.quotaStatus.dailyLimit.toLocaleString()}</span>{' '}
                      <span>{isAr ? 'وحدة' : 'units'}</span>
                      <span className="mx-1 text-slate-600">•</span>
                      <span>{isAr ? 'المتبقي:' : 'Remaining:'} </span>
                      <span className="font-mono-num text-slate-200">{status.quotaStatus.remainingUnits.toLocaleString()}</span>
                      <span className="mx-1 text-slate-600">•</span>
                      <span>{status.quotaStatus.percentUsed}%</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={broadcastCheckLoading}
                    onClick={async () => {
                      setBroadcastCheckLoading(true);
                      setBroadcastCheckMessage(isAr ? 'جاري فحص قناة يوتيوب...' : 'Checking YouTube channel...');
                      try {
                        const response = await fetch('/api/youtube/refresh-poll', {
                          method: 'POST',
                          credentials: 'include',
                          headers: { Accept: 'application/json' },
                        });
                        const payload = await response.json().catch(() => ({})) as {
                          ok?: boolean;
                          error?: string;
                          status?: { liveChatStatus?: string; broadcastTitle?: string | null; lastError?: string | null };
                        };
                        if (!response.ok || payload.ok === false) {
                          throw new Error(payload.error || payload.status?.lastError || `HTTP ${response.status}`);
                        }
                        await refreshBootstrap();
                        const checked = payload.status;
                        if (checked?.liveChatStatus === 'listening') {
                          setBroadcastCheckMessage(isAr
                            ? `تم العثور على بث نشط: ${checked.broadcastTitle || 'بث مباشر'}`
                            : `Active stream found: ${checked.broadcastTitle || 'Live stream'}`);
                        } else if (checked?.liveChatStatus === 'no_broadcast') {
                          setBroadcastCheckMessage(isAr
                            ? 'الفحص اكتمل: لا يوجد بث مباشر نشط حالياً.'
                            : 'Check complete: no active live stream.');
                        } else if (checked?.liveChatStatus === 'no_chat') {
                          setBroadcastCheckMessage(isAr
                            ? 'تم العثور على بث، لكن الدردشة المباشرة غير متاحة.'
                            : 'A stream was found, but Live Chat is unavailable.');
                        } else if (checked?.lastError) {
                          setBroadcastCheckMessage(checked.lastError);
                        } else {
                          setBroadcastCheckMessage(isAr ? 'انتهى الفحص وتم تحديث الحالة.' : 'Check complete; status updated.');
                        }
                      } catch (error) {
                        setBroadcastCheckMessage(error instanceof Error ? error.message : (isAr ? 'تعذر فحص البث.' : 'Could not check the stream.'));
                      } finally {
                        setBroadcastCheckLoading(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-4 w-4 ${broadcastCheckLoading ? 'animate-spin' : ''}`} />
                    <span>{broadcastCheckLoading ? (isAr ? 'جاري الفحص...' : 'Checking...') : t.connection.refreshPollBtn}</span>
                  </button>
                  {broadcastCheckMessage && (
                    <p role="status" aria-live="polite" className="max-w-[min(32rem,70vw)] text-right text-xs text-slate-400">
                      {broadcastCheckMessage}
                    </p>
                  )}
                </div>
              </div>

              {/* 4-column telemetry grid */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>{t.connection.youtubeAccount}</span>
                    {status?.connected ? (
                      <Wifi className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-slate-500" />
                    )}
                  </div>
                  <div className="mt-3 text-lg font-extrabold text-white">
                    {status?.connected ? t.connection.connected : t.connection.disconnected}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {status?.oauthConfigured
                      ? status.channelTitle || 'YouTube OAuth 2.0'
                      : t.connection.notConfigured}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>{t.connection.broadcastTitle}</span>
                    <Activity className="h-4 w-4 text-sky-400" />
                  </div>
                  <div className="mt-3 truncate text-lg font-extrabold text-white">
                    {status?.broadcastTitle || (isAr ? 'لا يوجد بث نشط' : 'No active stream')}
                  </div>
                  <div className="font-mono-num mt-1 text-xs text-slate-400">
                    {status?.broadcastId ? `ID: ${status.broadcastId}` : 'Live Broadcasts API'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>{t.connection.liveChatStatus}</span>
                    <Bell className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="mt-3 text-base font-extrabold text-amber-300">
                    {liveChatLabel}
                  </div>
                  <div className="font-mono-num mt-1 text-xs text-slate-400">
                    {t.connection.pollInterval}: {Math.round((status?.pollingIntervalMs ?? 5000) / 1000)}s
                    {status?.lastPollAt ? ` · ${new Date(status.lastPollAt).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US')}` : ''}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>{t.connection.processedEvents}</span>
                    <Sparkles className="h-4 w-4 text-purple-400" />
                  </div>
                  <div className="font-mono-num mt-3 text-2xl font-black text-white">
                    {leaderboard?.totalEventsCount ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {t.leaderboard.streamTotal}:{' '}
                    <span className="font-mono-num text-amber-300">
                      {leaderboard ? formatCurrencyTotals(leaderboard.streamTotalsByCurrency) : '0'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Real-time Pipeline & Stream Health Monitor */}
              {(() => {
                const health = status?.streamHealthState ?? 'disconnected';
                const healthMeta: Record<
                  string,
                  { labelAr: string; labelEn: string; cls: string; dot: string }
                > = {
                  receiving: {
                    labelAr: 'متصل ويستقبل بيانات',
                    labelEn: 'Receiving Data',
                    cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
                    dot: 'bg-emerald-400',
                  },
                  connected_streaming: {
                    labelAr: 'متصل ومفتوح باستمرار (بلا مهلة خمول)',
                    labelEn: 'Connected (Continuous Open Stream)',
                    cls: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
                    dot: 'bg-sky-400',
                  },
                  recovering: {
                    labelAr: 'يحاول الاستعادة بأمان',
                    labelEn: 'Recovering Safely',
                    cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
                    dot: 'bg-amber-400',
                  },
                  error: {
                    labelAr: 'متوقف بسبب خطأ',
                    labelEn: 'Stopped (Error)',
                    cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
                    dot: 'bg-rose-400',
                  },
                  quota_paused: {
                    labelAr: 'متوقف لحماية الحصة',
                    labelEn: 'Paused (Quota Guard)',
                    cls: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
                    dot: 'bg-orange-400',
                  },
                  ended: {
                    labelAr: 'انتهى البث',
                    labelEn: 'Stream Ended',
                    cls: 'border-slate-600 bg-slate-800/70 text-slate-300',
                    dot: 'bg-slate-400',
                  },
                  idle_waiting: {
                    labelAr: 'متصل (بانتظار التشغيل)',
                    labelEn: 'Idle (Ready)',
                    cls: 'border-slate-600 bg-slate-800/70 text-slate-300',
                    dot: 'bg-slate-400',
                  },
                  disconnected: {
                    labelAr: 'غير متصل',
                    labelEn: 'Disconnected',
                    cls: 'border-slate-700 bg-slate-900 text-slate-400',
                    dot: 'bg-slate-500',
                  },
                };
                const hInfo = healthMeta[health] ?? healthMeta['disconnected']!;
                const fmtTime = (iso?: string | number | null) => {
                  if (!iso) return '—';
                  const d = new Date(iso);
                  if (Number.isNaN(d.getTime())) return '—';
                  return d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-US');
                };
                const wsLabel =
                  wsConnectionState === 'ws_open'
                    ? isAr
                      ? 'WebSocket متصل'
                      : 'WebSocket Open'
                    : wsConnectionState === 'sse_fallback'
                      ? isAr
                        ? 'SSE احتياطي متصل'
                        : 'SSE Fallback'
                      : wsConnectionState === 'reconnecting'
                        ? isAr
                          ? 'إعادة الاتصال...'
                          : 'Reconnecting...'
                        : isAr
                          ? 'جارٍ الاتصال...'
                          : 'Connecting...';
                const clients = status?.realtimeClients;
                const recentDisconnects = (status?.disconnectHistory || []).slice(0, 5);

                return (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Activity className="h-4 w-4 text-sky-400" />
                        <h3 className="text-sm font-extrabold text-white">
                          {isAr
                            ? 'مراقبة مسار البيانات المباشر (YouTube → الخادم → OBS)'
                            : 'Live Data Pipeline Monitor (YouTube → Server → OBS)'}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${hInfo.cls}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${hInfo.dot}`} />
                          <span>{isAr ? hInfo.labelAr : hInfo.labelEn}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            wsConnected
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                          }`}
                        >
                          <span>{wsLabel}</span>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'آخر حزمة من YouTube' : 'Last YouTube Chunk'}
                        </div>
                        <div className="font-mono-num mt-1 text-sm font-bold text-white">
                          {fmtTime(status?.lastStreamChunkAt || status?.lastPollAt)}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {isAr ? 'مؤشر الاستئناف:' : 'nextPageToken:'}{' '}
                          <span
                            className={
                              status?.nextPageTokenPresent ? 'text-emerald-400' : 'text-slate-400'
                            }
                          >
                            {status?.nextPageTokenPresent
                              ? isAr
                                ? 'محفوظ'
                                : 'Saved'
                              : isAr
                                ? 'غير متوفر بعد'
                                : 'Pending'}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'آخر تعليق استقبله الخادم' : 'Last Chat (Server)'}
                        </div>
                        <div className="font-mono-num mt-1 text-sm font-bold text-white">
                          {fmtTime(status?.lastChatMessageAt)}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {isAr ? 'مستلم:' : 'Recv:'}{' '}
                          <span className="font-mono-num text-slate-300">
                            {status?.processedCount ?? 0}
                          </span>
                          {' · '}
                          {isAr ? 'موزّع:' : 'Sent:'}{' '}
                          <span className="font-mono-num text-cyan-300">
                            {status?.messagesDispatchedCount ?? 0}
                          </span>
                          {' · '}
                          {isAr ? 'دعم:' : 'Don:'}{' '}
                          <span className="font-mono-num text-amber-300">
                            {fmtTime(status?.lastDonationEventAt)}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'آخر تعليق وصل للوحة التحكم' : 'Last Chat (Dashboard)'}
                        </div>
                        <div className="font-mono-num mt-1 text-sm font-bold text-white">
                          {fmtTime(lastClientChatAt)}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {isAr ? 'آخر إرسال خادم:' : 'Last dispatch:'}{' '}
                          <span className="font-mono-num text-cyan-300">
                            {fmtTime(status?.lastDispatchedAt)}
                          </span>
                          {' · '}
                          {isAr ? 'دعم:' : 'Don:'}{' '}
                          <span className="font-mono-num text-amber-300">
                            {fmtTime(lastClientDonationAt)}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'الشاشات ومزامنة OBS' : 'Clients & OBS Sync'}
                        </div>
                        <div className="font-mono-num mt-1 text-sm font-bold text-white">
                          OBS: {clients?.wsOverlay ?? 0} · {isAr ? 'لوحة:' : 'Dash:'}{' '}
                          {clients?.wsDashboard ?? 0}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {isAr ? 'إصدار:' : 'Rev:'}{' '}
                          <span
                            className={`font-mono-num font-bold ${
                              status?.obsSync?.synced ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {status?.obsSync?.obsAppliedRevision ?? 0}/{status?.obsSync?.savedRevision ?? settings?.settingsRevision ?? 1}
                          </span>
                          {' · '}
                          Seq:{' '}
                          <span className="font-mono-num text-slate-300">
                            {status?.latestSeq ?? 0}
                          </span>
                          {' · '}
                          {isAr ? 'WS:' : 'WS:'}{' '}
                          <span className="font-mono-num text-emerald-400">
                            {fmtTime(lastPacketTs)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {status?.lastDisconnectReason && (
                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
                        <span className="font-bold">
                          {isAr ? 'آخر سبب انقطاع/إعادة فتح:' : 'Last reconnect reason:'}{' '}
                        </span>
                        <span>{status.lastDisconnectReason}</span>
                      </div>
                    )}

                    {recentDisconnects.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-400">
                          {isAr
                            ? 'سجل الانقطاعات وإعادة الاتصال الأخيرة'
                            : 'Recent Disconnect & Recovery Log'}
                        </div>
                        <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800/80 bg-slate-950/50">
                          {recentDisconnects.map((entry, idx) => (
                            <div
                              key={`${entry.ts}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                            >
                              <span className="text-slate-300">{entry.detail}</span>
                              <span className="font-mono-num text-[10px] text-slate-500">
                                {fmtTime(entry.ts)}
                                {entry.cooldownMs > 0
                                  ? ` · ${Math.round(entry.cooldownMs / 1000)}s`
                                  : ''}
                                {entry.nextPageTokenPreserved
                                  ? isAr
                                    ? ' · Token ✓'
                                    : ' · Token ✓'
                                  : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Studio Backdrop Quick Launch */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
                <img
                  src={streamStageBackground}
                  alt="Broadcast Studio Stage"
                  referrerPolicy="no-referrer"
                  className="h-56 w-full object-cover opacity-45"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/70 to-transparent" />
                <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8">
                  <h2 className="text-xl font-black text-white sm:text-2xl">
                    {isAr
                      ? 'جاهز لإشعال البث المباشر باحتفالات فورية في OBS'
                      : 'Ready to launch live YouTube celebrations in OBS Studio'}
                  </h2>
                  <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                    {isAr
                      ? 'جرّب الاحتفالات من مركز الاختبار أو انسخ روابط المتصفح الخاصة بـ OBS لبدء استقبال السوبر شات والعضويات فوراً.'
                      : 'Test all celebration animations in the Test Center or copy your private OBS Browser Source URLs.'}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('testCenter')}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                    >
                      <Zap className="h-4 w-4" />
                      <span>{t.nav.testCenter}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('obsUrls')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Link2 className="h-4 w-4" />
                      <span>{t.nav.obsUrls}</span>
                    </button>
                    <a
                      href="/api/download-source"
                      download="obs-donation-party-local.zip"
                      className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      <span>
                        {isAr ? 'تحميل ملفات التشغيل المحلي (.zip)' : 'Download Local Source (.zip)'}
                      </span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TEST CENTER & LIVE STAGE PREVIEW */}
          {activeTab === 'testCenter' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <h2 className="text-xl font-extrabold text-white">{t.testCenter.title}</h2>
                  <p className="mt-1 text-sm text-slate-400">{t.testCenter.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void fetch('/api/alerts/replay', { method: 'POST', credentials: 'include' })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t.testCenter.replayLast}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void fetch('/api/alerts/clear', { method: 'POST', credentials: 'include' })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{t.testCenter.clearAlerts}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-300">
                    {t.testCenter.donorNameLabel}
                  </label>
                  <input
                    type="text"
                    value={testDonorName}
                    onChange={(e) => setTestDonorName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-300">
                    {t.testCenter.messageLabel}
                  </label>
                  <input
                    type="text"
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-300">
                    {isAr ? 'مبلغ ونوع هدية مخصص' : 'Custom Test Amount & Gift'}
                  </label>
                  <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <input
                      type="number"
                      min={1}
                      value={testCustomAmount}
                      onChange={(e) => setTestCustomAmount(Number(e.target.value) || 10)}
                      className="font-mono-num w-24 shrink-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                    <select
                      value={testCurrency}
                      onChange={(e) => setTestCurrency(e.target.value as 'EGP' | 'USD' | 'SAR' | 'AED' | 'JEWELS')}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="EGP">EGP</option>
                      <option value="USD">USD</option>
                      <option value="SAR">SAR</option>
                      <option value="AED">AED</option>
                      <option value="JEWELS">JEWELS</option>
                    </select>
                    <select
                      value={testGiftKind}
                      onChange={(e) => setTestGiftKind(e.target.value as 'auto' | VirtualGiftKind)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="auto">{isAr ? 'تاج تلقائي' : 'Auto Crown'}</option>
                      <option value="crown">{isAr ? 'تاج ملكي' : 'Royal Crown'}</option>
                      <option value="coffee">{isAr ? 'قهوة افتراضية' : 'Virtual Coffee'}</option>
                      <option value="gem">{isAr ? 'جوهرة / ألماس' : 'Radiant Gem'}</option>
                      <option value="rocket">{isAr ? 'صاروخ حماس' : 'Hype Rocket'}</option>
                      <option value="trophy">{isAr ? 'كأس أسطوري' : 'Legend Trophy'}</option>
                      <option value="heart">{isAr ? 'قلب مشتعل' : 'Blazing Heart'}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        void triggerTestEvent({
                          eventType:
                            testGiftKind === 'coffee' || testGiftKind === 'gem' || testGiftKind === 'crown'
                              ? 'super_sticker'
                              : 'super_chat',
                          amountNumeric: testCustomAmount,
                          currency: testCurrency,
                          ...(testGiftKind !== 'auto' ? { virtualGiftKind: testGiftKind } : {}),
                        })
                      }
                      className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                    >
                      {isAr ? 'إرسال' : 'Fire'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Required 8 Simulation Buttons */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[10, 50, 100, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_chat',
                        amountNumeric: amt,
                        currency: 'EGP',
                      })
                    }
                    className="font-mono-num flex items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm font-extrabold text-amber-300 transition-transform hover:scale-[1.01] hover:bg-amber-500/20 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 shrink-0" />
                    <span>{amt} EGP</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => void triggerTestEvent({ eventType: 'new_member' })}
                  className="flex items-center justify-center gap-2 rounded-xl border border-purple-500/40 bg-purple-500/15 px-4 py-3 text-sm font-extrabold text-purple-200 hover:bg-purple-500/25 whitespace-nowrap"
                >
                  <Crown className="h-4 w-4 shrink-0" />
                  <span>{EVENT_LABELS[lang].new_member}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void triggerTestEvent({ eventType: 'gift_membership', giftCount: 5 })
                  }
                  className="flex items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 py-3 text-sm font-extrabold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                >
                  <Gift className="h-4 w-4 shrink-0" />
                  <span>{EVENT_LABELS[lang].gift_membership}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void triggerTestEvent({
                      eventType: 'super_sticker',
                      amountNumeric: 75,
                      currency: 'EGP',
                    })
                  }
                  className="flex items-center justify-center gap-2 rounded-xl border border-orange-500/40 bg-orange-500/15 px-4 py-3 text-sm font-extrabold text-orange-200 hover:bg-orange-500/25 whitespace-nowrap"
                >
                  <Sticker className="h-4 w-4 shrink-0" />
                  <span>{EVENT_LABELS[lang].super_sticker}</span>
                </button>
              </div>

              {/* Super Sticker & Virtual Gifts Showcase Triggers */}
              <div className="rounded-2xl border border-amber-500/25 bg-slate-900/55 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                    <Crown className="h-4 w-4 shrink-0" />
                    <span>
                      {isAr
                        ? 'احتفالات السوبر ستيكر والهدايا الافتراضية (تاج متحرك · قهوة · جواهر)'
                        : 'Super Sticker & Virtual Gift Celebrations (Crown · Coffee · Gems)'}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">
                    {isAr
                      ? 'صوت مخصص + تاج ملكي متحرك + شريط تشجيع المشاهدين'
                      : 'Custom audio + animated crown + viewer encouragement bar'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_sticker',
                        amountNumeric: 250,
                        currency: 'JEWELS',
                        virtualGiftKind: 'gem',
                        virtualGiftLabel: isAr ? 'جواهر يوتيوب (250 جوهرة)' : 'YouTube Jewels (250)',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-fuchsia-400/45 bg-gradient-to-r from-indigo-600/35 to-fuchsia-600/35 px-3.5 py-2.5 text-xs font-extrabold text-fuchsia-100 hover:from-indigo-600/50 hover:to-fuchsia-600/50 whitespace-nowrap"
                  >
                    <Gem className="h-4 w-4 shrink-0 text-fuchsia-300" />
                    <span>{isAr ? 'جواهر يوتيوب (250)' : 'YouTube Jewels'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_sticker',
                        amountNumeric: 35,
                        currency: testCurrency,
                        virtualGiftKind: 'coffee',
                        virtualGiftLabel: isAr ? 'قهوة افتراضية' : 'Virtual Coffee',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-amber-700/50 bg-amber-950/50 px-3.5 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-900/60 whitespace-nowrap"
                  >
                    <Coffee className="h-4 w-4 shrink-0 text-amber-400" />
                    <span>{isAr ? 'قهوة افتراضية' : 'Virtual Coffee'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_sticker',
                        amountNumeric: 150,
                        currency: testCurrency,
                        virtualGiftKind: 'gem',
                        virtualGiftLabel: isAr ? 'جوهرة متألقة' : 'Radiant Gem',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2.5 text-xs font-extrabold text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap"
                  >
                    <Gem className="h-4 w-4 shrink-0 text-cyan-300" />
                    <span>{isAr ? 'جوهرة متألقة' : 'Radiant Gem'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_sticker',
                        amountNumeric: 300,
                        currency: testCurrency,
                        virtualGiftKind: 'crown',
                        virtualGiftLabel: isAr ? 'تاج السوبر ستيكر' : 'Royal Crown Sticker',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-yellow-400/45 bg-yellow-500/15 px-3.5 py-2.5 text-xs font-extrabold text-yellow-200 hover:bg-yellow-500/25 whitespace-nowrap"
                  >
                    <Crown className="h-4 w-4 shrink-0 text-yellow-300" />
                    <span>{isAr ? 'تاج ملكي' : 'Royal Crown'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_chat',
                        amountNumeric: 500,
                        currency: testCurrency,
                        virtualGiftKind: 'rocket',
                        virtualGiftLabel: isAr ? 'صاروخ الحماس' : 'Hype Rocket',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-extrabold text-rose-200 hover:bg-rose-500/25 whitespace-nowrap"
                  >
                    <Rocket className="h-4 w-4 shrink-0 text-rose-300" />
                    <span>{isAr ? 'صاروخ الحماس' : 'Hype Rocket'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerTestEvent({
                        eventType: 'super_chat',
                        amountNumeric: 1000,
                        currency: testCurrency,
                        virtualGiftKind: 'trophy',
                        virtualGiftLabel: isAr ? 'كأس الأساطير' : 'Legend Trophy',
                      })
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
                  >
                    <Trophy className="h-4 w-4 shrink-0 text-emerald-300" />
                    <span>{isAr ? 'كأس الأساطير' : 'Legend Trophy'}</span>
                  </button>
                </div>
              </div>

              {/* Embedded Live Stage Preview */}
              <div>
                <div className="mb-2 text-xs font-bold text-slate-400">
                  {t.testCenter.livePreview}
                </div>
                <div className="relative aspect-video w-full max-w-[1173px] mx-auto overflow-hidden rounded-2xl border border-slate-800 bg-[#04070E]">
                  <img
                    src={streamStageBackground}
                    alt="Live Preview Stage"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-30"
                  />
                  {!previewEvent && (
                    <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold text-slate-400">
                      {isAr
                        ? 'اضغط على أي زر اختبار بالأعلى لمعاينة الاحتفال لحظياً هنا وعلى روابط OBS.'
                        : 'Click any test trigger above to preview the celebration live here and in OBS.'}
                    </div>
                  )}
                  <CelebrationOverlay
                    event={previewEvent}
                    settings={settings}
                    previewMode={true}
                    onComplete={() => setPreviewEvent(null)}
                  />
                </div>
              </div>

              {/* DONOR BATTLE Interactive Test Simulator */}
              <div className="rounded-2xl border border-amber-500/30 bg-slate-900/60 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Swords className="h-5 w-5 text-amber-400" />
                    <div>
                      <h3 className="text-base font-black text-white">
                        {isAr ? 'محاكاة معركة المتصدرين (DONOR BATTLE)' : 'DONOR BATTLE Live Simulator'}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isAr
                          ? 'جرّب منافسة المركز الأول وشاهد انتقال التاج تلقائياً لصاحب الدعم الأعلى (دون تعديل الإحصائيات الحقيقية).'
                          : 'Test #1 vs #2 competition and watch the crown transfer to the higher supporter.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextA = battleAmountB + 150;
                        const nextB = battleAmountA;
                        setBattleAmountA(nextA);
                        setBattleAmountB(nextB);
                        void fetch('/api/test-battle', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({
                            action: 'rally',
                            contenderAName: battleContenderA,
                            contenderBName: battleContenderB,
                            amountA: nextA,
                            amountB: nextB,
                            currency: 'EGP',
                          }),
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                    >
                      <Crown className="h-4 w-4" />
                      <span>{isAr ? 'خطف التاج (تبديل الصدارة)' : 'Trigger Crown Takeover'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void fetch('/api/test-battle', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({
                            action: 'rally',
                            contenderAName: battleContenderA,
                            contenderBName: battleContenderB,
                            amountA: battleAmountA,
                            amountB: battleAmountB,
                            currency: 'EGP',
                          }),
                        })
                      }
                      className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                    >
                      {isAr ? 'تحديث الشريط' : 'Update Battle Bar'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void fetch('/api/test-battle', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ action: 'reset' }),
                        })
                      }
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700 whitespace-nowrap"
                    >
                      {isAr ? 'إعادة للوضع الحقيقي' : 'Reset'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    type="text"
                    value={battleContenderA}
                    onChange={(e) => setBattleContenderA(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={battleAmountA}
                    onChange={(e) => setBattleAmountA(Number(e.target.value) || 0)}
                    className="font-mono-num rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-amber-300"
                  />
                  <input
                    type="text"
                    value={battleContenderB}
                    onChange={(e) => setBattleContenderB(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={battleAmountB}
                    onChange={(e) => setBattleAmountB(Number(e.target.value) || 0)}
                    className="font-mono-num rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-sky-300"
                  />
                </div>

                {donorBattle?.active && (
                  <DonorBattleBar battle={donorBattle} settings={settings} />
                )}
              </div>
            </div>
          )}

          {/* TAB 3: SUPPORTER LEADERBOARD */}
          {activeTab === 'leaderboard' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <h2 className="text-xl font-extrabold text-white">{t.leaderboard.title}</h2>
                  <p className="mt-1 text-sm text-slate-400">{t.leaderboard.subtitle}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
                    {(['stream', 'all_time', 'monthly'] as LeaderboardMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setLeaderboardMode(m)}
                        className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          leaderboardMode === m
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {m === 'stream'
                          ? t.leaderboard.streamTab
                          : m === 'all_time'
                            ? t.leaderboard.allTimeTab
                            : t.leaderboard.monthlyTab}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void fetch('/api/stream/new-session', {
                        method: 'POST',
                        credentials: 'include',
                      }).then(() => refreshLeaderboard())
                    }
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    {t.leaderboard.newStreamSession}
                  </button>
                </div>
              </div>

              {/* 4 KPI Strip */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="text-xs font-semibold text-slate-400">{t.leaderboard.streamTotal}</div>
                  <div className="font-mono-num mt-2 text-xl font-black text-amber-300">
                    {leaderboard ? formatCurrencyTotals(leaderboard.streamTotalsByCurrency) : '0'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="text-xs font-semibold text-slate-400">{t.leaderboard.latestSupporter}</div>
                  <div className="mt-2 truncate text-lg font-extrabold text-white">
                    {leaderboard?.latestSupporter?.supporterName || '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="text-xs font-semibold text-slate-400">{t.leaderboard.highestSingle}</div>
                  <div className="font-mono-num mt-2 text-lg font-extrabold text-sky-300">
                    {leaderboard?.highestSingle
                      ? `${leaderboard.highestSingle.amountDisplay} · ${leaderboard.highestSingle.supporterName}`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="text-xs font-semibold text-slate-400">{t.leaderboard.totalEvents}</div>
                  <div className="font-mono-num mt-2 text-xl font-black text-white">
                    {leaderboard?.totalEventsCount ?? 0}
                  </div>
                </div>
              </div>

              {/* Live DONOR BATTLE Bar */}
              {donorBattle?.active && (
                <DonorBattleBar battle={donorBattle} settings={settings} />
              )}

              {/* Top 3 Podium */}
              {leaderboard && leaderboard.top10.length > 0 && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {leaderboard.top10.slice(0, 3).map((sup, idx) => (
                    <div
                      key={sup.channelId}
                      className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-5 text-center"
                    >
                      <div className="font-mono-num mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-amber-500 text-sm font-black text-slate-950">
                        #{idx + 1}
                      </div>
                      <div className="truncate text-lg font-black text-white">{sup.displayName}</div>
                      <div className="font-mono-num mt-1 text-base font-extrabold text-amber-300">
                        {formatCurrencyTotals(sup.totalsByCurrency) || `${sup.eventCount}×`}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        {sup.eventCount} {isAr ? 'مرات دعم' : 'events'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Top 10 Data Grid */}
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-bold text-slate-400">
                      <th className="px-4 py-3 text-start">{t.leaderboard.rank}</th>
                      <th className="px-4 py-3 text-start">{t.leaderboard.supporter}</th>
                      <th className="px-4 py-3 text-start">{t.leaderboard.totalSupport}</th>
                      <th className="px-4 py-3 text-start">{t.leaderboard.eventsCount}</th>
                      <th className="px-4 py-3 text-start">{t.leaderboard.highest}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {(!leaderboard || leaderboard.top10.length === 0) ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                          {t.leaderboard.empty}
                        </td>
                      </tr>
                    ) : (
                      leaderboard.top10.map((sup, idx) => (
                        <tr key={sup.channelId} className="hover:bg-slate-800/40">
                          <td className="font-mono-num px-4 py-3 font-bold text-amber-300">#{idx + 1}</td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-white">{sup.displayName}</div>
                            <div className="font-mono-num text-xs text-slate-500">{sup.channelId}</div>
                          </td>
                          <td className="font-mono-num px-4 py-3 font-extrabold text-white">
                            {formatCurrencyTotals(sup.totalsByCurrency) || '—'}
                          </td>
                          <td className="font-mono-num px-4 py-3 text-slate-300">{sup.eventCount}</td>
                          <td className="font-mono-num px-4 py-3 text-sky-300">
                            {sup.highestSingleAmount > 0
                              ? `${sup.highestSingleAmount} ${sup.highestSingleCurrency}`
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: VISUAL CUSTOMIZATION & SMART ANIMATIONS */}
          {activeTab === 'customization' && (
            <div className="space-y-8">
              <div className="border-b border-slate-800 pb-5">
                <h2 className="text-xl font-extrabold text-white">{t.customization.title}</h2>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {/* Colors */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.primaryColor}
                    </label>
                    <input
                      type="color"
                      value={settings.primaryColor}
                      onChange={(e) => void saveSettingsPatch({ primaryColor: e.target.value })}
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.secondaryColor}
                    </label>
                    <input
                      type="color"
                      value={settings.secondaryColor}
                      onChange={(e) => void saveSettingsPatch({ secondaryColor: e.target.value })}
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.accentColor}
                    </label>
                    <input
                      type="color"
                      value={settings.accentColor}
                      onChange={(e) => void saveSettingsPatch({ accentColor: e.target.value })}
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>{isAr ? 'ألوان متدرجة متحركة ومتغيرة' : 'Dynamic Shifting Colors'}</span>
                    <input
                      type="checkbox"
                      checked={settings.dynamicColors}
                      onChange={(e) =>
                        void saveSettingsPatch({ dynamicColors: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>

                {/* Typography & Sizes */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.fontFamily}
                    </label>
                    <select
                      value={settings.fontFamily}
                      onChange={(e) =>
                        void saveSettingsPatch({
                          fontFamily: e.target.value as AppSettings['fontFamily'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="Alexandria">Alexandria (عصري سميك — افتراضي)</option>
                      <option value="Rubik">Rubik (هندسي سميك)</option>
                      <option value="Cairo">Cairo (عربي / إنجليزي)</option>
                      <option value="Tajawal">Tajawal</option>
                      <option value="Outfit">Outfit (Modern Display)</option>
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs font-bold text-slate-300">
                      <span>{t.customization.donorNameSize}</span>
                      <span className="font-mono-num">{settings.donorNameSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={32}
                      max={88}
                      value={settings.donorNameSize}
                      onChange={(e) =>
                        void saveSettingsPatch({ donorNameSize: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs font-bold text-slate-300">
                      <span>{t.customization.amountSize}</span>
                      <span className="font-mono-num">{settings.amountSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={56}
                      value={settings.amountSize}
                      onChange={(e) =>
                        void saveSettingsPatch({ amountSize: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs font-bold text-slate-300">
                      <span>{t.customization.supportMessageSize}</span>
                      <span className="font-mono-num">{settings.supportMessageSize ?? 22}px</span>
                    </div>
                    <input
                      type="range"
                      min={16}
                      max={64}
                      step={1}
                      value={settings.supportMessageSize ?? 22}
                      onChange={(e) =>
                        void saveSettingsPatch({ supportMessageSize: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs font-bold text-slate-300">
                      <span>{t.customization.duration}</span>
                      <span className="font-mono-num">
                        {(settings.animationDurationMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3000}
                      max={15000}
                      step={500}
                      value={settings.animationDurationMs}
                      onChange={(e) =>
                        void saveSettingsPatch({ animationDurationMs: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>
                </div>

                {/* Animation Styles & Background */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.animationStyle}
                    </label>
                    <select
                      value={settings.animationStyle}
                      onChange={(e) =>
                        void saveSettingsPatch({
                          animationStyle: e.target.value as AnimationStyleId,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      {(Object.keys(ANIMATION_STYLE_LABELS[lang]) as AnimationStyleId[]).map(
                        (styleKey) => (
                          <option key={styleKey} value={styleKey}>
                            {ANIMATION_STYLE_LABELS[lang][styleKey]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>{t.customization.randomAnimation}</span>
                    <input
                      type="checkbox"
                      checked={settings.randomAnimation}
                      onChange={(e) =>
                        void saveSettingsPatch({ randomAnimation: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {t.customization.backgroundEffect}
                    </label>
                    <select
                      value={settings.backgroundEffect}
                      onChange={(e) =>
                        void saveSettingsPatch({
                          backgroundEffect: e.target.value as AppSettings['backgroundEffect'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="glow">{isAr ? 'توهج نيون وجزيئات' : 'Neon Glow + Particles'}</option>
                      <option value="spotlight">{isAr ? 'إضاءة مسرحية مركزة' : 'Stage Spotlight'}</option>
                      <option value="particles">{isAr ? 'جزيئات احتفالية فقط' : 'Particles Only'}</option>
                      <option value="minimal">{isAr ? 'بسيط خفيف (أقل استهلاك CPU)' : 'Minimal (Lowest CPU)'}</option>
                    </select>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>{isAr ? 'تفعيل شريط DONOR BATTLE' : 'Enable DONOR BATTLE Bar'}</span>
                    <input
                      type="checkbox"
                      checked={settings.donorBattleEnabled}
                      onChange={(e) =>
                        void saveSettingsPatch({ donorBattleEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>
              </div>

              {/* Joyful Message Sub-box Background Customization */}
              <div className="rounded-xl border border-fuchsia-500/30 bg-slate-900/65 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-fuchsia-300">
                      {isAr
                        ? 'لون خلفية المربع أسفل كلام السوبر شات والتبرع (ألوان مبهجة)'
                        : 'Super Chat & Donation Message Box Background (Joyful Colors)'}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {isAr
                        ? 'اختر تدرجاً مبهجاً أو لوناً محدداً ليظهر تحت نص التبرع وسوبر شات فوراً داخل OBS.'
                        : 'Pick a joyful gradient or custom color shown directly behind donor comments in OBS.'}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    {
                      id: 'candy',
                      label: isAr ? 'حفلة نيون مبهجة' : 'Neon Fiesta',
                      bg: 'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)',
                      border: '#f472b6',
                      text: '#ffffff',
                    },
                    {
                      id: 'aurora',
                      label: isAr ? 'أورورا فيروزي' : 'Aurora Teal',
                      bg: 'linear-gradient(135deg, #065f46, #0284c7, #4338ca)',
                      border: '#5eead4',
                      text: '#ffffff',
                    },
                    {
                      id: 'sunset',
                      label: isAr ? 'غروب مشرق' : 'Sunny Sunset',
                      bg: 'linear-gradient(135deg, #c2410c, #be185d, #7e22ce)',
                      border: '#fbbf24',
                      text: '#fffbeb',
                    },
                    {
                      id: 'berry',
                      label: isAr ? 'كاندي فاكهي' : 'Berry Pop',
                      bg: 'linear-gradient(135deg, #be185d, #9333ea)',
                      border: '#f9a8d4',
                      text: '#ffffff',
                    },
                    {
                      id: 'gold',
                      label: isAr ? 'ذهبي ملكي' : 'Royal Gold',
                      bg: 'linear-gradient(135deg, #78350f, #b45309, #9f1239)',
                      border: '#fde047',
                      text: '#fffbeb',
                    },
                    {
                      id: 'sky',
                      label: isAr ? 'سماوي مشع' : 'Electric Sky',
                      bg: 'linear-gradient(135deg, #0369a1, #2563eb, #6d28d9)',
                      border: '#38bdf8',
                      text: '#ffffff',
                    },
                  ].map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      onClick={() =>
                        void saveMessageBoxColors({
                          messageBoxBg: sw.bg,
                          messageBoxBorderColor: sw.border,
                          messageBoxTextColor: sw.text,
                        })
                      }
                      className={`flex flex-col gap-1.5 rounded-xl border p-2 text-start transition ${
                        settings.messageBoxBg === sw.bg
                          ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                          : 'border-slate-700 bg-slate-950/70 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className="h-7 w-full rounded-lg border"
                        style={{ background: sw.bg, borderColor: sw.border }}
                      />
                      <span className="truncate text-[11px] font-bold text-slate-200">{sw.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {isAr ? 'لون مخصص موحد أسفل الكلام' : 'Custom Solid Background'}
                    </label>
                    <input
                      type="color"
                      value={
                        settings.messageBoxBg && settings.messageBoxBg.startsWith('#')
                          ? settings.messageBoxBg
                          : '#7e22ce'
                      }
                      onChange={(e) =>
                        void saveMessageBoxColors({ messageBoxBg: e.target.value })
                      }
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {isAr ? 'لون إطار مربع الكلام' : 'Message Box Border Color'}
                    </label>
                    <input
                      type="color"
                      value={settings.messageBoxBorderColor || '#f472b6'}
                      onChange={(e) =>
                        void saveMessageBoxColors({ messageBoxBorderColor: e.target.value })
                      }
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {isAr ? 'لون نص التعليق داخل المربع' : 'Message Box Text Color'}
                    </label>
                    <input
                      type="color"
                      value={settings.messageBoxTextColor || '#ffffff'}
                      onChange={(e) =>
                        void saveMessageBoxColors({ messageBoxTextColor: e.target.value })
                      }
                      className="h-10 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
                    />
                  </div>
                </div>
              </div>

              {/* Custom Supportive Message & Custom Alert Title */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                <div className="text-sm font-extrabold text-sky-300">
                  {isAr
                    ? 'تخصيص الرسالة الداعمة وعنوان الاحتفال (اكتب أي رسالة بحرية)'
                    : 'Custom Supportive Message & Celebration Banner'}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {isAr ? 'عنوان إضافي قبل اسم الحدث (اختياري)' : 'Custom Banner Prefix (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={settings.customBannerTitle}
                      onChange={(e) =>
                        void saveSettingsPatch({ customBannerTitle: e.target.value })
                      }
                      placeholder={isAr ? 'مثال: شكراً من القلب يا بطل!' : 'e.g. Massive Shoutout!'}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">
                      {isAr ? 'الرسالة الداعمة المخصصة (تظهر في كل احتفال)' : 'Custom Supportive Message (Shown on alerts)'}
                    </label>
                    <input
                      type="text"
                      value={settings.customSupportMessage}
                      onChange={(e) =>
                        void saveSettingsPatch({ customSupportMessage: e.target.value })
                      }
                      placeholder={
                        isAr
                          ? 'اكتب أي رسالة شكر أو تشجيع تظهر مع التبرع...'
                          : 'Write any custom supportive message to show on alerts...'
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Royal Crown, Virtual Gifts Showcase & Viewer Encouragement System */}
              <div className="rounded-xl border border-amber-500/30 bg-slate-900/55 p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                  <Crown className="h-4 w-4 shrink-0" />
                  <span>
                    {isAr
                      ? 'نظام التقدير الملكي، الهدايا الافتراضية، وتشجيع المشاهدين'
                      : 'Royal Appreciation, Virtual Gifts & Viewer Encouragement System'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>
                      {isAr ? 'إظهار التاج المتحرك فوق اسم الداعم' : 'Animated Crown Above Donor'}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.animatedCrownEnabled !== false}
                      onChange={(e) =>
                        void saveSettingsPatch({ animatedCrownEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>
                      {isAr ? 'عرض مجسم القهوة والجواهر والستيكر' : 'Virtual Gift Showcase Stage'}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.virtualGiftsShowcaseEnabled !== false}
                      onChange={(e) =>
                        void saveSettingsPatch({ virtualGiftsShowcaseEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                    <span>
                      {isAr ? 'شريط تشجيع ودعوة المشاهدين للدعم' : 'Viewer Encouragement Spotlight'}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.encouragementBannerEnabled !== false}
                      onChange={(e) =>
                        void saveSettingsPatch({ encouragementBannerEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-300">
                    {isAr
                      ? 'رسالة تشجيع مخصصة للمشاهدين (تظهر أسفل الاحتفال لتعريفهم بمزايا الداعمين)'
                      : 'Custom Viewer Encouragement Message (Shown below celebration)'}
                  </label>
                  <input
                    type="text"
                    value={settings.customEncouragementMessage ?? ''}
                    onChange={(e) =>
                      void saveSettingsPatch({ customEncouragementMessage: e.target.value })
                    }
                    placeholder={
                      isAr
                        ? 'مثال: أرسل سوبر شات أو قهوة أو جوهرة ليظهر اسمك بالتاج الملكي فوراً على الشاشة!'
                        : 'e.g. Send a Super Chat, Coffee, or Gem to claim your animated Royal Crown on stream!'
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Smart Intensity Thresholds & Custom Logo */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                    <Flame className="h-4 w-4" />
                    <span>{t.customization.smartThresholds}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-400">
                        {t.customization.mediumMin}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={settings.intensityThresholds.mediumMin}
                        onChange={(e) =>
                          void saveSettingsPatch({
                            intensityThresholds: {
                              ...settings.intensityThresholds,
                              mediumMin: Number(e.target.value) || 50,
                            },
                          })
                        }
                        className="font-mono-num w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-400">
                        {t.customization.largeMin}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={settings.intensityThresholds.largeMin}
                        onChange={(e) =>
                          void saveSettingsPatch({
                            intensityThresholds: {
                              ...settings.intensityThresholds,
                              largeMin: Number(e.target.value) || 500,
                            },
                          })
                        }
                        className="font-mono-num w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-extrabold text-white">
                      {t.customization.customLogo}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-700">
                        <Upload className="h-4 w-4" />
                        <span>{t.customization.uploadLogo}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(f, 'logo');
                          }}
                        />
                      </label>
                      {settings.customLogoUrl && (
                        <button
                          type="button"
                          onClick={() => void saveSettingsPatch({ customLogoUrl: null })}
                          className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10"
                        >
                          {t.customization.removeLogo}
                        </button>
                      )}
                    </div>
                  </div>
                  {settings.customLogoUrl && (
                    <img
                      src={settings.customLogoUrl}
                      alt="Custom Channel Logo"
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-xl border border-slate-700 object-cover"
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: EVENT MANAGEMENT & AUDIO SYSTEM */}
          {activeTab === 'eventsAudio' && (
            <div className="space-y-8">
              <div className="border-b border-slate-800 pb-5">
                <h2 className="text-xl font-extrabold text-white">{t.eventsAudio.title}</h2>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Independent Event Configuration Cards */}
                <div className="col-span-full space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-extrabold text-amber-300">
                        {isAr ? 'إعدادات مخصصة لكل نوع حدث (Event-Specific Cards)' : 'Independent Event Configuration Cards'}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1">
                        {isAr
                          ? 'لكل حدث رسالته الخاصة، عنوانه، أنيميشن، ألوانه، ومدته المستقلة تماماً.'
                          : 'Every YouTube event type has its own independent message, title, animation, colors, and display duration.'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                    {allEventTypes.map((evType) => {
                      const cfg = settings.perEventTypeConfigs[evType] || {
                        enabled: true,
                        title: EVENT_LABELS[lang][evType],
                        messageTemplate: '',
                        animationStyle: settings.animationStyle,
                        textColor: '#FFFFFF',
                        backgroundColor: '#1E293B',
                        durationMs: 6500,
                      };
                      return (
                        <div
                          key={evType}
                          className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 shadow-xl"
                        >
                          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 font-bold text-xs">
                                {evType === 'super_chat' ? '💬' : evType === 'super_sticker' ? '⭐' : evType === 'new_member' ? '👑' : evType === 'gift_membership' ? '🎁' : evType === 'membership_renewal' ? '🔄' : '🏆'}
                              </span>
                              <div>
                                <h4 className="text-sm font-extrabold text-white">
                                  {EVENT_LABELS[lang][evType]}
                                </h4>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {evType}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={cfg.enabled}
                                  onChange={(e) =>
                                    void saveSettingsPatch({
                                      perEventTypeConfigs: {
                                        ...settings.perEventTypeConfigs,
                                        [evType]: { ...cfg, enabled: e.target.checked },
                                      },
                                    })
                                  }
                                  className="h-4 w-4 accent-amber-500"
                                />
                                <span>{isAr ? 'تفعيل الحدث' : 'Enabled'}</span>
                              </label>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-bold text-slate-400">
                                {isAr ? 'عنوان الحدث في التنبيه' : 'Event Title'}
                              </label>
                              <input
                                type="text"
                                value={cfg.title}
                                onChange={(e) =>
                                  void saveSettingsPatch({
                                    perEventTypeConfigs: {
                                      ...settings.perEventTypeConfigs,
                                      [evType]: { ...cfg, title: e.target.value },
                                    },
                                  })
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-bold text-slate-400">
                                {isAr ? 'نمط الأنيميشن المستقل' : 'Animation Style'}
                              </label>
                              <select
                                value={cfg.animationStyle}
                                onChange={(e) =>
                                  void saveSettingsPatch({
                                    perEventTypeConfigs: {
                                      ...settings.perEventTypeConfigs,
                                      [evType]: {
                                        ...cfg,
                                        animationStyle: e.target.value as AnimationStyleId,
                                      },
                                    },
                                  })
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                              >
                                {(
                                  [
                                    'epic_gold',
                                    'neon_bounce',
                                    'crazy_party',
                                    'lightning_entrance',
                                    'royal_celebration',
                                    'cartoon_pop',
                                  ] as AnimationStyleId[]
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {ANIMATION_STYLE_LABELS[lang][st]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div>
                            <div className="mb-1 flex items-center justify-between">
                              <label className="text-[11px] font-bold text-slate-400">
                                {isAr ? 'رسالة الترحيب والتهنئة (مع المتغيرات)' : 'Custom Message Template'}
                              </label>
                              <span className="text-[10px] text-amber-400">
                                {'{name}, {amount}, {currency}, {message}, {member_level}, {gift_recipient}'}
                              </span>
                            </div>
                            <textarea
                              rows={2}
                              value={cfg.messageTemplate}
                              onChange={(e) =>
                                void saveSettingsPatch({
                                  perEventTypeConfigs: {
                                    ...settings.perEventTypeConfigs,
                                    [evType]: { ...cfg, messageTemplate: e.target.value },
                                  },
                                })
                              }
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-white leading-relaxed"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                            <div>
                              <label className="mb-1 block text-[10px] font-bold text-slate-400">
                                {isAr ? 'لون النص' : 'Text Color'}
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={cfg.textColor || '#FFFFFF'}
                                  onChange={(e) =>
                                    void saveSettingsPatch({
                                      perEventTypeConfigs: {
                                        ...settings.perEventTypeConfigs,
                                        [evType]: { ...cfg, textColor: e.target.value },
                                      },
                                    })
                                  }
                                  className="h-8 w-8 rounded cursor-pointer border border-slate-700 bg-transparent"
                                />
                                <span className="text-[11px] font-mono text-slate-300">
                                  {cfg.textColor}
                                </span>
                              </div>
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold text-slate-400">
                                {isAr ? 'لون الخلفية' : 'Background'}
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={cfg.backgroundColor || '#1E293B'}
                                  onChange={(e) =>
                                    void saveSettingsPatch({
                                      perEventTypeConfigs: {
                                        ...settings.perEventTypeConfigs,
                                        [evType]: { ...cfg, backgroundColor: e.target.value },
                                      },
                                    })
                                  }
                                  className="h-8 w-8 rounded cursor-pointer border border-slate-700 bg-transparent"
                                />
                                <span className="text-[11px] font-mono text-slate-300">
                                  {cfg.backgroundColor}
                                </span>
                              </div>
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold text-slate-400">
                                {isAr ? 'نوع الخط لهذا الحدث' : 'Event Font'}
                              </label>
                              <select
                                value={cfg.fontFamily || settings.fontFamily || 'Alexandria'}
                                onChange={(e) =>
                                  void saveSettingsPatch({
                                    perEventTypeConfigs: {
                                      ...settings.perEventTypeConfigs,
                                      [evType]: { ...cfg, fontFamily: e.target.value as FontFamily },
                                    },
                                  })
                                }
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                              >
                                <option value="Alexandria">Alexandria — هندسي عصري</option>
                                <option value="Cairo">Cairo — واضح ومتوازن</option>
                                <option value="Tajawal">Tajawal — ناعم وأنيق</option>
                                <option value="Rubik">Rubik — عريض وحديث</option>
                                <option value="Outfit">Outfit — إنجليزي عصري</option>
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold text-slate-400">
                                {isAr ? 'مدة العرض (ميلي ثانية)' : 'Duration (ms)'}
                              </label>
                              <input
                                type="number"
                                step={500}
                                min={3000}
                                max={20000}
                                value={cfg.durationMs || 6500}
                                onChange={(e) =>
                                  void saveSettingsPatch({
                                    perEventTypeConfigs: {
                                      ...settings.perEventTypeConfigs,
                                      [evType]: { ...cfg, durationMs: Number(e.target.value) || 6500 },
                                    },
                                  })
                                }
                                className="font-mono-num w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                              />
                            </div>
                            <div className="flex items-end">
                              <button
                                type="button"
                                onClick={() => void triggerTestEvent(evType)}
                                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>{isAr ? 'اختبار الحدث' : 'Test Event'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Audio System Panel */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-sky-300">
                      {t.eventsAudio.soundEnabled}
                    </span>
                    <button
                      type="button"
                      onClick={() => void saveSettingsPatch({ muted: !settings.muted })}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                        settings.muted
                          ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                          : 'bg-slate-800 text-slate-200 border border-slate-700'
                      }`}
                    >
                      {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      <span>{settings.muted ? t.eventsAudio.unmute : t.eventsAudio.mute}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                      <span>{t.eventsAudio.soundEnabled}</span>
                      <input
                        type="checkbox"
                        checked={settings.soundEnabled}
                        onChange={(e) => void saveSettingsPatch({ soundEnabled: e.target.checked })}
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                      <span>{t.eventsAudio.animationsEnabled}</span>
                      <input
                        type="checkbox"
                        checked={settings.animationsEnabled}
                        onChange={(e) =>
                          void saveSettingsPatch({ animationsEnabled: e.target.checked })
                        }
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs font-bold text-slate-300">
                      <span>{t.eventsAudio.volume}</span>
                      <span className="font-mono-num">
                        {Math.round(settings.masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.masterVolume}
                      onChange={(e) =>
                        void saveSettingsPatch({ masterVolume: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                      <span>{t.eventsAudio.ttsEnabled}</span>
                      <input
                        type="checkbox"
                        checked={settings.ttsEnabled}
                        onChange={(e) => void saveSettingsPatch({ ttsEnabled: e.target.checked })}
                        className="h-4 w-4 accent-sky-400"
                      />
                    </label>
                    <select
                      value={settings.ttsLanguage}
                      onChange={(e) =>
                        void saveSettingsPatch({
                          ttsLanguage: e.target.value as 'ar-EG' | 'en-US',
                        })
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                    >
                      <option value="ar-EG">العربية (ar-EG)</option>
                      <option value="en-US">English (en-US)</option>
                    </select>
                  </div>

                  <div className="border-t border-slate-800 pt-4">
                    <div className="mb-2.5 text-xs font-extrabold text-slate-300">
                      {t.eventsAudio.customSounds}
                    </div>
                    <div className="space-y-2">
                      {allEventTypes.map((evType) => (
                        <div
                          key={evType}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
                        >
                          <span className="font-bold text-slate-200">
                            {EVENT_LABELS[lang][evType]}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const customUrl = settings.customSounds?.[evType];
                                if (customUrl) {
                                  const audio = new Audio(customUrl);
                                  audio.volume = settings.masterVolume;
                                  void audio.play();
                                } else {
                                  playSynthCelebrationSound(evType, 'medium', settings.masterVolume);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2.5 py-1 font-bold text-sky-300 hover:bg-sky-500/25"
                            >
                              <Play className="h-3 w-3" />
                              <span>{t.eventsAudio.previewSound}</span>
                            </button>
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-700">
                              <Upload className="h-3 w-3" />
                              <span>{t.eventsAudio.uploadSound}</span>
                              <input
                                type="file"
                                accept="audio/mpeg,audio/wav,audio/ogg,audio/webm"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handleFileUpload(f, 'sound', evType);
                                }}
                              />
                            </label>
                            {settings.customSounds?.[evType] && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...settings.customSounds };
                                  delete next[evType];
                                  void saveSettingsPatch({ customSounds: next });
                                }}
                                className="rounded px-2 py-1 text-rose-300 hover:bg-rose-500/15"
                              >
                                {t.eventsAudio.resetSound}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-800 pt-4">
                    <div className="mb-2.5 text-xs font-extrabold text-amber-300">
                      {isAr
                        ? 'معاينة أصوات التاج الملكي والهدايا الافتراضية'
                        : 'Royal Crown & Virtual Gift Sound Previews'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          playSynthCelebrationSound('super_sticker', 'medium', settings.masterVolume, 'coffee')
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-700/50 bg-amber-950/50 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-900/60"
                      >
                        <Coffee className="h-3.5 w-3.5 text-amber-400" />
                        <span>{isAr ? 'صوت القهوة' : 'Coffee Sound'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playSynthCelebrationSound('super_sticker', 'medium', settings.masterVolume, 'gem')
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                      >
                        <Gem className="h-3.5 w-3.5 text-cyan-300" />
                        <span>{isAr ? 'صوت الجوهرة' : 'Gem Shimmer'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playSynthCelebrationSound('super_sticker', 'large', settings.masterVolume, 'crown')
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-yellow-400/45 bg-yellow-500/15 px-3 py-1.5 text-xs font-bold text-yellow-200 hover:bg-yellow-500/25"
                      >
                        <Crown className="h-3.5 w-3.5 text-yellow-300" />
                        <span>{isAr ? 'فانفار التاج الملكي' : 'Royal Crown Fanfare'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playSynthCelebrationSound('super_chat', 'large', settings.masterVolume, 'rocket')
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        <Rocket className="h-3.5 w-3.5 text-rose-300" />
                        <span>{isAr ? 'صوت الصاروخ' : 'Rocket Launch'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5.5: VISUAL LAYOUT EDITOR */}
          {activeTab === 'layoutEditor' && (
            <VisualLayoutEditor
              settings={settings}
              obsSync={status?.obsSync}
              lang={lang}
              onSaveLayout={async (updatedLayouts, customPresets, globalPatch) => {
                const saved = await saveSettingsPatch({
                  ...(globalPatch || {}),
                  visualLayoutConfigs: updatedLayouts,
                  ...(customPresets !== undefined ? { customSavedPresets: customPresets } : {}),
                });
                if (!saved) throw new Error('Failed to persist visual layout settings');
              }}
              onTriggerTestEvent={(evType) => void triggerTestEvent(evType)}
            />
          )}
          {activeTab === 'chatEditor' && (
            <ChatEditorPanel messages={chatMessages} overlayToken={'overlayToken' in settings ? settings.overlayToken : ''} />
          )}

          {activeTab === 'obsUrls' && (
            <ObsGuidesPanel
              language={lang}
              overlayToken={'overlayToken' in settings ? settings.overlayToken : ''}
              onRegenerateToken={async () => {
                const res = await fetch('/api/settings/regenerate-token', {
                  method: 'POST',
                  credentials: 'include',
                });
                if (res.ok) {
                  setSettings((await res.json()) as AppSettings);
                }
              }}
            />
          )}

          {/* TAB 7: REAL EVENT HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                <h2 className="text-xl font-extrabold text-white">{t.history.title}</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder={t.history.searchPlaceholder}
                      className="w-64 rounded-lg border border-slate-700 bg-slate-900 py-2 ps-9 pe-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <select
                    value={historyTypeFilter}
                    onChange={(e) =>
                      setHistoryTypeFilter(e.target.value as DonationEventType | 'all')
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="all">{t.history.allTypes}</option>
                    {allEventTypes.map((evType) => (
                      <option key={evType} value={evType}>
                        {EVENT_LABELS[lang][evType]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-bold text-slate-400">
                      <th className="px-4 py-3 text-start">{t.leaderboard.supporter}</th>
                      <th className="px-4 py-3 text-start">{isAr ? 'نوع الحدث' : 'Event Type'}</th>
                      <th className="px-4 py-3 text-start">{isAr ? 'المبلغ / المستوى' : 'Amount'}</th>
                      <th className="px-4 py-3 text-start">{isAr ? 'الرسالة' : 'Message'}</th>
                      <th className="px-4 py-3 text-start">{isAr ? 'التاريخ والوقت' : 'Date & Time'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {historyLoading ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">
                          {isAr ? 'جاري التحميل...' : 'Loading...'}
                        </td>
                      </tr>
                    ) : historyEvents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                          {t.history.empty}
                        </td>
                      </tr>
                    ) : (
                      historyEvents.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-bold text-white">{ev.supporterName}</td>
                          <td className="px-4 py-3 text-xs font-semibold text-sky-300">
                            {EVENT_LABELS[lang][ev.eventType]}
                          </td>
                          <td className="font-mono-num px-4 py-3 font-extrabold text-amber-300">
                            {ev.amountDisplay}
                          </td>
                          <td className="max-w-xs truncate px-4 py-3 text-slate-300">
                            {ev.message || '—'}
                          </td>
                          <td className="font-mono-num px-4 py-3 text-xs text-slate-400">
                            {new Date(ev.publishedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
