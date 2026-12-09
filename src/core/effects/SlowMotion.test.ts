import { describe, expect, it } from 'vitest';
import { SlowMotion, slowMotionScale } from './SlowMotion';

const shape = { speed: 0.25, holdTime: 0.8, recoverTime: 0.4 };

describe('slowMotionScale', () => {
  it('runs at the slow speed during the hold', () => {
    expect(slowMotionScale(0, shape)).toBe(0.25);
    expect(slowMotionScale(0.79, shape)).toBe(0.25);
  });

  it('speeds back up during the recovery', () => {
    const early = slowMotionScale(0.9, shape);
    const late = slowMotionScale(1.1, shape);

    expect(early).toBeGreaterThan(0.25);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeLessThan(1);
  });

  it('is back at normal speed after the recovery', () => {
    expect(slowMotionScale(1.21, shape)).toBe(1);
    expect(slowMotionScale(10, shape)).toBe(1);
  });

  it('jumps straight back without a recovery time', () => {
    expect(slowMotionScale(0.81, { ...shape, recoverTime: 0 })).toBe(1);
  });

  it('does nothing when the slow speed is normal speed', () => {
    expect(slowMotionScale(0.1, { ...shape, speed: 1 })).toBe(1);
  });
});

describe('SlowMotion', () => {
  it('runs at normal speed until started', () => {
    expect(new SlowMotion().timeScale(shape)).toBe(1);
  });

  it('follows real time after a start', () => {
    const slow = new SlowMotion();
    slow.start();
    expect(slow.timeScale(shape)).toBe(0.25);

    slow.step(0.5);
    expect(slow.timeScale(shape)).toBe(0.25);

    slow.step(1);
    expect(slow.timeScale(shape)).toBe(1);
  });

  it('can start again from the beginning', () => {
    const slow = new SlowMotion();
    slow.start();
    slow.step(5);

    slow.start();

    expect(slow.timeScale(shape)).toBe(0.25);
  });

  it('ends at once when stopped', () => {
    const slow = new SlowMotion();
    slow.start();

    slow.stop();

    expect(slow.timeScale(shape)).toBe(1);
  });
});
