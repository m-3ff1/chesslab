import { useEffect, useRef, useState } from 'react';
import { usePrefs } from '@/state/prefs';
import { onFx, type FxEvent } from './bus';
import { PRESETS } from './presets';
import { alphaOf, rng, spawnBurst, stepParticles, type Particle } from './particles';
import { playSound } from './sound';

interface Label {
  id: number;
  text: string;
  x: number;
  y: number;
  tone: Extract<FxEvent, { type: 'label' }>['tone'];
  size: 'sm' | 'md' | 'lg';
}

const MAX_PARTICLES = 900;
let labelSeq = 0;
const random = rng(Date.now() & 0xffff);

function draw(ctx: CanvasRenderingContext2D, p: Particle) {
  const a = alphaOf(p);
  if (a <= 0) return;
  ctx.globalAlpha = a;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  switch (p.shape) {
    case 'ring': {
      if (p.age < 0) return;
      const t = p.age / p.life;
      const r = p.grow * (1 - Math.pow(1 - t, 3));
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.lineWidth = p.size * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    case 'spark': {
      const len = Math.min(18, Math.hypot(p.vx, p.vy) * 0.035) + p.size;
      const ang = Math.atan2(p.vy, p.vx);
      ctx.lineWidth = p.size * 0.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
      ctx.stroke();
      return;
    }
    case 'confetti': {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.abs(Math.cos(p.rot * 1.7)) * 0.8 + 0.2);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      return;
    }
    case 'star': {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? p.size : p.size * 0.38;
        const a2 = (i * Math.PI) / 4;
        ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    case 'ember': {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.2);
      g.addColorStop(0, p.color);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 2.2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    default:
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
  }
}

/**
 * The one place effects become pixels and sound. Respects the Effects and
 * Sound settings and the system "reduce motion" preference.
 */
export function FxLayer() {
  const effects = usePrefs((s) => s.prefs.effects);
  const sound = usePrefs((s) => s.prefs.sound);
  const canvas = useRef<HTMLCanvasElement>(null);
  const particles = useRef<Particle[]>([]);
  const raf = useRef(0);
  const [labels, setLabels] = useState<Label[]>([]);
  const [flash, setFlash] = useState<{ id: number; tone: string } | null>(null);
  const reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mode = effects === 'full' && reduceMotion ? 'reduced' : effects;

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    let last = performance.now();
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      particles.current = stepParticles(particles.current, dt);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-over';
      for (const p of particles.current) draw(ctx, p);
      ctx.globalAlpha = 1;
      raf.current = particles.current.length ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      if (!raf.current) {
        last = performance.now();
        raf.current = requestAnimationFrame(loop);
      }
    };

    const off = onFx((e) => {
      if (e.type === 'sound') {
        if (sound && mode !== 'off') playSound(e.name, e.level);
        return;
      }
      if (mode === 'off') return;
      if (e.type === 'label') {
        const id = ++labelSeq;
        setLabels((ls) => [...ls.slice(-6), { id, text: e.text, x: e.x, y: e.y, tone: e.tone, size: e.size ?? 'md' }]);
        setTimeout(() => setLabels((ls) => ls.filter((l) => l.id !== id)), 1400);
        return;
      }
      if (mode !== 'full') return;
      if (e.type === 'flash') {
        setFlash({ id: ++labelSeq, tone: e.tone });
        return;
      }
      const spec = PRESETS[e.preset];
      if (!spec) return;
      const room = MAX_PARTICLES - particles.current.length;
      if (room <= 0) return;
      const burst = spawnBurst(e.x, e.y, spec, random, e.scale ?? 1).slice(0, room);
      particles.current = particles.current.concat(burst);
      kick();
    });
    return () => {
      off();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [mode, sound]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" aria-hidden>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      {flash && <div key={flash.id} className={`fx-flash fx-flash-${flash.tone}`} onAnimationEnd={() => setFlash(null)} />}
      {labels.map((l) => (
        <div key={l.id} className={`fx-label fx-label-${l.tone} fx-label-${l.size} ${mode === 'reduced' ? 'fx-label-still' : ''}`} style={{ left: l.x, top: l.y }}>
          {l.text}
        </div>
      ))}
    </div>
  );
}
