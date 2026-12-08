/**
 * Charging a shot by holding the button. A quick tap shoots at once with the lowest power,
 * holding builds up power until it is full, and letting go shoots.
 * Charging only starts when the button goes down while the player has the ball,
 * and it is called off if the ball is lost before the button is let go.
 */
export class ShotCharge {
  private isCharging = false;
  private currentLevel = 0;

  /** Seconds of holding to reach full power. Can be changed while the game runs. */
  chargeTime: number;

  constructor(chargeTime: number) {
    this.chargeTime = chargeTime;
  }

  /** True while the button is held for a shot. */
  get charging(): boolean {
    return this.isCharging;
  }

  /** How much power is built up, from 0 (a tap) to 1 (full). 0 when not charging. */
  get level(): number {
    return this.currentLevel;
  }

  /**
   * Moves time forward. `pressed` is true only on the frame the button went down,
   * `held` for as long as it is down, and `canShoot` while the player has the ball and may kick.
   * Returns the power, from 0 to 1, on the frame the shot should go off. Otherwise undefined.
   */
  update(deltaTime: number, pressed: boolean, held: boolean, canShoot: boolean): number | undefined {
    if (pressed && canShoot && !this.isCharging) {
      this.isCharging = true;
      this.currentLevel = 0;
    }

    if (!this.isCharging) {
      return undefined;
    }

    if (!canShoot) {
      this.cancel();
      return undefined;
    }

    if (held) {
      this.currentLevel = Math.min(1, this.currentLevel + deltaTime / Math.max(this.chargeTime, 0.001));
      return undefined;
    }

    const power = this.currentLevel;
    this.cancel();
    return power;
  }

  /** Forgets a shot that is being charged, for example when the person switches player. */
  cancel(): void {
    this.isCharging = false;
    this.currentLevel = 0;
  }
}
