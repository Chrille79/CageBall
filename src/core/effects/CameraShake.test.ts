import { describe, expect, it } from 'vitest';
import { shakeOffset } from './CameraShake';

const limits = { distance: 0.4, roll: 2, speed: 15 };

describe('shakeOffset', () => {
  it('does not move the camera without trauma', () => {
    expect(shakeOffset(0, 1.234, limits)).toEqual({ x: 0, y: 0, roll: 0 });
  });

  it('stays inside the limits at full trauma', () => {
    const maxRoll = (limits.roll * Math.PI) / 180;
    for (let time = 0; time < 5; time += 0.013) {
      const offset = shakeOffset(1, time, limits);
      expect(Math.abs(offset.x)).toBeLessThanOrEqual(limits.distance);
      expect(Math.abs(offset.y)).toBeLessThanOrEqual(limits.distance);
      expect(Math.abs(offset.roll)).toBeLessThanOrEqual(maxRoll);
    }
  });

  it('moves over time', () => {
    const first = shakeOffset(1, 0.1, limits);
    const later = shakeOffset(1, 0.13, limits);

    expect(later.x).not.toBeCloseTo(first.x, 4);
  });

  it('gives the same offset for the same moment', () => {
    expect(shakeOffset(0.7, 2.5, limits)).toEqual(shakeOffset(0.7, 2.5, limits));
  });

  it('grows with the square of the trauma', () => {
    const full = shakeOffset(1, 0.37, limits);
    const half = shakeOffset(0.5, 0.37, limits);

    expect(half.x).toBeCloseTo(full.x * 0.25);
    expect(half.roll).toBeCloseTo(full.roll * 0.25);
  });

  it('treats trauma above one as one', () => {
    expect(shakeOffset(3, 0.8, limits)).toEqual(shakeOffset(1, 0.8, limits));
  });
});
