import { describe, expect, it } from 'vitest';
import { pickFrame, replayRate } from './ReplayPlayback';

describe('replayRate', () => {
  const pace = { speed: 0.6, goalSpeed: 0.2, goalWindow: 0.5 };

  it('plays at the normal speed well before the goal', () => {
    expect(replayRate(5, 10, pace)).toBeCloseTo(0.6);
  });

  it('plays at the goal speed from the goal window to the end', () => {
    expect(replayRate(9.5, 10, pace)).toBeCloseTo(0.2);
    expect(replayRate(10, 10, pace)).toBeCloseTo(0.2);
    expect(replayRate(11, 10, pace)).toBeCloseTo(0.2);
  });

  it('slows down softly in between', () => {
    const rate = replayRate(9.35, 10, pace);

    expect(rate).toBeLessThan(0.6);
    expect(rate).toBeGreaterThan(0.2);
  });

  it('never stops completely', () => {
    expect(replayRate(10, 10, { ...pace, goalSpeed: 0 })).toBeGreaterThan(0);
  });
});

describe('pickFrame', () => {
  const times = [0, 0.1, 0.2, 0.4];
  const timeOf = (index: number): number => times[index] ?? 0;

  it('finds the two frames around a moment', () => {
    const pick = pickFrame(times.length, timeOf, 0.3);

    expect(pick.index).toBe(2);
    expect(pick.next).toBe(3);
    expect(pick.blend).toBeCloseTo(0.5);
  });

  it('lands exactly on a frame', () => {
    const pick = pickFrame(times.length, timeOf, 0.1);

    expect(pick.index).toBe(1);
    expect(pick.blend).toBeCloseTo(0);
  });

  it('gives the first frame before the recording', () => {
    expect(pickFrame(times.length, timeOf, -1)).toEqual({ index: 0, next: 0, blend: 0 });
  });

  it('gives the last frame after the recording', () => {
    expect(pickFrame(times.length, timeOf, 5)).toEqual({ index: 3, next: 3, blend: 0 });
  });

  it('copes with an empty recording', () => {
    expect(pickFrame(0, timeOf, 1)).toEqual({ index: 0, next: 0, blend: 0 });
  });
});
