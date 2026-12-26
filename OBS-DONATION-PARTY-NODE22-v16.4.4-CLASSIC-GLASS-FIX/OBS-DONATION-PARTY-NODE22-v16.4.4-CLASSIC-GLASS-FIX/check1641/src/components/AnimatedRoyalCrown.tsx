import { useId } from 'react';
import type { DonorRankTier } from '../types/donation.ts';

interface AnimatedRoyalCrownProps {
  tier: DonorRankTier;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  compact?: boolean;
  fitToViewport?: boolean;
  animationsEnabled?: boolean;
}

export function AnimatedRoyalCrown({
  tier,
  primaryColor,
  secondaryColor,
  accentColor,
  compact = false,
  fitToViewport = false,
  animationsEnabled = true,
}: AnimatedRoyalCrownProps) {
  const uid = useId().replace(/:/g, '');
  const isLegend = tier === 'legend';
  const isRoyal = tier === 'royal' || isLegend;

  const sizeClass = fitToViewport
    ? 'w-[clamp(76px,12vmin,148px)] h-[clamp(56px,9vmin,112px)]'
    : compact
      ? 'w-20 h-14'
      : 'w-28 h-20 sm:w-32 sm:h-24';

  const goldGradId = `crown-gold-${uid}`;
  const goldRimId = `crown-rim-${uid}`;
  const velvetId = `crown-velvet-${uid}`;
  const centerGemId = `crown-gem-center-${uid}`;
  const sideGemId = `crown-gem-side-${uid}`;

  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto flex items-center justify-center select-none ${
        animationsEnabled ? 'royal-crown-stage' : ''
      }`}
    >
      {/* Vertical Stage Light Beam */}
      {animationsEnabled && (
        <div
          className="royal-spotlight-beam pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2"
          style={{
            width: isLegend ? '180px' : '130px',
            height: '150px',
            background: `linear-gradient(180deg, ${primaryColor}66 0%, ${secondaryColor}22 55%, transparent 100%)`,
            clipPath: 'polygon(30% 0%, 70% 0%, 100% 100%, 0% 100%)',
          }}
        />
      )}

      {/* Expanding Shockwave Halo */}
      {animationsEnabled && (
        <div
          className="royal-shockwave pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
          style={{
            width: isLegend ? '130px' : '104px',
            height: isLegend ? '130px' : '104px',
            borderColor: primaryColor,
            boxShadow: `0 0 28px ${primaryColor}aa`,
          }}
        />
      )}

      {/* Orbiting Sparkle Points */}
      {animationsEnabled && isRoyal && (
        <div className="royal-orbit-ring pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            className="royal-sparkle-dot absolute -top-2 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45"
            style={{ backgroundColor: '#FEF08A', boxShadow: `0 0 12px ${primaryColor}` }}
          />
          <span
            className="royal-sparkle-dot absolute bottom-1 left-2 h-2 w-2 rotate-45"
            style={{
              backgroundColor: secondaryColor,
              boxShadow: `0 0 10px ${secondaryColor}`,
              animationDelay: '0.45s',
            }}
          />
          <span
            className="royal-sparkle-dot absolute bottom-1 right-2 h-2 w-2 rotate-45"
            style={{
              backgroundColor: accentColor,
              boxShadow: `0 0 10px ${accentColor}`,
              animationDelay: '0.9s',
            }}
          />
        </div>
      )}

      {/* Multi-Layered Royal Crown Vector */}
      <svg
        viewBox="0 0 200 140"
        className={`relative z-10 overflow-visible drop-shadow-[0_10px_24px_rgba(245,158,11,0.55)] ${sizeClass} ${
          animationsEnabled ? 'royal-crown-float' : ''
        }`}
      >
        <defs>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF7CC" />
            <stop offset="28%" stopColor="#FBBF24" />
            <stop offset="60%" stopColor={primaryColor} />
            <stop offset="85%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#FDE68A" />
          </linearGradient>
          <linearGradient id={goldRimId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <radialGradient id={velvetId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor={isLegend ? '#6D28D9' : '#7C2D12'} />
            <stop offset="100%" stopColor="#1E1B4B" />
          </radialGradient>
          <linearGradient id={centerGemId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="45%" stopColor={isLegend ? '#22D3EE' : secondaryColor} />
            <stop offset="100%" stopColor={accentColor} />
          </linearGradient>
          <linearGradient id={sideGemId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FCE7F3" />
            <stop offset="55%" stopColor="#F43F5E" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
        </defs>

        {/* Inner Velvet Cushion */}
        <path
          d="M42 98 C50 56, 80 42, 100 42 C120 42, 150 56, 158 98 Z"
          fill={`url(#${velvetId})`}
          opacity="0.95"
        />

        {/* Back Spires for Depth */}
        <path
          d="M48 96 L38 50 L72 78 L100 32 L128 78 L162 50 L152 96 Z"
          fill="#92400E"
          opacity="0.7"
        />

        {/* Main Golden Crown Body */}
        <path
          d="M34 102 L18 44 L60 72 L100 22 L140 72 L182 44 L166 102 Z"
          fill={`url(#${goldGradId})`}
          stroke={`url(#${goldRimId})`}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        {/* Crown Specular Highlight Facets */}
        <path
          d="M100 24 L100 100 L164 100 L179 47 L139 73 Z"
          fill="#FFFFFF"
          opacity="0.14"
        />

        {/* Crown Base Diadem Band */}
        <rect
          x="30"
          y="96"
          width="140"
          height="22"
          rx="9"
          fill={`url(#${goldGradId})`}
          stroke={`url(#${goldRimId})`}
          strokeWidth="3"
        />
        <rect
          x="38"
          y="101"
          width="124"
          height="12"
          rx="5"
          fill="#111827"
          opacity="0.45"
        />

        {/* Spire Tip Orbs */}
        <circle cx="18" cy="40" r="7" fill="#FEF08A" stroke="#F59E0B" strokeWidth="2" />
        <circle cx="100" cy="18" r="9.5" fill="#FFFFFF" stroke={primaryColor} strokeWidth="2.5" />
        <circle cx="182" cy="40" r="7" fill="#FEF08A" stroke="#F59E0B" strokeWidth="2" />

        {/* Center Royal Diamond */}
        <polygon
          points="100,52 117,74 100,92 83,74"
          fill={`url(#${centerGemId})`}
          stroke="#FFFFFF"
          strokeWidth="2.2"
          className={animationsEnabled ? 'royal-gem-twinkle' : ''}
        />
        <polygon points="100,56 110,74 100,74" fill="#FFFFFF" opacity="0.55" />

        {/* Side Rubies / Sapphires */}
        <circle
          cx="62"
          cy="107"
          r="5"
          fill={`url(#${sideGemId})`}
          stroke="#FDE68A"
          strokeWidth="1.5"
        />
        <circle
          cx="100"
          cy="107"
          r="6"
          fill={`url(#${centerGemId})`}
          stroke="#FFFFFF"
          strokeWidth="1.8"
        />
        <circle
          cx="138"
          cy="107"
          r="5"
          fill={`url(#${sideGemId})`}
          stroke="#FDE68A"
          strokeWidth="1.5"
        />

        {/* Radiant Starburst Twinkles */}
        {animationsEnabled && (
          <>
            <path
              d="M100 2 L103 10 L111 13 L103 16 L100 24 L97 16 L89 13 L97 10 Z"
              fill="#FFFFFF"
              className="royal-star-glint"
            />
            <path
              d="M28 24 L30 29 L35 31 L30 33 L28 38 L26 33 L21 31 L26 29 Z"
              fill="#FDE047"
              className="royal-star-glint"
              style={{ animationDelay: '0.6s' }}
            />
            <path
              d="M172 24 L174 29 L179 31 L174 33 L172 38 L170 33 L165 31 L170 29 Z"
              fill="#38BDF8"
              className="royal-star-glint"
              style={{ animationDelay: '1.1s' }}
            />
          </>
        )}
      </svg>

      <style>{`
        .royal-crown-stage {
          animation: royalCrownDescend 0.85s cubic-bezier(0.16, 1.15, 0.3, 1) both;
        }
        .royal-crown-float {
          animation: royalCrownFloat 3s ease-in-out infinite 0.75s;
        }
        .royal-shockwave {
          animation: royalShockwave 1.15s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .royal-spotlight-beam {
          animation: royalBeamFade 1.8s ease-out both;
        }
        .royal-star-glint {
          transform-box: fill-box;
          transform-origin: center;
          animation: royalGlint 1.8s ease-in-out infinite;
        }
        .royal-gem-twinkle {
          animation: royalGemPulse 2.1s ease-in-out infinite;
        }
        .royal-sparkle-dot {
          animation: royalGlint 1.6s ease-in-out infinite;
        }
        @keyframes royalCrownDescend {
          0% {
            opacity: 0;
            transform: translateY(-44px) scale(0.55) rotate(-10deg);
          }
          62% {
            opacity: 1;
            transform: translateY(5px) scale(1.08) rotate(3deg);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1) rotate(0deg);
          }
        }
        @keyframes royalCrownFloat {
          0%, 100% {
            transform: translateY(0px) rotate(-1.5deg);
          }
          50% {
            transform: translateY(-7px) rotate(1.5deg);
          }
        }
        @keyframes royalShockwave {
          0% {
            opacity: 0.95;
            transform: translate(-50%, -50%) scale(0.35);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(1.95);
          }
        }
        @keyframes royalBeamFade {
          0% {
            opacity: 0;
            transform: translateX(-50%) scaleY(0.5);
          }
          35% {
            opacity: 0.95;
            transform: translateX(-50%) scaleY(1);
          }
          100% {
            opacity: 0.4;
            transform: translateX(-50%) scaleY(1);
          }
        }
        @keyframes royalGlint {
          0%, 100% {
            opacity: 0.45;
            transform: scale(0.75) rotate(0deg);
          }
          50% {
            opacity: 1;
            transform: scale(1.25) rotate(45deg);
          }
        }
        @keyframes royalGemPulse {
          0%, 100% {
            filter: brightness(1);
          }
          50% {
            filter: brightness(1.4) drop-shadow(0 0 10px rgba(56, 189, 248, 0.9));
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .royal-crown-stage,
          .royal-crown-float,
          .royal-shockwave,
          .royal-spotlight-beam,
          .royal-star-glint,
          .royal-gem-twinkle,
          .royal-sparkle-dot {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
