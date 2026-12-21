import { describe, expect, it } from 'vitest';
import { PRESETS } from './presets';
import { alphaOf, rng, spawnBurst, stepParticles } from './particles';

describe('particles', () => {
  it('spawns the preset count plus rings, deterministically', () => {
    const spec = PRESETS.great!;
    const a = spawnBurst(100, 100, spec, rng(1));
    const b = spawnBurst(100, 100, spec, rng(1));
    expect(a).toHaveLength(spec.count + spec.rings);
    expect(a).toEqual(b);
  });

  it('applies gravity and removes particles at the end of their life', () => {
    const [p] = spawnBurst(0, 0, { ...PRESETS.good!, rings: 0, count: 1, speed: [0, 0], life: [1, 1] }, rng(2));
    const later = stepParticles([p!], 0.5);
    expect(later[0]!.vy).toBeGreaterThan(0);
    expect(later[0]!.y).toBeGreaterThan(0);
    expect(stepParticles(later, 0.6)).toHaveLength(0);
  });

  it('fades in and out', () => {
    const [p] = spawnBurst(0, 0, { ...PRESETS.good!, rings: 0, count: 1, life: [1, 1] }, rng(3));
    expect(alphaOf({ ...p!, age: 0 })).toBe(0);
    expect(alphaOf({ ...p!, age: 0.1 })).toBeGreaterThan(0.9);
    expect(alphaOf({ ...p!, age: 0.99 })).toBeLessThan(0.05);
  });

  it('scales up a burst', () => {
    const spec = { ...PRESETS.best!, rings: 0 };
    const small = spawnBurst(0, 0, spec, rng(4), 1);
    const big = spawnBurst(0, 0, spec, rng(4), 1.5);
    expect(big[0]!.size).toBeCloseTo(small[0]!.size * 1.5);
  });
});
