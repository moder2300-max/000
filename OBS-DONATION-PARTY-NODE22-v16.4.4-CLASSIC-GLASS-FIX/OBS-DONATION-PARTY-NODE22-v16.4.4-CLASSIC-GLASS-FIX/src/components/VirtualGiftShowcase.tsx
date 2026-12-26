import { useId } from 'react';
import { Sparkles } from 'lucide-react';
import type { AppLanguage, VirtualGiftKind } from '../types/donation.ts';
import { getGiftDisplayTitle } from '../utils/giftClassifier.ts';

interface VirtualGiftShowcaseProps {
  kind: VirtualGiftKind;
  lang: AppLanguage;
  customLabel?: string | null;
  stickerUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  fitToViewport?: boolean;
  animationsEnabled?: boolean;
}

export function VirtualGiftShowcase({
  kind,
  lang,
  customLabel,
  stickerUrl,
  primaryColor,
  secondaryColor,
  fitToViewport = false,
  animationsEnabled = true,
}: VirtualGiftShowcaseProps) {
  const uid = useId().replace(/:/g, '');
  const title = getGiftDisplayTitle(kind, lang, customLabel);

  const iconBoxSize = fitToViewport
    ? 'w-[clamp(72px,11vmin,128px)] h-[clamp(72px,11vmin,128px)]'
    : 'w-20 h-20 sm:w-24 sm:h-24';

  return (
    <div
      className={`obs-subbox-solid-opaque relative mx-auto mt-4 flex w-fit max-w-full items-center gap-4 overflow-hidden rounded-2xl border px-5 py-3 shadow-xl ${
        animationsEnabled ? 'gift-pedestal-in' : ''
      }`}
      style={{
        borderColor: `${primaryColor}88`,
        boxShadow: `0 0 28px ${primaryColor}44, inset 0 1px 0 rgba(255,255,255,0.14)`,
      }}
    >
      {/* Subtle Shimmer Background Sweep */}
      {animationsEnabled && (
        <div
          aria-hidden="true"
          className="shimmer-sweep pointer-events-none absolute inset-y-0 w-1/3 opacity-25"
          style={{
            background: `linear-gradient(90deg, transparent, ${primaryColor}88, transparent)`,
          }}
        />
      )}

      {/* Animated Holographic Gift Pedestal */}
      <div
        className={`relative flex shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-[#0D1326] p-2 ${iconBoxSize}`}
        style={{
          boxShadow: `0 0 22px ${secondaryColor}55, inset 0 0 18px ${primaryColor}22`,
        }}
      >
        {stickerUrl && kind === 'sticker' ? (
          <img
            src={stickerUrl}
            alt={title}
            referrerPolicy="no-referrer"
            className={`h-full w-full object-contain ${animationsEnabled ? 'gift-float-icon' : ''}`}
          />
        ) : (
          <GiftArtwork kind={kind} uid={uid} animationsEnabled={animationsEnabled} />
        )}
      </div>

      {/* Clean Gift Title + Appreciation Subtitle */}
      <div className="relative z-10 min-w-0 text-start">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-amber-300">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{lang === 'ar' ? 'هدية بث تفاعلية' : 'LIVE STREAM GIFT'}</span>
        </div>
        <div
          className={`mt-0.5 truncate font-black text-white ${
            fitToViewport ? 'text-[clamp(16px,2.5vmin,28px)]' : 'text-base sm:text-lg'
          }`}
        >
          {title}
        </div>
        <div className="mt-0.5 text-xs font-semibold text-sky-300/90">
          {kind === 'coffee'
            ? lang === 'ar'
              ? 'دفعة طاقة وقهوة دافئة للبث'
              : 'Warm fuel & appreciation for the stream'
            : kind === 'gem'
              ? lang === 'ar'
                ? 'تألق ماسي يضيء مسرح البث'
                : 'Sparkling diamond energy on stage'
              : kind === 'rocket'
                ? lang === 'ar'
                  ? 'تعزيز فوري لحماس القناة'
                  : 'Instant turbo boost to the stream'
                : kind === 'trophy'
                  ? lang === 'ar'
                    ? 'وسام شرف لداعم استثنائي'
                    : 'Championship honor for an extraordinary donor'
                  : lang === 'ar'
                    ? 'تكريم خاص على شاشة البث المباشر'
                    : 'Special on-stream royal recognition'}
        </div>
      </div>

      <style>{`
        .gift-pedestal-in {
          animation: giftPedestalIn 0.65s cubic-bezier(0.16, 1, 0.3, 1) both 0.12s;
        }
        .gift-float-icon {
          animation: giftIconFloat 2.6s ease-in-out infinite;
        }
        .gift-steam-line {
          animation: giftSteamRise 2.1s ease-in-out infinite;
        }
        .gift-gem-spin {
          transform-box: fill-box;
          transform-origin: center;
          animation: giftGemShine 3s ease-in-out infinite;
        }
        .gift-flame-flicker {
          transform-box: fill-box;
          transform-origin: top center;
          animation: giftFlame 0.35s ease-in-out infinite alternate;
        }
        @keyframes giftPedestalIn {
          0% { opacity: 0; transform: translateY(16px) scale(0.92); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes giftIconFloat {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-5px) scale(1.04); }
        }
        @keyframes giftSteamRise {
          0% { opacity: 0; transform: translateY(6px); }
          45% { opacity: 0.9; }
          100% { opacity: 0; transform: translateY(-10px); }
        }
        @keyframes giftGemShine {
          0%, 100% { transform: scale(1) rotate(0deg); filter: brightness(1); }
          50% { transform: scale(1.07) rotate(3deg); filter: brightness(1.3); }
        }
        @keyframes giftFlame {
          from { transform: scaleY(0.88) scaleX(0.95); }
          to { transform: scaleY(1.16) scaleX(1.05); }
        }
        @media (prefers-reduced-motion: reduce) {
          .gift-pedestal-in,
          .gift-float-icon,
          .gift-steam-line,
          .gift-gem-spin,
          .gift-flame-flicker {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}

function GiftArtwork({
  kind,
  uid,
  animationsEnabled,
}: {
  kind: VirtualGiftKind;
  uid: string;
  animationsEnabled: boolean;
}) {
  if (kind === 'coffee') {
    return (
      <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-float-icon' : ''}`}>
        <defs>
          <linearGradient id={`cup-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="55%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id={`crema-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="50%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        {/* Rising Steam */}
        <path
          d="M44 36 C39 28, 49 22, 44 13"
          fill="none"
          stroke="#FDE68A"
          strokeWidth="3.5"
          strokeLinecap="round"
          className={animationsEnabled ? 'gift-steam-line' : ''}
        />
        <path
          d="M60 33 C55 24, 65 18, 60 9"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinecap="round"
          className={animationsEnabled ? 'gift-steam-line' : ''}
          style={{ animationDelay: '0.4s' }}
        />
        <path
          d="M76 36 C71 28, 81 22, 76 13"
          fill="none"
          stroke="#FBBF24"
          strokeWidth="3.5"
          strokeLinecap="round"
          className={animationsEnabled ? 'gift-steam-line' : ''}
          style={{ animationDelay: '0.8s' }}
        />
        {/* Saucer */}
        <ellipse cx="58" cy="98" rx="38" ry="8" fill="#F59E0B" opacity="0.85" />
        <ellipse cx="58" cy="96" rx="34" ry="6" fill="#FEF3C7" />
        {/* Cup Handle */}
        <path
          d="M84 56 C100 56, 102 80, 82 82"
          fill="none"
          stroke="#FDE68A"
          strokeWidth="7"
          strokeLinecap="round"
        />
        {/* Cup Body */}
        <path
          d="M28 50 L88 50 L82 86 C80 94, 36 94, 34 86 Z"
          fill={`url(#cup-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="2.5"
        />
        {/* Coffee Rim & Latte Heart */}
        <ellipse cx="58" cy="50" rx="30" ry="8" fill={`url(#crema-${uid})`} stroke="#FEF3C7" strokeWidth="2" />
        <path
          d="M58 53 C53 47, 46 51, 52 56 L58 60 L64 56 C70 51, 63 47, 58 53 Z"
          fill="#FEF3C7"
        />
      </svg>
    );
  }

  if (kind === 'gem') {
    return (
      <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-gem-spin' : ''}`}>
        <defs>
          <linearGradient id={`gem-a-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="45%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
          <linearGradient id={`gem-b-${uid}`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
        </defs>
        <polygon
          points="32,26 88,26 106,52 60,104 14,52"
          fill={`url(#gem-a-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <polygon points="32,26 60,52 88,26" fill="#FFFFFF" opacity="0.5" />
        <polygon points="14,52 44,52 60,104" fill={`url(#gem-b-${uid})`} opacity="0.7" />
        <polygon points="44,52 76,52 60,104" fill="#E0F2FE" opacity="0.85" />
        <polygon points="76,52 106,52 60,104" fill="#7C3AED" opacity="0.55" />
        <line x1="14" y1="52" x2="106" y2="52" stroke="#FFFFFF" strokeWidth="2" />
        <path d="M96 14 L98 21 L105 23 L98 25 L96 32 L94 25 L87 23 L94 21 Z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (kind === 'rocket') {
    return (
      <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-float-icon' : ''}`}>
        <defs>
          <linearGradient id={`r-body-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        {/* Thruster Flame */}
        <path
          d="M50 86 L60 112 L70 86 Z"
          fill="#F97316"
          className={animationsEnabled ? 'gift-flame-flicker' : ''}
        />
        <path
          d="M54 86 L60 104 L66 86 Z"
          fill="#FEF08A"
          className={animationsEnabled ? 'gift-flame-flicker' : ''}
        />
        {/* Fins */}
        <path d="M42 66 L24 88 L44 84 Z" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
        <path d="M78 66 L96 88 L76 84 Z" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
        {/* Hull */}
        <path
          d="M60 14 C78 30, 82 60, 76 86 L44 86 C38 60, 42 30, 60 14 Z"
          fill={`url(#r-body-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="2.5"
        />
        <circle cx="60" cy="48" r="10" fill="#0F172A" stroke="#FEF08A" strokeWidth="3" />
      </svg>
    );
  }

  if (kind === 'trophy') {
    return (
      <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-float-icon' : ''}`}>
        <defs>
          <linearGradient id={`tr-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <path d="M34 32 C16 32, 16 58, 36 58" fill="none" stroke="#FBBF24" strokeWidth="6" />
        <path d="M86 32 C104 32, 104 58, 84 58" fill="none" stroke="#FBBF24" strokeWidth="6" />
        <path
          d="M34 22 L86 22 L80 62 C78 76, 42 76, 40 62 Z"
          fill={`url(#tr-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="2.5"
        />
        <rect x="54" y="72" width="12" height="20" fill="#F59E0B" />
        <rect x="38" y="92" width="44" height="12" rx="4" fill={`url(#tr-${uid})`} stroke="#FEF08A" strokeWidth="2" />
        <path d="M60 32 L64 41 L74 42 L66 49 L68 58 L60 53 L52 58 L54 49 L46 42 L56 41 Z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (kind === 'heart') {
    return (
      <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-float-icon' : ''}`}>
        <defs>
          <linearGradient id={`ht-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="45%" stopColor="#F43F5E" />
            <stop offset="100%" stopColor="#9D174D" />
          </linearGradient>
        </defs>
        <path
          d="M60 100 C24 76, 14 54, 18 36 C22 20, 44 18, 60 34 C76 18, 98 20, 102 36 C106 54, 96 76, 60 100 Z"
          fill={`url(#ht-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="3"
        />
      </svg>
    );
  }

  // 'crown' or 'sticker' medallion
  return (
    <svg viewBox="0 0 120 120" className={`h-full w-full ${animationsEnabled ? 'gift-gem-spin' : ''}`}>
      <defs>
        <linearGradient id={`st-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="46" fill="#17203B" stroke={`url(#st-${uid})`} strokeWidth="5" />
      <path
        d="M32 76 L24 44 L44 58 L60 32 L76 58 L96 44 L88 76 Z"
        fill={`url(#st-${uid})`}
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="30" y="76" width="60" height="10" rx="4" fill="#FBBF24" stroke="#FFFFFF" strokeWidth="1.5" />
    </svg>
  );
}
