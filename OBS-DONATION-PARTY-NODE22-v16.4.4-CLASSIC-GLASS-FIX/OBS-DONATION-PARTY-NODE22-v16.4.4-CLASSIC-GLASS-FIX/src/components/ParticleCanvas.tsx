import { useEffect, useRef } from 'react';
import type { AnimationStyleId, IntensityLevel, VirtualGiftKind } from '../types/donation.ts';

interface ParticleCanvasProps {
  activeKey: string | null;
  intensity: IntensityLevel;
  styleId: AnimationStyleId;
  colors: string[];
  giftKind?: VirtualGiftKind | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rotation: number;
  vRot: number;
  shape: 'rect' | 'circle' | 'star' | 'diamond';
}

export function ParticleCanvas({
  activeKey,
  intensity,
  styleId,
  colors,
  giftKind,
}: ParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!activeKey) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      canvas.width = parent ? parent.clientWidth : window.innerWidth;
      canvas.height = parent ? parent.clientHeight : window.innerHeight;
    };
    resize();

    const baseCount = intensity === 'large' ? 125 : intensity === 'medium' ? 75 : 42;
    const count = giftKind ? Math.max(baseCount, 72) : baseCount;
    const palette = colors.length > 0 ? colors : ['#F59E0B', '#38BDF8', '#A855F7', '#F97316'];
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    const preferredShapes: Array<'rect' | 'circle' | 'star' | 'diamond'> =
      giftKind === 'gem'
        ? ['diamond', 'star', 'diamond', 'circle']
        : giftKind === 'coffee'
          ? ['circle', 'star', 'circle', 'rect']
          : ['star', 'diamond', 'rect', 'circle'];

    const particles: Particle[] = Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed =
        styleId === 'lightning_entrance'
          ? 6 + Math.random() * 11
          : 3.5 + Math.random() * (intensity === 'large' ? 9.5 : 6.5);
      return {
        x: cx + (Math.random() - 0.5) * 90,
        y: cy + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (styleId === 'crazy_party' ? 3 : 1.7),
        size: 5 + Math.random() * 8,
        color: palette[i % palette.length] || '#F59E0B',
        alpha: 1,
        decay: 0.007 + Math.random() * 0.009,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.18,
        shape: preferredShapes[i % preferredShapes.length] ?? 'star',
      };
    });

    let shockRadius = 24;
    let shockAlpha = 0.85;
    let rafId = 0;

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Expanding celebratory shockwave ring
      if (shockAlpha > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, shockRadius, 0, Math.PI * 2);
        ctx.strokeStyle = palette[0] || '#F59E0B';
        ctx.lineWidth = 3;
        ctx.globalAlpha = shockAlpha;
        ctx.stroke();
        ctx.restore();
        shockRadius += 12;
        shockAlpha *= 0.91;
      }

      let alive = shockAlpha > 0.02 ? 1 : 0;

      for (const p of particles) {
        if (p.alpha <= 0.02) continue;
        alive += 1;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += giftKind === 'coffee' ? 0.08 : 0.13;
        p.vx *= 0.985;
        p.rotation += p.vRot;
        p.alpha -= p.decay;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.72);
          ctx.lineTo(p.size * 0.5, 0);
          ctx.lineTo(0, p.size * 0.72);
          ctx.lineTo(-p.size * 0.5, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'star') {
          ctx.beginPath();
          for (let s = 0; s < 5; s++) {
            const outerA = (s * Math.PI * 2) / 5;
            const innerA = outerA + Math.PI / 5;
            ctx.lineTo(Math.cos(outerA) * p.size * 0.62, Math.sin(outerA) * p.size * 0.62);
            ctx.lineTo(Math.cos(innerA) * p.size * 0.28, Math.sin(innerA) * p.size * 0.28);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        }
        ctx.restore();
      }

      if (alive > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [activeKey, intensity, styleId, colors, giftKind]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
