import { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Flame, Gift, Trophy } from 'lucide-react';
import { CelebrationOverlay } from '../components/CelebrationOverlay.tsx';
import { DonorBattleBar } from '../components/DonorBattleBar.tsx';
import { useRealtimeEvents } from '../hooks/useRealtimeEvents.ts';
import { EVENT_LABELS, UI_TEXT } from '../i18n/translations.ts';
import type { DonationEvent, LeaderboardMode, SupporterRecord } from '../types/donation.ts';

export type OverlayKind =
  | 'alerts'
  | 'leaderboard'
  | 'latest-supporter'
  | 'top-donors'
  | 'full-screen-celebration'
  | 'donor-battle';

interface OverlayViewProps {
  kind: OverlayKind;
}

function formatCurrencyTotals(totals: Record<string, number>): string {
  const entries = Object.entries(totals);
  if (entries.length === 0) return '0';
  return entries.map(([cur, amt]) => `${amt.toLocaleString('en-US')} ${cur}`).join(' · ');
}

export function OverlayView({ kind }: OverlayViewProps) {
  const searchParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = searchParams.get('token') || '';
  const modeParam = searchParams.get('mode');
  // When OBS uses a Browser Source sized exactly to the target news panel,
  // fit=1 makes the alert occupy that entire Browser Source viewport.
  const lbMode: LeaderboardMode =
    modeParam === 'all_time' || modeParam === 'monthly' ? modeParam : 'stream';

  const [queue, setQueue] = useState<DonationEvent[]>([]);
  const [activeEvent, setActiveEvent] = useState<DonationEvent | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('obs-overlay-root');
    document.body.classList.add('obs-overlay-root');
    return () => {
      document.documentElement.classList.remove('obs-overlay-root');
      document.body.classList.remove('obs-overlay-root');
    };
  }, []);

  const handleDonation = useCallback((ev: DonationEvent) => {
    if (kind !== 'alerts' && kind !== 'full-screen-celebration') return;
    setQueue((prev) => {
      if (prev.some((item) => item.id === ev.id)) return prev;
      return [...prev, ev];
    });
  }, [kind]);

  const handleClear = useCallback(() => {
    setQueue([]);
    setActiveEvent(null);
  }, []);

  const { settings, leaderboard, donorBattle, authError } = useRealtimeEvents({
    role: 'overlay',
    token,
    leaderboardMode: lbMode,
    onDonationEvent: handleDonation,
    onClearAlerts: handleClear,
  });

  useEffect(() => {
    if (settings && !activeEvent && queue.length > 0) {
      const [next, ...rest] = queue;
      setActiveEvent(next ?? null);
      setQueue(rest);
    }
  }, [settings, activeEvent, queue]);

  // Safety watchdog so background throttling in OBS/browser can never leave an alert stuck forever
  const activeEventId = activeEvent?.id ?? null;
  const activeEventType = activeEvent?.eventType ?? null;
  const activeBaseDuration = activeEventType
    ? settings?.perEventTypeConfigs?.[activeEventType]?.durationMs || settings?.animationDurationMs || 6500
    : 6500;
  useEffect(() => {
    if (!activeEventId) return;
    const guardMs = Math.max(20000, activeBaseDuration + 10000);
    const guardTimer = window.setTimeout(() => {
      setActiveEvent((curr) => (curr?.id === activeEventId ? null : curr));
    }, guardMs);
    return () => window.clearTimeout(guardTimer);
  }, [activeEventId, activeBaseDuration]);

  if (authError) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="rounded-xl border border-rose-500/40 bg-slate-950/85 px-5 py-3 text-sm font-semibold text-rose-200">
          OBS Overlay: {authError}
        </div>
      </div>
    );
  }

  if (!settings) {
    return null;
  }

  const lang = settings.language;
  const isAr = lang === 'ar';

  if (kind === 'alerts' || kind === 'full-screen-celebration') {
    return (
      <div dir={isAr ? 'rtl' : 'ltr'} className="relative h-screen w-screen overflow-hidden bg-transparent">
        <CelebrationOverlay
          event={activeEvent}
          settings={settings}
          fullScreen={kind === 'full-screen-celebration'}
          fitToViewport={kind === 'alerts' && searchParams.get('fit') === '1'}
          onComplete={() => setActiveEvent(null)}
        />
      </div>
    );
  }

  if (kind === 'latest-supporter') {
    const latest = leaderboard?.latestSupporter;
    // Keep the OBS Browser Source fully transparent until a real supporter exists.
    if (!latest) return null;
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="flex min-h-screen w-screen items-end justify-start p-4 sm:p-6 bg-transparent"
      >
        <div
          className="w-full max-w-md rounded-2xl border bg-slate-950/88 p-4 backdrop-blur-md shadow-2xl"
          style={{ borderColor: `${settings.primaryColor}66` }}
        >
          <div className="flex items-center justify-between gap-3 text-xs font-semibold text-amber-300">
            <span className="flex items-center gap-1.5">
              <Crown className="float-slow h-4 w-4 text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.75)]" />
              {UI_TEXT[lang].leaderboard.latestSupporter}
            </span>
            {latest && (
              <span className="flex items-center gap-1.5 text-slate-300">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                {latest.virtualGiftLabel || EVENT_LABELS[lang][latest.eventType]}
              </span>
            )}
          </div>
          {latest ? (
            <div className="mt-2 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 truncate text-xl font-extrabold text-white">
                  <Crown className="h-5 w-5 shrink-0 text-amber-400" />
                  <span className="truncate">{latest.supporterName}</span>
                </div>
                {latest.message && (
                  <p className="mt-0.5 truncate text-xs text-slate-300">{latest.message}</p>
                )}
              </div>
              <div
                className="font-mono-num shrink-0 rounded-xl px-3.5 py-1.5 text-base font-extrabold text-slate-950"
                style={{
                  background: `linear-gradient(135deg, ${settings.primaryColor}, ${settings.secondaryColor})`,
                }}
              >
                {latest.amountDisplay}
              </div>
            </div>
          ) : (
            <div className="mt-2 text-sm text-slate-400">
              {isAr ? 'في انتظار أول داعم حقيقي في البث...' : 'Waiting for first real supporter...'}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (kind === 'top-donors') {
    const top3: SupporterRecord[] = leaderboard?.top10.slice(0, 3) ?? [];
    const rankColors = ['#F59E0B', '#CBD5E1', '#F97316'];
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="flex min-h-screen w-screen items-start justify-center p-4 sm:p-6 bg-transparent"
      >
        <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-slate-950/88 p-5 backdrop-blur-md shadow-2xl">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-base font-extrabold text-white">
              <Trophy className="h-5 w-5 text-amber-400" />
              <span>{isAr ? 'أكبر الداعمين' : 'Top Donors'}</span>
            </div>
            <div className="font-mono-num text-sm font-bold text-sky-300">
              {leaderboard ? formatCurrencyTotals(leaderboard.streamTotalsByCurrency) : '0'}
            </div>
          </div>

          {top3.length === 0 ? (
            <div className="py-4 text-center text-sm text-slate-400">
              {UI_TEXT[lang].leaderboard.empty}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {top3.map((sup, idx) => (
                <div
                  key={sup.channelId}
                  className={`rounded-xl border p-3.5 text-center ${
                    idx === 0
                      ? 'bg-amber-500/10 shadow-[0_0_24px_rgba(245,158,11,0.22)]'
                      : 'bg-white/5'
                  }`}
                  style={{ borderColor: `${rankColors[idx] ?? '#F59E0B'}${idx === 0 ? 'AA' : '66'}` }}
                >
                  <div
                    className="font-mono-num mx-auto mb-1.5 flex h-7 w-7 items-center justify-center rounded-full text-xs font-black text-slate-950"
                    style={{ backgroundColor: rankColors[idx] }}
                  >
                    {idx === 0 ? <Crown className="h-4 w-4 text-slate-950" /> : `#${idx + 1}`}
                  </div>
                  <div className="truncate text-base font-extrabold text-white">
                    {sup.displayName}
                  </div>
                  <div className="font-mono-num mt-1 text-sm font-bold text-amber-300">
                    {formatCurrencyTotals(sup.totalsByCurrency) || `${sup.eventCount}x`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (kind === 'donor-battle') {
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="flex min-h-screen w-screen items-center justify-center p-4 sm:p-6 bg-transparent"
      >
        {donorBattle?.active ? (
          <DonorBattleBar battle={donorBattle} settings={settings} />
        ) : (
          <div className="rounded-2xl border border-white/10 bg-slate-950/75 px-5 py-3 text-sm font-bold text-slate-300 backdrop-blur-md">
            {isAr
              ? 'DONOR BATTLE: في انتظار تنافس داعمَين على المركز الأول...'
              : 'DONOR BATTLE: Waiting for two contenders to compete for #1...'}
          </div>
        )}
      </div>
    );
  }

  // Full Leaderboard Overlay (/overlay/leaderboard)
  const top10 = leaderboard?.top10 ?? [];
  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="flex min-h-screen w-screen items-center justify-center p-4 sm:p-8 bg-transparent"
    >
      <div className="w-full max-w-2xl space-y-4">
        {donorBattle?.active && (
          <DonorBattleBar battle={donorBattle} settings={settings} compact={true} />
        )}
        <div className="rounded-3xl border border-white/15 bg-slate-950/90 p-6 backdrop-blur-md shadow-2xl">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <Crown className="h-6 w-6 text-amber-400" />
              <h1 className="text-xl font-black text-white">
                {UI_TEXT[lang].leaderboard.title}
              </h1>
            </div>
            <div className="font-mono-num text-sm font-bold text-amber-300">
              {UI_TEXT[lang].leaderboard.streamTotal}:{' '}
              {leaderboard ? formatCurrencyTotals(leaderboard.streamTotalsByCurrency) : '0'}
            </div>
          </div>

        {top10.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            {UI_TEXT[lang].leaderboard.empty}
          </div>
        ) : (
          <div className="space-y-2">
            {top10.map((sup, idx) => (
              <div
                key={sup.channelId}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                      idx === 0
                        ? 'bg-amber-400 text-slate-950'
                        : idx === 1
                          ? 'bg-slate-300 text-slate-950'
                          : idx === 2
                            ? 'bg-orange-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-base font-bold text-white">
                    {idx === 0 && <Crown className="h-4 w-4 shrink-0 text-amber-400" />}
                    <span className="truncate">{sup.displayName}</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <span className="font-mono-num text-xs text-slate-400">
                    {sup.eventCount}×
                  </span>
                  <span className="font-mono-num text-sm font-extrabold text-amber-300">
                    {formatCurrencyTotals(sup.totalsByCurrency) || (
                      <Gift className="inline h-4 w-4 text-sky-400" />
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
