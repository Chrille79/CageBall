/** What a button press turned out to be. */
export type PressKind = 'tap' | 'hold';

/**
 * Tells a quick tap from a button held down. A press that is let go before `holdTime` is a tap,
 * and counts when it is let go. A press still down at `holdTime` is a hold, and counts at once,
 * without waiting for the button to be let go. Only presses that start while `allowed`
 * count, and a press is forgotten if `allowed` stops before it is decided.
 */
export class TapOrHold {
  private isPressed = false;
  private heldFor = 0;

  /** Seconds the button must be held for a hold. Can be changed while the game runs. */
  holdTime: number;

  constructor(holdTime: number) {
    this.holdTime = holdTime;
  }

  /** True while a press has started and is not decided yet. */
  get deciding(): boolean {
    return this.isPressed;
  }

  /**
   * Moves time forward. `pressed` is true only on the frame the button went down, `held`
   * for as long as it is down. Returns what the press was on the frame it is decided.
   */
  update(deltaTime: number, pressed: boolean, held: boolean, allowed: boolean): PressKind | undefined {
    if (pressed && allowed && !this.isPressed) {
      this.isPressed = true;
      this.heldFor = 0;
    }

    if (!this.isPressed) {
      return undefined;
    }

    if (!allowed) {
      this.cancel();
      return undefined;
    }

    if (!held) {
      this.cancel();
      return 'tap';
    }

    this.heldFor += deltaTime;
    if (this.heldFor >= this.holdTime) {
      this.cancel();
      return 'hold';
    }
    return undefined;
  }

  /** Forgets a press that is not decided yet. */
  cancel(): void {
    this.isPressed = false;
    this.heldFor = 0;
  }
}
