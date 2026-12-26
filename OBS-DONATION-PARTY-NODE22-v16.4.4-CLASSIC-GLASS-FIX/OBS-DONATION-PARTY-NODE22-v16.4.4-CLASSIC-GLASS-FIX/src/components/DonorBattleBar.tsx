import { useEffect, useState } from 'react';
import { Crown, Flame, Swords } from 'lucide-react';
import type { DonorBattleState, PublicAppSettings } from '../types/donation.ts';

interface DonorBattleBarProps {
  battle: DonorBattleState | null;
  settings: PublicAppSettings;
  compact?: boolean;
}

export function DonorBattleBar({ battle, settings, compact = false }: DonorBattleBarProps) {
  const [crownFlash, setCrownFlash] = useState(false);

  useEffect(() => {
    if (!battle?.crownTransferred) return;
    setCrownFlash(true);
    const timer = window.setTimeout(() => setCrownFlash(false), 3200);
    return () => window.clearTimeout(timer);
  }, [battle?.updatedAt, battle?.crownTransferred]);

  if (!battle || !battle.active || !battle.leader || !battle.challenger) {
    return null;
  }

  const isAr = settings.language === 'ar';
  const leader = battle.leader;
  const challenger = battle.challenger;
  const leaderPct = battle.leaderSharePercent;
  const challengerPct = Math.max(12, 100 - leaderPct);

  const fontStack =
    settings.fontFamily === 'Outfit'
      ? '"Outfit", "Alexandria", sans-serif'
      : settings.fontFamily === 'Rubik'
        ? '"Rubik", "Alexandria", sans-serif'
        : settings.fontFamily === 'Cairo'
          ? '"Cairo", "Alexandria", sans-serif'
          : settings.fontFamily === 'Tajawal'
            ? '"Tajawal", "Alexandria", sans-serif'
            : '"Alexandria", "Cairo", sans-serif';

  const prismColors = settings.dynamicColors
    ? `${settings.primaryColor}, #F97316, ${settings.accentColor}, ${settings.secondaryColor}`
    : `${settings.primaryColor}, ${settings.secondaryColor}`;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      style={{ fontFamily: fontStack }}
      className={`w-full ${compact ? 'max-w-2xl' : 'max-w-4xl'} mx-auto`}
    >
      <div
        className={`relative overflow-hidden rounded-2xl border bg-slate-950/92 shadow-2xl backdrop-blur-md ${
          compact ? 'p-4' : 'p-5 sm:p-6'
        }`}
        style={{
          borderColor: `${settings.primaryColor}88`,
          boxShadow: `0 0 42px ${settings.primaryColor}30, 0 18px 40px rgba(0,0,0,0.65)`,
        }}
      >
        {/* Animated Crown Transfer Banner */}
        {crownFlash && (
          <div
            className="animate-prism-bg mb-3 flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-black text-slate-950 shadow-lg"
            style={{ backgroundImage: `linear-gradient(90deg, ${prismColors})` }}
          >
            <Crown className="h-4 w-4 animate-crown-takeover" />
            <span>
              {isAr
                ? `انتقل تاج المركز الأول إلى ${leader.displayName}!`
                : `CROWN TAKEOVER! ${leader.displayName} takes #1!`}
            </span>
          </div>
        )}

        {/* Header Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-amber-400" />
            <span
              className={`text-sm sm:text-base font-black tracking-wide ${
                settings.dynamicColors ? 'animate-prism-text' : 'text-amber-300'
              }`}
              style={
                settings.dynamicColors
                  ? { backgroundImage: `linear-gradient(90deg, ${prismColors})` }
                  : undefined
              }
            >
              DONOR BATTLE
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-xs font-bold text-slate-300">
              {isAr ? 'منافسة المركز الأول' : 'Race for #1 Crown'}
            </span>
          </div>

          <div className="font-mono-num flex items-center gap-1.5 text-xs font-extrabold text-sky-300">
            <Flame className="h-3.5 w-3.5 text-orange-400" />
            <span>
              {isAr ? 'الفارق: ' : 'Gap: '}
              {battle.gapAmount > 0 ? `${battle.gapAmount} ${battle.gapCurrency}` : isAr ? 'تعادل!' : 'TIED!'}
            </span>
          </div>
        </div>

        {/* Contenders Row */}
        <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          {/* #1 Leader with Animated Crown */}
          <div className="min-w-0 rounded-xl border border-amber-400/50 bg-amber-500/10 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <div
                key={leader.channelId}
                className="animate-crown-takeover flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-slate-950 shadow-md"
              >
                <Crown className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm sm:text-base font-black text-white">
                  {leader.displayName}
                </div>
                <div className="font-mono-num text-xs font-extrabold text-amber-300">
                  {leader.totalAmount > 0
                    ? `${leader.totalAmount.toLocaleString('en-US')} ${leader.currency}`
                    : `${leader.eventCount}×`}
                </div>
              </div>
            </div>
          </div>

          {/* VS Badge */}
          <div
            className="animate-vs-pulse font-mono-num flex h-10 w-10 items-center justify-center rounded-full border border-white/25 text-xs font-black text-slate-950 shadow-lg"
            style={{
              backgroundImage: `linear-gradient(135deg, ${settings.primaryColor}, ${settings.accentColor})`,
            }}
          >
            VS
          </div>

          {/* #2 Challenger */}
          <div className="min-w-0 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3.5 py-2.5 text-end">
            <div className="flex flex-row-reverse items-center gap-2">
              <div className="font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/25 text-xs font-black text-sky-200 border border-sky-400/40">
                #2
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm sm:text-base font-black text-white">
                  {challenger.displayName}
                </div>
                <div className="font-mono-num text-xs font-extrabold text-sky-300">
                  {challenger.totalAmount > 0
                    ? `${challenger.totalAmount.toLocaleString('en-US')} ${challenger.currency}`
                    : `${challenger.eventCount}×`}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Animated Tug-of-War Battle Progress Bar */}
        <div className="relative h-5 w-full overflow-hidden rounded-full border border-white/15 bg-slate-900">
          <div
            className="animate-prism-bg h-full transition-all duration-700 ease-out"
            style={{
              width: `${leaderPct}%`,
              backgroundImage: `linear-gradient(90deg, ${settings.primaryColor}, #F97316, #FACC15, ${settings.primaryColor})`,
            }}
          />
          <div
            className="animate-prism-bg absolute inset-y-0 end-0 h-full transition-all duration-700 ease-out"
            style={{
              width: `${challengerPct}%`,
              backgroundImage: `linear-gradient(90deg, ${settings.accentColor}, ${settings.secondaryColor}, #22D3EE)`,
            }}
          />
          {/* Shimmer sweep over bar */}
          <div
            aria-hidden="true"
            className="shimmer-sweep pointer-events-none absolute inset-y-0 w-1/4 bg-gradient-to-r from-transparent via-white/35 to-transparent"
          />
          <div className="font-mono-num absolute inset-0 flex items-center justify-between px-3 text-[11px] font-black text-slate-950 drop-shadow">
            <span>{leaderPct}%</span>
            <span>{100 - leaderPct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
