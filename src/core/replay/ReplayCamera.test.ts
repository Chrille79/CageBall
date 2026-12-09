import { describe, expect, it } from 'vitest';
import { replayCameraPosition, type ReplaySweep } from './ReplayCamera';

const sweep: ReplaySweep = {
  startAngle: 60,
  endAngle: 20,
  startDistance: 20,
  endDistance: 8,
  startHeight: 9,
  endHeight: 2,
  softness: 1,
};

describe('replayCameraPosition', () => {
  it('starts at the start of the sweep', () => {
    const position = replayCameraPosition(0, 30, sweep);
    const angle = (60 * Math.PI) / 180;

    expect(position.x).toBeCloseTo(30 - Math.cos(angle) * 20);
    expect(position.y).toBeCloseTo(9);
    expect(position.z).toBeCloseTo(Math.sin(angle) * 20);
  });

  it('ends at the end of the sweep', () => {
    const position = replayCameraPosition(1, 30, sweep);
    const angle = (20 * Math.PI) / 180;

    expect(position.x).toBeCloseTo(30 - Math.cos(angle) * 8);
    expect(position.y).toBeCloseTo(2);
    expect(position.z).toBeCloseTo(Math.sin(angle) * 8);
  });

  it('stays on the pitch side of either goal', () => {
    expect(replayCameraPosition(0.5, 30, sweep).x).toBeLessThan(30);
    expect(replayCameraPosition(0.5, -30, sweep).x).toBeGreaterThan(-30);
  });

  it('mirrors the sweep for the other goal', () => {
    const east = replayCameraPosition(0.3, 30, sweep);
    const west = replayCameraPosition(0.3, -30, sweep);

    expect(west.x).toBeCloseTo(-east.x);
    expect(west.y).toBeCloseTo(east.y);
    expect(west.z).toBeCloseTo(east.z);
  });

  it('starts and stops softly', () => {
    const soft = replayCameraPosition(0.1, 30, sweep);
    const even = replayCameraPosition(0.1, 30, { ...sweep, softness: 0 });

    // A soft start has moved less of the way down than an even one.
    expect(soft.y).toBeGreaterThan(even.y);
  });

  it('holds still outside the sweep', () => {
    expect(replayCameraPosition(-1, 30, sweep)).toEqual(replayCameraPosition(0, 30, sweep));
    expect(replayCameraPosition(2, 30, sweep)).toEqual(replayCameraPosition(1, 30, sweep));
  });
});
