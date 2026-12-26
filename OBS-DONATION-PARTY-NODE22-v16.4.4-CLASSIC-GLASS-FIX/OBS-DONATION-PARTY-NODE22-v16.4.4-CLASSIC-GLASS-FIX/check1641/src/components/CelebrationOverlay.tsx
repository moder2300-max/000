import { useEffect, useMemo, useState } from 'react';
import { Crown, Gift, Sparkles, Sticker, Zap } from 'lucide-react';
import { EVENT_LABELS } from '../i18n/translations.ts';
import type { DonationEvent, PublicAppSettings } from '../types/donation.ts';
import { playCelebrationAudio } from '../utils/audioEngine.ts';
import {
  VIRTUAL_GIFT_CATALOG,
  getGiftHonorificTitle,
  resolveEventGiftKind,
  resolveEventRankTier,
} from '../utils/giftClassifier.ts';
import { AnimatedRoyalCrown } from './AnimatedRoyalCrown.tsx';
import { ParticleCanvas } from './ParticleCanvas.tsx';
import { VirtualGiftShowcase } from './VirtualGiftShowcase.tsx';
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

    const eventDuration = settings.perEventTypeConfigs?.[event.eventType]?.durationMs;
    const baseDuration = eventDuration || settings.animationDurationMs;
    const totalDuration =
      event.intensity === 'large'
        ? Math.max(baseDuration, 7500)
        : event.intensity === 'small'
          ? Math.max(4200, Math.round(baseDuration * 0.78))
          : baseDuration;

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

  const giftKind = useMemo(() => (event ? resolveEventGiftKind(event) : null), [event]);
  const rankTier = useMemo(() => (event ? resolveEventRankTier(event) : 'vip'), [event]);

  const palette = useMemo(() => {
    if (!event) return [settings.primaryColor, settings.secondaryColor, settings.accentColor];
    if (giftKind && VIRTUAL_GIFT_CATALOG[giftKind]) {
      return VIRTUAL_GIFT_CATALOG[giftKind].palette;
    }
    if (event.eventType === 'new_member' || event.eventType === 'member_milestone') {
      return ['#A855F7', '#F59E0B', '#E879F9', '#FDE047'];
    }
    if (event.eventType === 'gift_membership') {
      return ['#38BDF8', '#F59E0B', '#22D3EE', '#F97316'];
    }
    if (event.eventType === 'super_sticker') {
      return ['#FBBF24', '#38BDF8', '#A855F7', '#F97316'];
    }
    return [settings.primaryColor, settings.secondaryColor, settings.accentColor, '#F97316'];
  }, [event, giftKind, settings.primaryColor, settings.secondaryColor, settings.accentColor]);

  if (!event || phase === 'idle') return null;

  const isArabic = settings.language === 'ar';
  const eventConfig = settings.perEventTypeConfigs?.[event.eventType];
  const eventTextColor = eventConfig?.textColor || '#FFFFFF';
  const eventFontFamily = eventConfig?.fontFamily || settings.fontFamily;
  const eventTitle =
    eventConfig?.title?.trim() ||
    (settings.customBannerTitle?.trim()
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

  const showAnimatedCrown = settings.animatedCrownEnabled !== false;
  const showVirtualGiftStage =
    settings.virtualGiftsShowcaseEnabled !== false &&
    (event.eventType === 'super_sticker' || giftKind !== null);
  const showEncouragementStrip = settings.encouragementBannerEnabled !== false;

  const honorificTitle = getGiftHonorificTitle(
    giftKind,
    event.eventType,
    rankTier,
    settings.language,
  );

  const encouragementText =
    settings.customEncouragementMessage?.trim()
      ? settings.customEncouragementMessage.trim().replace(/\{name\}/g, event.supporterName)
      : isArabic
        ? `تاج التقدير الملكي يُضيء الشاشة باسم ${event.supporterName} · ادعم بسوبر شات أو ستيكر أو قهوة افتراضية ليظهر احتفالك هنا!`
        : `Royal Crown spotlight for ${event.supporterName} · Send a Super Chat, Sticker, Coffee or Gem to light up the stream!`;

  const enterClass = settings.animationsEnabled ? `enter-${event.animationStyle}` : '';
  const wrapperClass = phase === 'exiting' ? 'exit-celebration' : enterClass;
  // AI Visual Director: presentation-only classification. It never reorders,
  // drops, delays, or changes acknowledgement of incoming events.
  const directorTier = (() => {
    if (event.eventType === 'super_chat' || event.eventType === 'super_sticker') {
      if (event.intensity === 'large' || event.donorRankTier === 'legend' || event.donorRankTier === 'royal') return 'headliner';
      if (event.intensity === 'medium' || event.donorRankTier === 'vip') return 'featured';
      return 'standard';
    }
    if (event.eventType === 'gift_membership') {
      return (event.giftCount || 0) >= 5 || event.intensity === 'large' ? 'headliner' : 'featured';
    }
    if (event.eventType === 'new_member' || event.eventType === 'member_milestone') return 'featured';
    return 'standard';
  })();
  const directorClass = `ai-director-${directorTier}`;
  const spotlightEventClass =
    event.eventType === 'super_chat' || event.eventType === 'super_sticker'
      ? 'smart-spotlight-support'
      : event.eventType === 'new_member' || event.eventType === 'member_milestone'
        ? 'smart-spotlight-member'
        : event.eventType === 'gift_membership'
          ? 'smart-spotlight-gift'
          : 'smart-spotlight-default';
  const luxuryEventClass =
    event.eventType === 'super_chat' || event.eventType === 'super_sticker'
      ? 'luxury-alert-support'
      : event.eventType === 'new_member' || event.eventType === 'member_milestone'
        ? 'luxury-alert-member'
        : event.eventType === 'gift_membership'
          ? 'luxury-alert-gift'
          : 'luxury-alert-default';

  const eventLayout = settings.visualLayoutConfigs?.[event.eventType];
  const largeVipLayout = settings.visualLayoutConfigs?.['large_vip'];
  const eventUpdatedAt = eventLayout?.updatedAt ?? 0;
  const largeVipUpdatedAt = largeVipLayout?.updatedAt ?? 0;
  const useLargeVip =
    event.intensity === 'large' &&
    Boolean(largeVipLayout) &&
    (eventUpdatedAt === 0 || largeVipUpdatedAt >= eventUpdatedAt);
  const layoutConfig = useLargeVip
    ? largeVipLayout
    : eventLayout || settings.visualLayoutConfigs?.['default'];

  const panelBg = layoutConfig?.panelBackground || eventConfig?.backgroundColor || '#141038';
  const messageBoxBg =
    layoutConfig?.messageBoxBg ||
    settings.messageBoxBg ||
    'linear-gradient(135deg, #4338ca, #7e22ce, #db2777)';
  const messageBoxBorder =
    layoutConfig?.messageBoxBorderColor ||
    settings.messageBoxBorderColor ||
    palette[0];
  const messageBoxText =
    layoutConfig?.messageBoxTextColor ||
    settings.messageBoxTextColor ||
    eventTextColor ||
    '#FFFFFF';
  const supportMsgSize = Math.max(
    14,
    Math.min(64, Number(layoutConfig?.messageBoxTextSize ?? settings.supportMessageSize ?? 22)),
  );
  const borderAnimType = layoutConfig?.borderAnimation || 'pulse';
  const glowMult = (layoutConfig?.glowIntensity ?? 85) / 100;
  // A custom layout always wins over fitToViewport: fit=1 must not discard the editor's saved panel geometry.
  const isCustomPosition = !fullScreen && Boolean(layoutConfig?.layers?.panel);

  const canvasW = layoutConfig?.canvasWidth || 1920;
  const canvasH = layoutConfig?.canvasHeight || 1080;
  const panelLayer = layoutConfig?.layers?.panel;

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
        ['--obs-subbox-bg' as string]: messageBoxBg,
        ['--obs-subbox-border' as string]: messageBoxBorder,
      }}
      className={`${
        previewMode ? 'absolute' : 'fixed'
      } inset-0 z-50 pointer-events-none transition-colors duration-500 ${outerBackdropClass} ${
        isCustomPosition || fitToViewport ? '' : 'flex items-center justify-center p-4 sm:p-8'
      } ${spotlightEventClass} ${directorClass} ${phase === 'exiting' ? 'smart-spotlight-exiting' : 'smart-spotlight-active'}`}
      data-ai-director-tier={directorTier}
    >
      {/* Smart Spotlight: event-specific theatrical light, presentation only. */}
      {settings.backgroundEffect !== 'minimal' && (
        <div aria-hidden="true" className="smart-spotlight-stage pointer-events-none absolute inset-0 overflow-hidden">
          <div className="smart-spotlight-beam smart-spotlight-beam-left" />
          <div className="smart-spotlight-beam smart-spotlight-beam-right" />
          <div className="smart-spotlight-vignette" />
        </div>
      )}

      {/* Background radial glow */}
      {settings.backgroundEffect !== 'minimal' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500"
            style={{
              width: isLargeOrFull ? 'min(85vw, 900px)' : 'min(70vw, 560px)',
              height: isLargeOrFull ? 'min(65vh, 620px)' : 'min(45vh, 380px)',
              background: `radial-gradient(circle, ${palette[0]}${Math.round(48 * glowMult).toString(16).padStart(2, '0')} 0%, ${palette[1]}${Math.round(30 * glowMult).toString(16).padStart(2, '0')} 45%, transparent 72%)`,
              opacity: phase === 'exiting' ? 0 : 1,
            }}
          />
        </div>
      )}

      {/* Gift-Aware Particle Canvas */}
      {settings.animationsEnabled && settings.backgroundEffect !== 'minimal' && (
        <ParticleCanvas
          activeKey={event.id}
          intensity={fullScreen ? 'large' : event.intensity}
          styleId={event.animationStyle}
          colors={palette}
          giftKind={giftKind}
        />
      )}

      {/* Main Celebration Panel Card */}
      <div
        className={`pointer-events-auto z-10 ${wrapperClass} ${
          isCustomPosition
            ? 'absolute'
            : fitToViewport
              ? 'absolute inset-0 h-full w-full'
              : `relative w-full ${isSmall ? 'max-w-xl' : isLargeOrFull ? 'max-w-4xl' : 'max-w-2xl'}`
        }`}
        style={
          isCustomPosition && panelLayer
            ? {
                  left: `${(panelLayer.x / canvasW) * 100}%`,
                  top: `${(panelLayer.y / canvasH) * 100}%`,
                  width: `${(panelLayer.width / canvasW) * 100}%`,
                  height: `${(panelLayer.height / canvasH) * 100}%`,
                  maxWidth: 'none',
                  boxSizing: 'border-box',
                }
              : fitToViewport
                ? {
                    left: 0,
                    top: 0,
                    width: '100%',
                    height: '100%',
                    maxWidth: 'none',
                    boxSizing: 'border-box',
                  }
                : undefined
        }
      >
        <div
          className={`obs-panel-solid-opaque luxury-cinematic-panel ${luxuryEventClass} relative h-full w-full min-w-0 overflow-hidden rounded-3xl border text-center shadow-2xl ${
            isCustomPosition || fitToViewport ? 'h-full min-h-0 flex flex-col justify-center' : ''
          } ${
            borderAnimType === 'flow'
              ? 'neon-border-flow'
              : borderAnimType === 'pulse'
                ? 'neon-border-pulse'
                : ''
          } ${settings.dynamicColors ? 'animate-hue-flow' : ''}`}
          style={{
            background: panelBg,
            borderColor: layoutConfig?.panelBorderColor || `${palette[0]}`,
            boxShadow: `0 0 ${Math.round(45 * glowMult)}px ${palette[0]}88, 0 0 ${Math.round(75 * glowMult)}px ${palette[1]}55, 0 24px 60px rgba(0,0,0,0.95)`,
            padding: fitToViewport
              ? 'clamp(16px, 2.8vmin, 48px)'
              : isSmall
                ? 'clamp(10px, 1.5vw, 22px)'
                : 'clamp(12px, 2vw, 36px) clamp(14px, 2.6vw, 48px)',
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

          {/* Top Channel Emblem / Gift Boxes (when no Animated Crown is replacing it or alongside Custom Logo) */}
          {(settings.customLogoUrl || emblemSrc || event.eventType === 'gift_membership') && (
            <div className="relative mx-auto mb-2 flex items-center justify-center gap-4">
              {settings.customLogoUrl && (
                <img
                  src={settings.customLogoUrl}
                  alt="Channel Logo"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-2xl border border-white/20 object-cover shadow-lg"
                />
              )}

              {!showAnimatedCrown &&
                (emblemSrc && !imgFallback ? (
                  <div
                    className={`float-slow relative ${
                      fitToViewport
                        ? 'h-[clamp(52px,10vmin,120px)] w-[clamp(52px,10vmin,120px)]'
                        : 'h-20 w-20'
                    } overflow-hidden rounded-2xl border-2 border-amber-400 bg-[#161B30] shadow-lg`}
                  >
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
                    className="float-slow flex h-16 w-16 items-center justify-center rounded-2xl border-2 shadow-lg"
                    style={{
                      borderColor: palette[0],
                      backgroundColor: '#161B30',
                      boxShadow: `0 0 24px ${palette[0]}66`,
                    }}
                  >
                    {event.eventType === 'new_member' || event.eventType === 'member_milestone' ? (
                      <Crown className="h-8 w-8 text-amber-400" />
                    ) : event.eventType === 'gift_membership' ? (
                      <Gift className="h-8 w-8 text-sky-400" />
                    ) : event.eventType === 'super_sticker' ? (
                      <Sticker className="h-8 w-8 text-orange-400" />
                    ) : (
                      <Zap className="h-8 w-8 text-amber-400" />
                    )}
                  </div>
                ))}

              {/* Multiple animated gift boxes for Gift Membership */}
              {event.eventType === 'gift_membership' && (
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: Math.min(event.giftCount || 3, 5) }).map((_, idx) => (
                    <div
                      key={idx}
                      className="float-slow flex h-8 w-8 items-center justify-center rounded-xl border border-sky-400 bg-[#161B30] shadow"
                      style={{ animationDelay: `${idx * 140}ms` }}
                    >
                      <Gift className="h-4 w-4 text-sky-300" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Animated Event Title */}
          <div className="mb-1 flex items-center justify-center gap-2">
            <Sparkles className="h-4 w-4" style={{ color: palette[0] }} />
            <span
              className={`${
                fitToViewport ? 'text-[clamp(15px,2.2vmin,28px)]' : 'text-sm sm:text-base'
              } font-extrabold tracking-wide drop-shadow-[0_0_8px_currentColor]`}
              style={{ color: eventTextColor }}
            >
              {eventTitle}
            </span>
            <Sparkles className="h-4 w-4" style={{ color: palette[0] }} />
          </div>

          {/* Animated Royal Crown + VIP Supporter Identity */}
          <div className="supporter-royal-entry mx-auto mt-1 flex w-fit max-w-full flex-col items-center gap-1.5">
            {showAnimatedCrown && (
              <div className="-mb-3 relative z-20">
                <AnimatedRoyalCrown
                  tier={rankTier}
                  primaryColor={palette[0]}
                  secondaryColor={palette[1]}
                  accentColor={palette[2] || palette[0]}
                  compact={isSmall}
                  fitToViewport={fitToViewport}
                  animationsEnabled={settings.animationsEnabled}
                />
              </div>
            )}

            {/* Holographic Honorific Crest */}
            <div
              className="supporter-crown-badge relative z-10 inline-flex items-center gap-2 rounded-xl border px-4 py-1.5 font-black shadow-xl"
              style={{
                color: '#fff9e6',
                borderColor: `${palette[0]}cc`,
                background: `linear-gradient(110deg, ${palette[0]}ee, ${palette[1]}ee, #7c2d12ee)`,
                boxShadow: `0 0 24px ${palette[0]}88, inset 0 1px 0 #ffffff88`,
                fontSize: fitToViewport ? 'clamp(12px, 1.8vmin, 20px)' : '13px',
              }}
            >
              <Crown className="h-4 w-4 text-yellow-200 drop-shadow" />
              <span>{honorificTitle}</span>
              <Sparkles className="h-3.5 w-3.5 text-yellow-100" />
            </div>

            {/* Glowing Avatar Ring (when avatar exists or non-compact stage) */}
            <div
              className="supporter-avatar-ring relative mt-1 flex items-center justify-center rounded-full p-1.5"
              style={{
                background: `conic-gradient(from 0deg, ${palette[0]}, #fff2a8, ${palette[1]}, ${palette[2] || palette[0]}, ${palette[0]})`,
                boxShadow: `0 0 28px ${palette[0]}bb, 0 0 58px ${palette[1]}66`,
                width: fitToViewport ? 'clamp(68px, 11vmin, 132px)' : 'clamp(68px, 9vw, 102px)',
                height: fitToViewport ? 'clamp(68px, 11vmin, 132px)' : 'clamp(68px, 9vw, 102px)',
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
              <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#171326] bg-gradient-to-br from-amber-200 to-amber-600 shadow-xl">
                <Crown className="h-4 w-4 text-amber-950" />
              </span>
            </div>

            <h2
              className="supporter-name-shine mx-auto max-w-full whitespace-normal break-words px-3 text-center font-black leading-tight"
              style={{
                color: eventTextColor,
                fontSize: fitToViewport
                  ? `clamp(26px, 5.4vmin, ${Math.max(46, settings.donorNameSize)}px)`
                  : `clamp(1.75rem, 4.2vw, ${
                      isSmall ? Math.max(30, settings.donorNameSize - 12) : settings.donorNameSize
                    }px)`,
                textShadow: `0 0 20px ${palette[0]}cc, 0 0 40px ${palette[1]}88`,
              }}
            >
              {event.supporterName}
            </h2>
          </div>

          {/* Glowing Solid Amount Badge */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
            <div
              className={`font-mono-num inline-flex items-center gap-2 rounded-2xl border px-6 py-2 font-extrabold text-slate-950 shadow-2xl ${
                settings.dynamicColors ? 'animate-prism-bg' : ''
              }`}
              style={{
                fontSize: fitToViewport
                  ? `clamp(20px, 3.6vmin, ${Math.max(32, settings.amountSize)}px)`
                  : `clamp(1.1rem, 2.6vw, ${
                      isSmall ? Math.max(20, settings.amountSize - 8) : settings.amountSize
                    }px)`,
                borderColor: '#FFFFFF99',
                backgroundImage: `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2] || palette[0]}, ${palette[0]})`,
                boxShadow: `0 0 35px ${palette[0]}aa, 0 0 15px #FFFFFF88`,
              }}
            >
              {event.amountDisplay}
            </div>
          </div>

          {/* Animated Super Sticker & Virtual Gift Showcase (Coffees, Gems, Crowns, Rockets, Trophies) */}
          {showVirtualGiftStage && (
            <VirtualGiftShowcase
              kind={giftKind || 'crown'}
              lang={settings.language}
              customLabel={event.virtualGiftLabel || event.stickerAltText}
              stickerUrl={event.stickerUrl}
              primaryColor={palette[0]}
              secondaryColor={palette[1]}
              fitToViewport={fitToViewport}
              animationsEnabled={settings.animationsEnabled}
            />
          )}

          {/* Gift Recipients when provided */}
          {event.eventType === 'gift_membership' &&
            event.recipientNames &&
            event.recipientNames.length > 0 && (
              <div className="mx-auto mt-3 text-sm font-semibold text-sky-200">
                {isArabic ? 'المستفيدون: ' : 'Recipients: '}
                {event.recipientNames.join(' · ')}
              </div>
            )}

          {/* Donor Message Panel — 100% Solid Joyful Subbox */}
          {(event.message || settings.customSupportMessage?.trim()) && (
            <div
              className={`obs-subbox-solid-opaque mx-auto mt-4 ${
                fitToViewport ? 'w-full max-w-none' : 'max-w-2xl'
              } space-y-1.5 rounded-2xl border-2 px-5 py-3 shadow-xl`}
              style={{
                background: messageBoxBg,
                borderColor: messageBoxBorder,
                boxShadow: `0 8px 26px ${messageBoxBorder}44`,
              }}
            >
              {event.message && (
                <p
                  className="font-bold leading-relaxed whitespace-normal break-words"
                  style={{
                    fontSize: fitToViewport
                      ? `clamp(${Math.max(16, Math.round(supportMsgSize * 0.65))}px, ${(supportMsgSize * 0.14).toFixed(2)}vmin, ${supportMsgSize}px)`
                      : `${supportMsgSize}px`,
                  }}
                >
                  <span style={{ color: messageBoxText }}>{event.message}</span>
                </p>
              )}
              {settings.customSupportMessage?.trim() && (
                <p
                  className="font-extrabold leading-relaxed drop-shadow-[0_0_8px_currentColor] whitespace-normal break-words"
                  style={{
                    color: messageBoxText,
                    fontSize: fitToViewport
                      ? `clamp(${Math.max(15, Math.round(supportMsgSize * 0.6))}px, ${(supportMsgSize * 0.13).toFixed(2)}vmin, ${Math.max(16, Math.round(supportMsgSize * 0.92))}px)`
                      : `${Math.max(15, Math.round(supportMsgSize * 0.92))}px`,
                  }}
                >
                  {settings.customSupportMessage.trim()}
                </p>
              )}
            </div>
          )}

          {/* Viewer Appreciation & Encouragement Spotlight Banner */}
          {showEncouragementStrip && (
            <div
              className="obs-subbox-solid-opaque relative mx-auto mt-4 flex w-full max-w-2xl items-center justify-center gap-2 overflow-hidden rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold text-amber-200"
              style={{
                borderColor: `${palette[0]}66`,
              }}
            >
              <Crown className="h-4 w-4 shrink-0 text-amber-300" />
              <span className="truncate">{encouragementText}</span>
            </div>
          )}

          {/* Subtle test indicator ONLY in dashboard preview */}
          {event.isTest && previewMode && (
            <div className="mt-3 text-xs font-medium text-slate-400">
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
