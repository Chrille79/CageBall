import { describe, expect, it } from 'vitest';
import { leadGroundPass, PassHold } from './PassAim';

describe('PassHold', () => {
  it('aims while ground pass is held and fires on release', () => {
    const hold = new PassHold();
    expect(hold.aiming).toBeUndefined();

    expect(hold.update(true, true, false, false, true)).toBeUndefined();
    expect(hold.aiming).toBe('ground');

    expect(hold.update(false, true, false, false, true)).toBeUndefined();
    expect(hold.aiming).toBe('ground');

    expect(hold.update(false, false, false, false, true)).toBe('ground');
    expect(hold.aiming).toBeUndefined();
  });

  it('aims while lofted pass is held and fires on release', () => {
    const hold = new PassHold();
    expect(hold.update(false, false, true, true, true)).toBeUndefined();
    expect(hold.aiming).toBe('lofted');

    expect(hold.update(false, false, false, false, true)).toBe('lofted');
    expect(hold.aiming).toBeUndefined();
  });

  it('switches cleanly from ground aim to lofted aim when RB is pressed', () => {
    const hold = new PassHold();
    hold.update(true, true, false, false, true);
    expect(hold.aiming).toBe('ground');

    hold.update(false, true, true, true, true);
    expect(hold.aiming).toBe('lofted');

    expect(hold.update(false, true, false, false, true)).toBe('lofted');
  });

  it('cancels without firing if the player loses the ball while aiming', () => {
    const hold = new PassHold();
    hold.update(true, true, false, false, true);
    expect(hold.aiming).toBe('ground');

    expect(hold.update(false, true, false, false, false)).toBeUndefined();
    expect(hold.aiming).toBeUndefined();
    expect(hold.update(false, false, false, false, true)).toBeUndefined();
  });

  it('fires immediately on a single-frame tap', () => {
    const hold = new PassHold();
    expect(hold.update(true, false, false, false, true)).toBe('ground');
    expect(hold.aiming).toBeUndefined();
  });
});

describe('leadGroundPass', () => {
  it('returns the teammate position unchanged when standing still or lead is zero', () => {
    const target = { x: 10, y: 0, z: 0 };
    expect(leadGroundPass({ x: 0, y: 0, z: 0 }, target, { x: 0, y: 0, z: 0 }, 18, 5, 0.7)).toEqual(
      target,
    );
    expect(leadGroundPass({ x: 0, y: 0, z: 0 }, target, { x: 0, y: 0, z: 8 }, 18, 5, 0)).toEqual(
      target,
    );
  });

  it('leads ahead of a teammate running across the pitch', () => {
    const aimed = leadGroundPass(
      { x: 0, y: 0, z: 0 },
      { x: 18, y: 0, z: 0 },
      { x: 0, y: 0, z: 8 },
      18,
      0,
      0.7,
    );
    // Travel time is ~1s, so lead should put the target ~5.6m ahead in +Z.
    expect(aimed.x).toBeCloseTo(18);
    expect(aimed.z).toBeGreaterThan(5);
    expect(aimed.z).toBeLessThan(7);
  });

  it('caps lead time for very distant teammates', () => {
    const aimed = leadGroundPass(
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
      { x: 0, y: 0, z: 10 },
      18,
      0,
      1,
      1.2,
    );
    expect(aimed.z).toBeCloseTo(12);
  });
});
