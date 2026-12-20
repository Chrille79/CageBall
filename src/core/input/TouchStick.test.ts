import { describe, expect, it } from 'vitest';
import { touchAimDrag, virtualStick } from './TouchStick';

describe('virtualStick', () => {
  it('stays zero inside the deadzone', () => {
    const out = virtualStick(5, -3, 60, 0.15, 0.85);
    expect(out.x).toBe(0);
    expect(out.y).toBe(0);
    expect(out.magnitude).toBe(0);
    expect(out.sprinting).toBe(false);
  });

  it('converts screen-up (-dy) to positive y and clamps the knob at maxRadius', () => {
    const out = virtualStick(0, -120, 60, 0.15, 0.85);
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeCloseTo(1);
    expect(out.knobX).toBeCloseTo(0);
    expect(out.knobY).toBeCloseTo(-60);
    expect(out.sprinting).toBe(true);
  });

  it('does not trigger auto-sprint at medium push, only past threshold', () => {
    const mid = virtualStick(36, 0, 60, 0.15, 0.85); // raw = 0.6
    expect(mid.x).toBeGreaterThan(0.4);
    expect(mid.sprinting).toBe(false);

    const rim = virtualStick(54, 0, 60, 0.15, 0.85); // raw = 0.9
    expect(rim.sprinting).toBe(true);
  });
});

describe('touchAimDrag', () => {
  it('returns undefined when the thumb barely moved (so taps use left stick)', () => {
    expect(touchAimDrag(0, 0, 50, 12)).toBeUndefined();
    expect(touchAimDrag(6, -6, 50, 12)).toBeUndefined();
  });

  it('returns screen-up positive aim when dragging on a button', () => {
    const aim = touchAimDrag(40, -40, 50, 12);
    expect(aim).toBeDefined();
    expect(aim!.x).toBeCloseTo(Math.SQRT1_2);
    expect(aim!.y).toBeCloseTo(Math.SQRT1_2);
  });
});
