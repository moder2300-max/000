import { useEffect, useMemo, useState } from 'react';
import { Crown, Gift, Sparkles, Sticker, Zap } from 'lucide-react';
import { EVENT_LABELS } from '../i18n/translations.ts';
import type { DonationEvent, PublicAppSettings } from '../types/donation.ts';
import { playCelebrationAudio } from '../utils/audioEngine.ts';
import { ParticleCanvas } from './ParticleCanvas.tsx';
import partyCrownEmblem from '../assets/images/party_crown_emblem_1796997408061.jpg';
import giftChestEmblem from '../assets/images/gift_chest_emblem_1796997408727.jpg';

interface CelebrationOverlayProps {
  event: DonationEvent | null;
  settings: PublicAppSettings;
  fullScreen?: boolean;
  /** Fill the entire OBS Browser Source viewport (use with /overlay/alerts?fit=1). */
  fitToViewport?: boolean;
  previewMode?: boolean;
  onComplete?: () => void;
}

export function CelebrationOverlay({
  event,
  settings,
  fullScreen = false,
  fitToViewport = false,
  previewMode = false,
  onComplete,
}: CelebrationOverlayProps) {
  const [phase, setPhase] = useState<'idle' | 'entering' | 'exiting'>('idle');
  const [imgFallback, setImgFallback] = useState(false);

  useEffect(() => {
    setImgFallback(false);
    if (!event) {
      setPhase('idle');
      return;
    }

    setPhase('entering');

    if (!previewMode || settings.soundEnabled) {
      void playCelebrationAudio(event, settings);
    }

    const totalDuration =
      event.intensity === 'large'
        ? Math.max(settings.animationDurationMs, 7500)
        : event.intensity === 'small'
          ? Math.max(3800, Math.round(settings.animationDurationMs * 0.72))
          : settings.animationDurationMs;

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, Math.max(1500, totalDuration - 500));

    const doneTimer = window.setTimeout(() => {
      setPhase('idle');
      onComplete?.();
    }, totalDuration);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [event?.id]);

  const palette = useMemo(() => {
    if (!event) return [settings.primaryColor, settings.secondaryColor, settings.accentColor];
    if (event.eventType === 'new_member' || event.eventType === 'member_milestone') {
      return ['#A855F7', '#F59E0B', '#E879F9', '#FDE047'];
    }
    if (event.eventType === 'gift_membership') {
      return ['#38BDF8', '#F59E0B', '#22D3EE', '#F97316'];
    }
    if (event.eventType === 'super_sticker') {
      return ['#F97316', '#38BDF8', '#FACC15', '#EC4899'];
    }
    return [settings.primaryColor, settings.secondaryColor, settings.accentColor, '#F97316'];
  }, [event, settings.primaryColor, settings.secondaryColor, settings.accentColor]);

  if (!event || phase === 'idle') return null;

  const isArabic = settings.language === 'ar';
  const eventConfig = settings.perEventTypeConfigs?.[event.eventType];
  const eventTextColor = eventConfig?.textColor || '#FFFFFF';
  const eventFontFamily = eventConfig?.fontFamily || settings.fontFamily;
  const eventTitle = eventConfig?.title?.trim() || (settings.customBannerTitle?.trim()
    ? `${settings.customBannerTitle.trim()} · ${EVENT_LABELS[settings.language][event.eventType]}`
    : EVENT_LABELS[settings.language][event.eventType]);
  const isLargeOrFull = fullScreen || event.intensity === 'large';
  const isSmall = !fullScreen && event.intensity === 'small';
  const fontStack =
    eventFontFamily === 'Outfit'
      ? '"Outfit", "Segoe UI", system-ui, sans-serif'
      : eventFontFamily === 'Rubik'
        ? '"Rubik", "Segoe UI", "Tahoma", system-ui, sans-serif'
        : eventFontFamily === 'Cairo'
          ? '"Cairo", "Segoe UI", "Tahoma", system-ui, sans-serif'
          : eventFontFamily === 'Tajawal'
            ? '"Tajawal", "Segoe UI", "Tahoma", system-ui, sans-serif'
            : '"Alexandria", "Cairo", "Segoe UI", "Tahoma", system-ui, sans-serif';

  const emblemSrc =
    event.eventType === 'new_member' || event.eventType === 'member_milestone'
      ? partyCrownEmblem
      : event.eventType === 'gift_membership'
        ? giftChestEmblem
        : null;

  const enterClass = settings.animationsEnabled ? `enter-${event.animationStyle}` : '';
  const wrapperClass = phase === 'exiting' ? 'exit-celebration' : enterClass;

  // Retrieve event-specific or default visual layout config
  const isVipLarge = event.intensity === 'large' && settings.visualLayoutConfigs?.['large_vip'];
  const layoutConfig = isVipLarge
    ? settings.visualLayoutConfigs['large_vip']
    : settings.visualLayoutConfigs?.[event.eventType] || settings.visualLayoutConfigs?.['default'];

  // Event card background is independently configurable; layout background remains the fallback.
  const panelBg = eventConfig?.backgroundColor || layoutConfig?.panelBackground || '#101323';
  const borderAnimType = layoutConfig?.borderAnimation || 'pulse';
  const glowMult = (layoutConfig?.glowIntensity ?? 85) / 100;
  // Every saved visual preset (including the full-screen-sized VIP preset) must
  // use its real canvas coordinates. The dedicated fullScreen overlay route is
  // the only mode that intentionally ignores editor coordinates.
  const isCustomPosition = !fullScreen && !fitToViewport && Boolean(layoutConfig?.layers?.panel);

  const canvasW = layoutConfig?.canvasWidth || 1920;
  const canvasH = layoutConfig?.canvasHeight || 1080;
  const panelLayer = layoutConfig?.layers?.panel;

  // Outer container is 100% transparent in OBS overlay so camera/screen content is never dimmed
  const outerBackdropClass = previewMode
    ? 'bg-slate-950/40'
    : fullScreen
      ? 'bg-slate-950/60'
      : 'bg-transparent';

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      style={{
        fontFamily: fontStack,
        ['--neon-glow-primary' as string]: palette[0],
        ['--neon-glow-secondary' as string]: palette[1],
        ['--neon-glow-accent' as string]: palette[2] || palette[0],
        ['--neon-border-color' as string]: layoutConfig?.panelBorderColor || palette[0],
        ['--neon-border-color-alt' as string]: palette[1] || '#A855F7',
        ['--obs-panel-bg' as string]: panelBg,
      }}
      className={`${
        previewMode ? 'absolute' : 'fixed'
      } inset-0 z-50 pointer-events-none transition-colors duration-500 ${outerBackdropClass} ${
        isCustomPosition || fitToViewport ? '' : 'flex items-center justify-center p-4 sm:p-8'
      }`}
    >
      {/* Background radial glow */}
      {settings.backgroundEffect !== 'minimal' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500"
            style={{
              width: isLargeOrFull ? 'min(85vw, 900px)' : 'min(70vw, 560px)',
              height: isLargeOrFull ? 'min(65vh, 620px)' : 'min(45vh, 380px)',
              background: `radial-gradient(circle, ${palette[0]}${Math.round(44 * glowMult).toString(16).padStart(2, '0')} 0%, ${palette[1]}${Math.round(28 * glowMult).toString(16).padStart(2, '0')} 45%, transparent 72%)`,
              opacity: phase === 'exiting' ? 0 : 1,
            }}
          />
        </div>
      )}

      {/* Lightweight Particle Canvas */}
      {settings.animationsEnabled && settings.backgroundEffect !== 'minimal' && (
        <ParticleCanvas
          activeKey={event.id}
          intensity={fullScreen ? 'large' : event.intensity}
          styleId={event.animationStyle}
          colors={palette}
        />
      )}

      {/* Main Celebration Panel Card */}
      <div
        className={`pointer-events-auto z-10 ${wrapperClass} ${
          fitToViewport
            ? 'absolute inset-0 h-full w-full'
            : isCustomPosition
              ? 'absolute'
              : `relative w-full ${isSmall ? 'max-w-xl' : isLargeOrFull ? 'max-w-4xl' : 'max-w-2xl'}`
        }`}
        style={
          fitToViewport
            ? {
                left: 0,
                top: 0,
                width: '100%',
                height: '100%',
                maxWidth: 'none',
                boxSizing: 'border-box',
              }
            : isCustomPosition && panelLayer
              ? {
                left: `${(panelLayer.x / canvasW) * 100}%`,
                top: `${(panelLayer.y / canvasH) * 100}%`,
                width: `${(panelLayer.width / canvasW) * 100}%`,
                height: `${(panelLayer.height / canvasH) * 100}%`,
                maxWidth: 'none',
                boxSizing: 'border-box',
              }
            : undefined
        }
      >
        <div
          className={`obs-panel-solid-opaque relative h-full w-full min-w-0 overflow-hidden rounded-3xl border text-center shadow-2xl ${
            isCustomPosition || fitToViewport ? 'h-full min-h-0 flex flex-col justify-center' : ''
          } ${
            borderAnimType === 'flow'
              ? 'neon-border-flow'
              : borderAnimType === 'pulse'
                ? 'neon-border-pulse'
                : ''
          } ${settings.dynamicColors ? 'animate-hue-flow' : ''}`}
          style={{
            backgroundColor: panelBg,
            borderColor: layoutConfig?.panelBorderColor || `${palette[0]}`,
            boxShadow: `0 0 ${Math.round(45 * glowMult)}px ${palette[0]}88, 0 0 ${Math.round(75 * glowMult)}px ${palette[1]}55, 0 24px 60px rgba(0,0,0,0.95)`,
            padding: fitToViewport
              ? 'clamp(18px, 3.2vmin, 56px)'
              : isSmall
                ? 'clamp(10px, 1.5vw, 24px)'
                : 'clamp(12px, 2.2vw, 42px) clamp(14px, 2.8vw, 52px)',
            boxSizing: 'border-box',
          }}
        >
          {/* Shimmer sweep */}
          {settings.animationsEnabled && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden opacity-25"
            >
              <div
                className="shimmer-sweep absolute inset-y-0 w-1/3"
                style={{
                  background: `linear-gradient(90deg, transparent, ${palette[0]}66, transparent)`,
                }}
              />
            </div>
          )}

          {/* Custom channel logo or Event Emblem */}
          <div className="relative mx-auto mb-4 flex items-center justify-center gap-4">
            {settings.customLogoUrl && (
              <img
                src={settings.customLogoUrl}
                alt="Channel Logo"
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-2xl border border-white/20 object-cover shadow-lg"
              />
            )}

            {emblemSrc && !imgFallback ? (
              <div className={`float-slow relative ${fitToViewport ? 'h-[clamp(56px,12vmin,150px)] w-[clamp(56px,12vmin,150px)]' : 'h-24 w-24'} overflow-hidden rounded-2xl border-2 border-amber-400 bg-[#161B30] shadow-lg`}>
                <img
                  src={emblemSrc}
                  alt={eventTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFallback(true)}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div
                className={`float-slow flex ${fitToViewport ? 'h-[clamp(48px,10vmin,120px)] w-[clamp(48px,10vmin,120px)]' : 'h-20 w-20'} items-center justify-center rounded-2xl border-2 shadow-lg`}
                style={{
                  borderColor: palette[0],
                  backgroundColor: '#161B30',
                  boxShadow: `0 0 24px ${palette[0]}66`,
                }}
              >
                {event.eventType === 'new_member' || event.eventType === 'member_milestone' ? (
                  <Crown className="h-10 w-10 text-amber-400 drop-shadow" />
                ) : event.eventType === 'gift_membership' ? (
                  <Gift className="h-10 w-10 text-sky-400 drop-shadow" />
                ) : event.eventType === 'super_sticker' ? (
                  <Sticker className="h-10 w-10 text-orange-400 drop-shadow" />
                ) : (
                  <Zap className="h-10 w-10 text-amber-400 drop-shadow" />
                )}
              </div>
            )}

            {/* Multiple animated gift boxes for Gift Membership */}
            {event.eventType === 'gift_membership' && (
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {Array.from({ length: Math.min(event.giftCount || 3, 5) }).map((_, idx) => (
                  <div
                    key={idx}
                    className="float-slow flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400 bg-[#161B30] shadow"
                    style={{ animationDelay: `${idx * 140}ms` }}
                  >
                    <Gift className="h-4 w-4 text-sky-300" />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Animated Event Title with Neon Sparkles */}
          <div className="mb-2 flex items-center justify-center gap-2">
            <Sparkles className="h-4 w-4" style={{ color: palette[0] }} />
            <span
              className={`${fitToViewport ? 'text-[clamp(16px,2.4vmin,30px)]' : 'text-sm sm:text-base'} font-extrabold tracking-wide drop-shadow-[0_0_8px_currentColor]`}
              style={{ color: eventTextColor }}
            >
              {eventTitle}
            </span>
            <Sparkles className="h-4 w-4" style={{ color: palette[0] }} />
          </div>

          {/* VIP Supporter Identity: avatar, animated crown and a celebratory title */}
          <div className="supporter-royal-entry mx-auto mt-3 flex w-fit max-w-full flex-col items-center gap-2">
            <div
              className="supporter-crown-badge inline-flex items-center gap-2 rounded-full border px-5 py-2 font-black shadow-2xl"
              style={{
                color: '#fff7d6',
                borderColor: `${palette[0]}cc`,
                background: `linear-gradient(110deg, ${palette[0]}ee, ${palette[1]}ee, #7c2d12ee)`,
                boxShadow: `0 0 24px ${palette[0]}99, inset 0 1px 0 #ffffff88`,
                fontSize: fitToViewport ? 'clamp(13px, 2vmin, 22px)' : '14px',
              }}
            >
              <Crown className="h-5 w-5 text-yellow-200 drop-shadow" />
              <span>
                {event.eventType === 'gift_membership'
                  ? (isArabic ? 'ملك الهدايا' : 'GIFT KING')
                  : event.eventType === 'new_member' || event.eventType === 'member_milestone'
                    ? (isArabic ? 'نجم العائلة' : 'CHANNEL STAR')
                    : (isArabic ? 'ملك الدعم' : 'SUPPORT KING')}
              </span>
              <Sparkles className="h-4 w-4 text-yellow-100" />
            </div>

            <div className="supporter-avatar-ring relative flex items-center justify-center rounded-full p-1.5"
              style={{
                background: `conic-gradient(from 0deg, ${palette[0]}, #fff2a8, ${palette[1]}, ${palette[2] || palette[0]}, ${palette[0]})`,
                boxShadow: `0 0 28px ${palette[0]}bb, 0 0 58px ${palette[1]}66`,
                width: fitToViewport ? 'clamp(76px, 13vmin, 150px)' : 'clamp(76px, 10vw, 116px)',
                height: fitToViewport ? 'clamp(76px, 13vmin, 150px)' : 'clamp(76px, 10vw, 116px)',
              }}
            >
              {event.supporterAvatar ? (
                <img
                  src={event.supporterAvatar}
                  alt={event.supporterName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full rounded-full border-4 border-[#171326] object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-full border-4 border-[#171326] bg-slate-900">
                  <Crown className="h-1/2 w-1/2 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,.9)]" />
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#171326] bg-gradient-to-br from-amber-200 to-amber-600 shadow-xl">
                <Crown className="h-5 w-5 text-amber-950" />
              </span>
            </div>

            <h2
              className="supporter-name-shine mx-auto max-w-full whitespace-normal break-words px-3 text-center font-black leading-tight"
              style={{
                color: eventTextColor,
                fontSize: fitToViewport
                  ? `clamp(28px, 6vmin, ${Math.max(48, settings.donorNameSize)}px)`
                  : `clamp(1.85rem, 4.5vw, ${
                      isSmall ? Math.max(32, settings.donorNameSize - 12) : settings.donorNameSize
                    }px)`,
                textShadow: `0 0 20px ${palette[0]}cc, 0 0 40px ${palette[1]}88`,
              }}
            >
              {event.supporterName}
            </h2>
          </div>

          {/* Glowing Solid Amount Badge with Neon Edge */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <div
              className={`font-mono-num inline-flex items-center gap-2 rounded-2xl border px-6 py-2.5 font-extrabold text-slate-950 shadow-2xl ${
                settings.dynamicColors ? 'animate-prism-bg' : ''
              }`}
              style={{
                fontSize: fitToViewport
                  ? `clamp(22px, 4vmin, ${Math.max(34, settings.amountSize)}px)`
                  : `clamp(1.15rem, 2.8vw, ${
                      isSmall ? Math.max(22, settings.amountSize - 8) : settings.amountSize
                    }px)`,
                borderColor: '#FFFFFF99',
                backgroundImage: `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2] || palette[0]}, ${palette[0]})`,
                boxShadow: `0 0 35px ${palette[0]}aa, 0 0 15px #FFFFFF88`,
              }}
            >
              {event.amountDisplay}
            </div>
          </div>

          {/* Super Sticker API Metadata Card */}
          {event.eventType === 'super_sticker' && (event.stickerUrl || event.stickerAltText) && (
            <div className="obs-subbox-solid-opaque mx-auto mt-4 flex w-fit items-center gap-3 rounded-2xl border px-4 py-2.5 shadow-md">
              {event.stickerUrl ? (
                <img
                  src={event.stickerUrl}
                  alt={event.stickerAltText || 'Super Sticker'}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-xl object-contain"
                />
              ) : (
                <Sticker className="h-8 w-8 text-orange-400" />
              )}
              <div className="text-start">
                <div className="text-sm font-bold text-orange-200">
                  {event.stickerAltText || 'YouTube Super Sticker'}
                </div>
                {event.stickerId && (
                  <div className="font-mono-num text-xs text-orange-300/80">
                    ID: {event.stickerId}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Gift Recipients when provided */}
          {event.eventType === 'gift_membership' &&
            event.recipientNames &&
            event.recipientNames.length > 0 && (
              <div className="mx-auto mt-4 text-sm font-semibold text-sky-200">
                {isArabic ? 'المستفيدون: ' : 'Recipients: '}
                {event.recipientNames.join(' · ')}
              </div>
            )}

          {/* Donor Message Panel — 100% Solid Dark Subbox */}
          {(event.message || settings.customSupportMessage?.trim()) && (
            <div className={`obs-subbox-solid-opaque mx-auto mt-5 ${fitToViewport ? 'w-full max-w-none' : 'max-w-2xl'} rounded-2xl border px-6 py-4 shadow-lg space-y-2`}>
              {event.message && (
                <p className={`font-bold leading-relaxed whitespace-normal break-words ${fitToViewport ? 'text-[clamp(22px,3.4vmin,44px)]' : 'text-xl sm:text-2xl'}`}>
                  <span style={{ color: eventTextColor }}>{event.message}</span>
                </p>
              )}
              {settings.customSupportMessage?.trim() && (
                <p
                  className="text-lg sm:text-xl font-extrabold leading-relaxed drop-shadow-[0_0_8px_currentColor]"
                  style={{ color: eventTextColor }}
                >
                  {settings.customSupportMessage.trim()}
                </p>
              )}
            </div>
          )}

          {/* Subtle test indicator ONLY in dashboard preview or when isTest */}
          {event.isTest && previewMode && (
            <div className="mt-4 text-xs font-medium text-slate-400">
              {isArabic
                ? 'معاينة اختبارية · لا يتم احتسابها في الإحصائيات'
                : 'Test Preview · Excluded from real statistics'}
            </div>
          )}
        </div>
      </div>
      <style>{`
        .supporter-royal-entry{animation:supporterRoyalIn .75s cubic-bezier(.18,.9,.28,1.2) both}
        .supporter-crown-badge{animation:crownPulse 2.2s ease-in-out infinite}
        .supporter-avatar-ring{animation:avatarOrbit 8s linear infinite}
        .supporter-name-shine{animation:nameGlow 2.6s ease-in-out infinite alternate}
        @keyframes supporterRoyalIn{0%{opacity:0;transform:translateY(28px) scale(.72)}70%{opacity:1;transform:translateY(-4px) scale(1.04)}100%{opacity:1;transform:translateY(0) scale(1)}}
        @keyframes crownPulse{0%,100%{filter:brightness(1);transform:translateY(0)}50%{filter:brightness(1.22);transform:translateY(-3px)}}
        @keyframes avatarOrbit{from{filter:hue-rotate(0deg)}to{filter:hue-rotate(360deg)}}
        @keyframes nameGlow{from{text-shadow:0 0 12px ${palette[0]}99,0 0 24px ${palette[1]}55}to{text-shadow:0 0 22px ${palette[0]}ee,0 0 44px ${palette[1]}aa}}
      `}</style>
    </div>
  );
}
