import { describe, expect, it } from 'vitest';
import { LoadProgress } from './LoadProgress';

describe('LoadProgress', () => {
  it('starts at nothing and ends at everything', () => {
    const progress = new LoadProgress();
    const a = progress.add();
    const b = progress.add();
    expect(progress.fraction).toBe(0);

    a.finish();
    b.finish();
    expect(progress.fraction).toBe(1);
  });

  it('lets big files count more than small ones', () => {
    const progress = new LoadProgress();
    const big = progress.add();
    const small = progress.add();
    big.report(0, 900);
    small.report(0, 100);

    small.finish();
    expect(progress.fraction).toBeCloseTo(0.1);

    big.report(450, 900);
    expect(progress.fraction).toBeCloseTo(0.55);
  });

  it('counts a file of unknown size as an average file', () => {
    const progress = new LoadProgress();
    const known = progress.add();
    const unknown = progress.add();
    known.report(100, 200);
    expect(progress.fraction).toBeCloseTo(0.25);

    unknown.finish();
    expect(progress.fraction).toBeCloseTo(0.75);
  });

  it('never goes back when a big file turns up late', () => {
    const progress = new LoadProgress();
    const first = progress.add();
    const late = progress.add();
    first.report(100, 100);
    const before = progress.fraction;

    late.report(0, 10_000);
    expect(progress.fraction).toBe(before);
  });

  it('only shows a full bar when everything is done', () => {
    const progress = new LoadProgress();
    const a = progress.add();
    const b = progress.add();
    a.report(100, 100);
    b.report(100, 100);
    expect(progress.fraction).toBeLessThan(1);

    a.finish();
    b.finish();
    expect(progress.fraction).toBe(1);
  });

  it('tells listeners when it grows', () => {
    const progress = new LoadProgress();
    const seen: number[] = [];
    progress.changed.subscribe((fraction) => seen.push(fraction));
    const task = progress.add(100);
    task.report(50);
    task.finish();
    expect(seen).toEqual([0.5, 1]);
  });

  it('does not count more than a file holds', () => {
    const progress = new LoadProgress();
    const a = progress.add();
    progress.add(100);
    a.report(500, 100);
    expect(progress.fraction).toBeCloseTo(0.5);
  });
});
