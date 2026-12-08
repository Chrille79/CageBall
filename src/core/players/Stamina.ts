import { Signal } from '../Signal';

/** How sprint energy runs out and comes back. All times are in seconds. */
export interface StaminaTimings {
  /** How long a full bar lasts while sprinting. */
  readonly sprintTime: number;
  /** How long an empty bar takes to fill up again. */
  readonly refillTime: number;
  /** Wait after the last sprint before the bar starts to fill. */
  readonly refillDelay: number;
  /** After running dry, the bar must be back at this level (0 to 1) before the player can sprint again. */
  readonly restartLevel: number;
}

/**
 * The sprint bar for one player. Sprinting drains it, resting fills it.
 * When it runs dry the player cannot sprint until it has filled up a bit.
 */
export class Stamina {
  private currentLevel = 1;
  private worn = false;
  private restLeft = 0;

  /** Raised when the bar runs dry. */
  readonly ranOut = new Signal<void>();

  /** Raised when a player who ran dry can sprint again. */
  readonly restored = new Signal<void>();

  /** Can be swapped while the game runs, so the settings panel takes effect at once. */
  timings: StaminaTimings;

  constructor(timings: StaminaTimings) {
    this.timings = timings;
  }

  /** How full the bar is, from 0 (empty) to 1 (full). */
  get level(): number {
    return this.currentLevel;
  }

  /** True after the bar ran dry, until it has filled up to the restart level. */
  get exhausted(): boolean {
    return this.worn;
  }

  /**
   * Moves time forward. `wantsToSprint` is true when the player holds sprint and is running.
   * Returns whether the player actually sprints during this step.
   */
  tick(deltaTime: number, wantsToSprint: boolean): boolean {
    const { sprintTime, refillTime, refillDelay, restartLevel } = this.timings;

    if (wantsToSprint && !this.worn) {
      this.currentLevel -= deltaTime / Math.max(sprintTime, 0.001);
      this.restLeft = refillDelay;
      if (this.currentLevel <= 0) {
        this.currentLevel = 0;
        this.worn = true;
        this.ranOut.emit();
      }
      return true;
    }

    let refill = deltaTime;
    if (this.restLeft > 0) {
      const waited = Math.min(this.restLeft, refill);
      this.restLeft -= waited;
      refill -= waited;
    }

    this.currentLevel = Math.min(1, this.currentLevel + refill / Math.max(refillTime, 0.001));
    if (this.worn && this.currentLevel >= Math.min(restartLevel, 1)) {
      this.worn = false;
      this.restored.emit();
    }
    return false;
  }

  /** Fills the bar at once, for example at kickoff. */
  refill(): void {
    this.currentLevel = 1;
    this.restLeft = 0;
    if (this.worn) {
      this.worn = false;
      this.restored.emit();
    }
  }
}
