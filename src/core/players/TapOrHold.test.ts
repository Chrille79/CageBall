import { describe, expect, it } from 'vitest';
import { TapOrHold } from './TapOrHold';

const HOLD_TIME = 0.25;
const STEP = 1 / 60;

describe('TapOrHold', () => {
  it('counts a press let go within the same frame as a tap', () => {
    const button = new TapOrHold(HOLD_TIME);

    expect(button.update(STEP, true, false, true)).toBe('tap');
    expect(button.deciding).toBe(false);
  });

  it('counts a short press as a tap when it is let go', () => {
    const button = new TapOrHold(HOLD_TIME);

    expect(button.update(STEP, true, true, true)).toBeUndefined();
    for (let i = 0; i < 5; i++) {
      expect(button.update(STEP, false, true, true)).toBeUndefined();
    }
    expect(button.update(STEP, false, false, true)).toBe('tap');
  });

  it('counts a long press as a hold at once, without waiting for it to be let go', () => {
    const button = new TapOrHold(HOLD_TIME);
    button.update(STEP, true, true, true);

    let result;
    let frames = 1;
    while (result === undefined && frames < 100) {
      result = button.update(STEP, false, true, true);
      frames++;
    }

    expect(result).toBe('hold');
    expect(frames * STEP).toBeCloseTo(HOLD_TIME + STEP, 1);
    // Letting go afterwards gives nothing more.
    expect(button.update(STEP, false, false, true)).toBeUndefined();
  });

  it('ignores a press that starts when it is not allowed', () => {
    const button = new TapOrHold(HOLD_TIME);

    expect(button.update(STEP, true, true, false)).toBeUndefined();
    expect(button.update(STEP, false, false, true)).toBeUndefined();
  });

  it('forgets a press when it stops being allowed before it is decided', () => {
    const button = new TapOrHold(HOLD_TIME);
    button.update(STEP, true, true, true);

    expect(button.update(STEP, false, true, false)).toBeUndefined();
    expect(button.update(STEP, false, false, true)).toBeUndefined();
  });
});
