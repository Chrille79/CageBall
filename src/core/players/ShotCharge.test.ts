import { describe, expect, it } from 'vitest';
import { ShotCharge } from './ShotCharge';

const CHARGE_TIME = 0.8;
const STEP = 1 / 60;

/** Holds the button for a while, frame by frame. Returns what the last frame gave. */
function hold(charge: ShotCharge, seconds: number, canShoot = true): number | undefined {
  let result: number | undefined;
  for (let time = 0; time < seconds - 1e-9; time += STEP) {
    result = charge.update(STEP, false, true, canShoot);
  }
  return result;
}

describe('ShotCharge', () => {
  it('shoots at the lowest power when the button is tapped within one frame', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    expect(charge.update(STEP, true, false, true)).toBe(0);
    expect(charge.charging).toBe(false);
  });

  it('builds up power while held and shoots when let go', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    expect(charge.update(STEP, true, true, true)).toBeUndefined();
    expect(hold(charge, CHARGE_TIME / 2 - STEP)).toBeUndefined();
    expect(charge.charging).toBe(true);
    expect(charge.level).toBeCloseTo(0.5, 2);

    const power = charge.update(STEP, false, false, true);
    expect(power).toBeCloseTo(0.5, 2);
    expect(charge.charging).toBe(false);
    expect(charge.level).toBe(0);
  });

  it('stops at full power however long the button is held', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    charge.update(STEP, true, true, true);
    hold(charge, CHARGE_TIME * 3);

    expect(charge.level).toBe(1);
    expect(charge.update(STEP, false, false, true)).toBe(1);
  });

  it('does not start without the ball, not even when the ball arrives while held', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    expect(charge.update(STEP, true, true, false)).toBeUndefined();
    expect(hold(charge, 0.3, true)).toBeUndefined();
    expect(charge.update(STEP, false, false, true)).toBeUndefined();
    expect(charge.charging).toBe(false);
  });

  it('is called off when the ball is lost while charging', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    charge.update(STEP, true, true, true);
    hold(charge, 0.3);
    expect(charge.update(STEP, false, true, false)).toBeUndefined();
    expect(charge.charging).toBe(false);

    // Letting go afterwards shoots nothing, even with the ball back.
    expect(charge.update(STEP, false, false, true)).toBeUndefined();
  });

  it('can be cancelled from outside', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    charge.update(STEP, true, true, true);
    hold(charge, 0.3);
    charge.cancel();

    expect(charge.charging).toBe(false);
    expect(charge.update(STEP, false, false, true)).toBeUndefined();
  });

  it('follows a changed charge time at once', () => {
    const charge = new ShotCharge(CHARGE_TIME);

    charge.update(STEP, true, true, true);
    charge.chargeTime = 0.1;
    hold(charge, 0.1);

    expect(charge.level).toBe(1);
  });
});
