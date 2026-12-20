import { describe, expect, it } from 'vitest';
import { resolveShotAim, type ShotAimOptions } from './ShotAim';

const defaults: ShotAimOptions = {
  assistAngle: 25,
  assistStrength: 0.9,
  postInset: 0.5,
  freeLength: 12,
};

describe('resolveShotAim', () => {
  it('keeps shots aimed between the posts exact for corner placement', () => {
    const from = { x: 8, y: 0, z: 0 };
    // Aim at z = +2 on the goal line at x = 20 (inside goalHalfWidth = 3.5).
    const res = resolveShotAim(from, { x: 12, y: 0, z: 2 }, 20, 3.5, defaults);
    expect(res.onGoal).toBe(true);
    expect(res.aimPoint.x).toBeCloseTo(20);
    expect(res.aimPoint.z).toBeCloseTo(2);
  });

  it('pulls a slightly wide shot smoothly inside the nearer corner', () => {
    const from = { x: 8, y: 0, z: 0 };
    // Aiming at z = +5.5 at x = 20 is ~10 degrees outside the right post (z = 3.5).
    const res = resolveShotAim(from, { x: 12, y: 0, z: 5.5 }, 20, 3.5, defaults);
    expect(res.onGoal).toBe(true);
    expect(res.aimPoint.z).toBeGreaterThan(2.5);
    expect(res.aimPoint.z).toBeLessThanOrEqual(3.5);
  });

  it('works symmetrically for the away team attacking negative X', () => {
    const from = { x: -8, y: 0, z: 0 };
    // Aiming slightly wide of the negative-Z post at x = -20.
    const res = resolveShotAim(from, { x: -12, y: 0, z: -5.5 }, -20, 3.5, defaults);
    expect(res.onGoal).toBe(true);
    expect(res.aimPoint.x).toBeCloseTo(-20);
    expect(res.aimPoint.z).toBeLessThan(-2.5);
    expect(res.aimPoint.z).toBeGreaterThanOrEqual(-3.5);
  });

  it('leaves shots aimed clearly away from goal free for wall bank shots', () => {
    const from = { x: 8, y: 0, z: 0 };
    // Aim straight sideways towards the wall (+Z).
    const res = resolveShotAim(from, { x: 0, y: 0, z: 1 }, 20, 3.5, defaults);
    expect(res.onGoal).toBe(false);
    expect(res.direction.x).toBeCloseTo(0);
    expect(res.direction.z).toBeCloseTo(1);
    expect(res.aimPoint.z).toBeCloseTo(12);
  });

  it('turns off assist cleanly when assistAngle or assistStrength is zero', () => {
    const from = { x: 8, y: 0, z: 0 };
    const offAngle = resolveShotAim(from, { x: 12, y: 0, z: 5.5 }, 20, 3.5, {
      ...defaults,
      assistAngle: 0,
    });
    expect(offAngle.onGoal).toBe(false);

    const offStrength = resolveShotAim(from, { x: 12, y: 0, z: 5.5 }, 20, 3.5, {
      ...defaults,
      assistStrength: 0,
    });
    expect(offStrength.onGoal).toBe(false);
  });
});
