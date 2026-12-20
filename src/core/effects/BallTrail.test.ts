import { describe, expect, it } from 'vitest';
import { BallTrailHistory, ribbonSide, trailStrength } from './BallTrail';

const baseOptions = {
  lifetime: 0.4,
  minSpeed: 10,
  fullSpeed: 30,
  color: [1, 0.5, 0.1] as const,
  heat: 0,
};

describe('trailStrength', () => {
  it('stays zero below minSpeed and reaches 1 at fullSpeed', () => {
    expect(trailStrength(0, 10, 30, 0)).toBe(0);
    expect(trailStrength(10, 10, 30, 0)).toBe(0);
    expect(trailStrength(20, 10, 30, 0)).toBeCloseTo(0.5);
    expect(trailStrength(30, 10, 30, 0)).toBe(1);
    expect(trailStrength(50, 10, 30, 0)).toBe(1);
  });

  it('uses heat even when the ball is still slow', () => {
    expect(trailStrength(2, 10, 30, 0.7)).toBeCloseTo(0.7);
    expect(trailStrength(25, 10, 30, 0.2)).toBeGreaterThan(0.7);
  });
});

describe('ribbonSide', () => {
  it('returns a unit vector perpendicular to both tangent and camera direction', () => {
    const side = ribbonSide({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    expect(Math.hypot(side.x, side.y, side.z)).toBeCloseTo(1);
    expect(side.x).toBeCloseTo(0);
    expect(Math.abs(side.y)).toBeCloseTo(1);
    expect(side.z).toBeCloseTo(0);
  });

  it('falls back cleanly when the ball flies straight towards the camera', () => {
    const side = ribbonSide({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 });
    expect(Math.hypot(side.x, side.y, side.z)).toBeCloseTo(1);
    expect(Number.isNaN(side.x)).toBe(false);
  });
});

describe('BallTrailHistory', () => {
  it('grows as the ball moves and keeps sample 0 on the ball', () => {
    const history = new BallTrailHistory(16, 0.2, 5);
    history.update({ x: 0, y: 0.3, z: 0 }, 0.05, baseOptions);
    history.update({ x: 1, y: 0.3, z: 0 }, 0.05, baseOptions);
    history.update({ x: 2, y: 0.3, z: 0 }, 0.05, baseOptions);

    expect(history.samples.length).toBe(3);
    expect(history.samples[0]!.x).toBe(2);
    expect(history.samples[0]!.age).toBe(0);
    expect(history.samples[0]!.strength).toBeGreaterThan(0.4);
    expect(history.samples[2]!.x).toBe(0);
  });

  it('drops old points after their lifetime passes', () => {
    const history = new BallTrailHistory(16, 0.1, 5);
    history.update({ x: 0, y: 0, z: 0 }, 0.05, baseOptions);
    history.update({ x: 1, y: 0, z: 0 }, 0.05, baseOptions);
    history.update({ x: 1, y: 0, z: 0 }, 0.5, baseOptions);

    expect(history.samples.length).toBe(1);
    expect(history.samples[0]!.strength).toBe(0);
  });

  it('clears itself when the ball teleports, such as on a kickoff', () => {
    const history = new BallTrailHistory(16, 0.1, 4);
    history.update({ x: 10, y: 0.3, z: 0 }, 0.05, baseOptions);
    history.update({ x: 11, y: 0.3, z: 0 }, 0.05, baseOptions);
    expect(history.samples.length).toBe(2);

    // Ball jumps straight back to center spot.
    history.update({ x: 0, y: 0.3, z: 0 }, 0.05, baseOptions);
    expect(history.samples.length).toBe(1);
    expect(history.samples[0]!.x).toBe(0);
  });

  it('freezes when deltaTime is zero', () => {
    const history = new BallTrailHistory(16, 0.1, 5);
    history.update({ x: 0, y: 0, z: 0 }, 0.05, baseOptions);
    history.update({ x: 1, y: 0, z: 0 }, 0.05, baseOptions);
    const before = history.samples.map((s) => ({ ...s }));

    history.update({ x: 2, y: 0, z: 0 }, 0, baseOptions);
    expect(history.samples).toEqual(before);
  });
});
