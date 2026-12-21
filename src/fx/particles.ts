/**
 * Particle simulation. Pure: `stepParticles` returns a new array and never
 * touches the DOM, so the physics is unit-tested and the canvas layer only
 * draws whatever state it is given.
 */

export type ParticleShape = 'spark' | 'dot' | 'confetti' | 'ring' | 'star' | 'ember';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived so far. */
  age: number;
  life: number;
  size: number;
  /** Ring particles grow to this radius. */
  grow: number;
  color: string;
  shape: ParticleShape;
  rot: number;
  vr: number;
  gravity: number;
  drag: number;
}

export function stepParticles(ps: readonly Particle[], dt: number): Particle[] {
  const out: Particle[] = [];
  for (const p of ps) {
    const age = p.age + dt;
    if (age >= p.life) continue;
    const d = Math.pow(p.drag, dt * 60);
    const vx = p.vx * d;
    const vy = p.vy * d + p.gravity * dt;
    out.push({ ...p, age, vx, vy, x: p.x + vx * dt, y: p.y + vy * dt, rot: p.rot + p.vr * dt });
  }
  return out;
}

/** Opacity over a particle's life: quick fade-in, hold, fade-out. */
export function alphaOf(p: Particle): number {
  const t = p.age / p.life;
  if (t < 0.08) return t / 0.08;
  return Math.max(0, 1 - Math.pow((t - 0.08) / 0.92, 1.6));
}

export interface BurstSpec {
  count: number;
  colors: readonly string[];
  shapes: readonly ParticleShape[];
  speed: [number, number];
  size: [number, number];
  life: [number, number];
  gravity: number;
  drag: number;
  /** Emission cone: direction in radians and spread. Full circle when spread = 2π. */
  angle: number;
  spread: number;
  /** Extra expanding rings drawn at the origin. */
  rings: number;
  ringColor: string;
  ringRadius: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function spawnBurst(x: number, y: number, s: BurstSpec, rnd: () => number, scale = 1): Particle[] {
  const ps: Particle[] = [];
  for (let i = 0; i < s.count; i++) {
    const a = s.angle + (rnd() - 0.5) * s.spread;
    const v = lerp(s.speed[0], s.speed[1], rnd()) * scale;
    const shape = s.shapes[Math.floor(rnd() * s.shapes.length)]!;
    ps.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      age: 0,
      life: lerp(s.life[0], s.life[1], rnd()),
      size: lerp(s.size[0], s.size[1], rnd()) * scale,
      grow: 0,
      color: s.colors[Math.floor(rnd() * s.colors.length)]!,
      shape,
      rot: rnd() * Math.PI * 2,
      vr: (rnd() - 0.5) * (shape === 'confetti' ? 14 : 4),
      gravity: s.gravity,
      drag: s.drag,
    });
  }
  for (let r = 0; r < s.rings; r++) {
    ps.push({ x, y, vx: 0, vy: 0, age: -r * 0.09, life: 0.55 + r * 0.1, size: 2.5, grow: s.ringRadius * scale * (1 + r * 0.45), color: s.ringColor, shape: 'ring', rot: 0, vr: 0, gravity: 0, drag: 1 });
  }
  return ps;
}

/** Deterministic PRNG so effects are reproducible in tests. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
