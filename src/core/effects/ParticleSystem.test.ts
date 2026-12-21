import { describe, expect, it } from 'vitest';
import { goalExplosionPush, ParticleSystem } from './ParticleSystem';

describe('ParticleSystem', () => {
  it('spawns, moves, bounces off the pitch and expires particles deterministically', () => {
    const first = new ParticleSystem(32, 7);
    const second = new ParticleSystem(32, 7);
    const burst = {
      origin: { x: 2, y: 1, z: -1 },
      count: 10,
      direction: { x: -1, y: 0.4, z: 0 },
      spread: 0.4,
      minSpeed: 5,
      maxSpeed: 10,
      minLife: 0.4,
      maxLife: 0.6,
      minSize: 0.1,
      maxSize: 0.2,
      color: [1, 0.5, 0.1] as const,
      gravity: 20,
      bounce: 0.5,
    };

    first.emit(burst);
    second.emit(burst);
    expect(first.count).toBe(10);

    first.step(0.2);
    second.step(0.2);
    expect(first.at(0)).toEqual(second.at(0));

    // All particles stay at or above grass level and eventually expire.
    for (let i = 0; i < 10; i++) {
      first.step(0.1);
      for (let j = 0; j < first.count; j++) {
        expect(first.at(j).y).toBeGreaterThanOrEqual(0.03);
      }
    }
    expect(first.count).toBe(0);
  });

  it('caps particle count at capacity by recycling the oldest slots', () => {
    const system = new ParticleSystem(6, 1);
    system.emit({
      origin: { x: 0, y: 1, z: 0 },
      count: 4,
      spread: 1,
      minSpeed: 1,
      maxSpeed: 2,
      minLife: 1,
      maxLife: 1,
      minSize: 0.1,
      maxSize: 0.1,
      color: [1, 1, 1],
    });
    system.step(0.5);
    system.emit({
      origin: { x: 5, y: 1, z: 0 },
      count: 5,
      spread: 1,
      minSpeed: 1,
      maxSpeed: 2,
      minLife: 1,
      maxLife: 1,
      minSize: 0.1,
      maxSize: 0.1,
      color: [0, 1, 1],
    });

    expect(system.count).toBe(6);
    let fresh = 0;
    for (let i = 0; i < system.count; i++) {
      if (system.at(i).age === 0) {
        fresh++;
      }
    }
    expect(fresh).toBe(5);
  });
});

describe('goalExplosionPush', () => {
  it('pushes nearby players away from the goal and leaves distant players alone', () => {
    const close = goalExplosionPush({ x: 32, y: 1, z: 0 }, { x: 26, y: 0, z: 0 }, 18, 12);
    const far = goalExplosionPush({ x: 32, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, 18, 12);

    expect(close.x).toBeLessThan(-3);
    expect(close.y).toBeGreaterThan(1);
    expect(close.z).toBeCloseTo(0);
    expect(far).toEqual({ x: 0, y: 0, z: 0 });
  });
});
