'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type VoiceOrbVariant = 'amber' | 'iris' | 'espresso' | 'sage' | 'pearl';

const PALETTES: Record<VoiceOrbVariant, { base: string; a: string; b: string; c: string; glow: string; rim: string }> = {
  amber: {
    base: '#B84416',
    a: '#F59E56',
    b: '#FFD8A8',
    c: '#6E2208',
    glow: '245, 158, 86',
    rim: 'rgba(255, 226, 189, 0.6)',
  },
  iris: {
    base: '#9D9CE8',
    a: '#E6C2FF',
    b: '#9EE2F5',
    c: '#5B59B5',
    glow: '185, 175, 255',
    rim: 'rgba(255, 255, 255, 0.65)',
  },
  espresso: {
    base: '#4C3327',
    a: '#B08463',
    b: '#DFC5AE',
    c: '#1E1410',
    glow: '176, 132, 99',
    rim: 'rgba(243, 224, 204, 0.45)',
  },
  sage: {
    base: '#5C7B6E',
    a: '#A7C7B8',
    b: '#E5EFEA',
    c: '#2E433B',
    glow: '167, 199, 184',
    rim: 'rgba(235, 246, 240, 0.5)',
  },
  pearl: {
    base: '#C9C4B8',
    a: '#F6F2E9',
    b: '#DDD5C5',
    c: '#8C8577',
    glow: '221, 213, 197',
    rim: 'rgba(255, 255, 255, 0.72)',
  },
};

/**
 * Tactile grainy shader-like voice orb inspired by ElevenLabs / Cartesia.
 * - ambient={false} (default): fills sphere edge-to-edge for gallery cards.
 * - ambient={true} (Voice Studio): adds breathing aura, reactive ring, and strong speech pulse.
 * Reads audio levels from mutable refs inside rAF — zero 60fps React re-renders.
 */
export function VoiceOrb({
  variant = 'amber',
  size = 180,
  state = 'idle',
  muted = false,
  ambient = false,
  subscribeLevel,
  className,
}: {
  variant?: VoiceOrbVariant;
  size?: number;
  state?: string;
  muted?: boolean;
  ambient?: boolean;
  subscribeLevel?: (listener: (level: number) => void) => () => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const grainRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    return subscribeLevel?.(level => {
      levelRef.current = Math.max(0, Math.min(1, level));
    });
  }, [subscribeLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = PALETTES[variant];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!grainRef.current) {
      const g = document.createElement('canvas');
      g.width = 96;
      g.height = 96;
      const gctx = g.getContext('2d');
      if (gctx) {
        const img = gctx.createImageData(96, 96);
        for (let i = 0; i < img.data.length; i += 4) {
          const v = Math.floor(Math.random() * 255);
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 22;
        }
        gctx.putImageData(img, 0, 0);
      }
      grainRef.current = g;
    }

    let rafId = 0;
    let phase = variant.charCodeAt(0) * 0.7;
    let smoothLevel = 0;

    const draw = () => {
      const active = state !== 'idle' && !muted;
      const speaking = state === 'speaking';
      const thinking = state === 'thinking' || state === 'connecting' || state === 'requesting';
      const target = muted ? 0 : levelRef.current;
      // Fast attack, smooth decay so speech feels snappy and organic
      const easing = target > smoothLevel ? 0.32 : 0.14;
      smoothLevel += (target - smoothLevel) * (reducedMotion ? 1 : easing);

      if (!reducedMotion) {
        phase += speaking
          ? 0.045 + smoothLevel * 0.04
          : thinking
          ? 0.038
          : active
          ? 0.02 + smoothLevel * 0.035
          : 0.008;
      }

      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const baseR = ambient ? size * 0.35 : size * 0.485;
      const speechBoost = ambient ? smoothLevel * 0.16 : smoothLevel * 0.025;
      const wave = reducedMotion
        ? 0
        : speaking
        ? Math.sin(phase * 1.9) * (ambient ? 0.03 : 0.01)
        : thinking
        ? Math.sin(phase * 1.6) * (ambient ? 0.028 : 0.008)
        : active
        ? Math.sin(phase * 1.2) * (ambient ? 0.022 : 0.008)
        : Math.sin(phase) * 0.007;

      const r = Math.min(size * 0.495, baseR * (1 + wave + speechBoost));

      // Ambient breathing halo + concentric speech ring inside /assistant studio
      if (ambient && !muted) {
        const haloAlpha = active ? 0.18 + smoothLevel * 0.28 : 0.11;
        const haloR = Math.min(size * 0.5, r * (1.28 + smoothLevel * 0.16));
        const halo = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, haloR);
        halo.addColorStop(0, `rgba(${palette.glow}, ${haloAlpha})`);
        halo.addColorStop(1, `rgba(${palette.glow}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fill();

        if (active) {
          const ringR = Math.min(size * 0.49, r + 8 + smoothLevel * 12);
          ctx.beginPath();
          if (thinking) {
            ctx.arc(cx, cy, ringR, phase * 1.5, phase * 1.5 + Math.PI * 0.9);
            ctx.strokeStyle = `rgba(${palette.glow}, 0.72)`;
          } else {
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${palette.glow}, ${0.2 + smoothLevel * 0.55})`;
          }
          ctx.lineWidth = thinking ? 2 : 1.5;
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = palette.base;
      ctx.fillRect(0, 0, size, size);

      const swirl = ambient ? 0.44 + smoothLevel * 0.12 : 0.34;
      const lx1 = cx + Math.cos(phase * 0.95) * r * swirl;
      const ly1 = cy + Math.sin(phase * 1.15) * r * swirl - r * 0.16;
      const g1 = ctx.createRadialGradient(lx1, ly1, r * 0.04, lx1, ly1, r * 1.18);
      g1.addColorStop(0, palette.b);
      g1.addColorStop(0.45, palette.a);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, size, size);

      const lx2 = cx - Math.cos(phase * 0.72) * r * swirl;
      const ly2 = cy + Math.cos(phase * 0.92) * r * swirl + r * 0.16;
      const g2 = ctx.createRadialGradient(lx2, ly2, r * 0.04, lx2, ly2, r * 0.96);
      g2.addColorStop(0, palette.c);
      g2.addColorStop(0.6, palette.c + '99');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, size, size);

      const hl = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.28, r * 0.02, cx, cy, r * 0.95);
      hl.addColorStop(0, `rgba(255,255,255,${active ? 0.34 + smoothLevel * 0.12 : 0.28})`);
      hl.addColorStop(0.45, 'rgba(255,255,255,0.03)');
      hl.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = hl;
      ctx.fillRect(0, 0, size, size);

      if (grainRef.current) {
        const pattern = ctx.createPattern(grainRef.current, 'repeat');
        if (pattern) {
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, size, size);
        }
      }

      if (muted) {
        ctx.fillStyle = 'rgba(13, 12, 11, 0.45)';
        ctx.fillRect(0, 0, size, size);
      }

      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [variant, size, state, muted, ambient, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn('block shrink-0 rounded-full select-none', className)}
      aria-hidden="true"
    />
  );
}
