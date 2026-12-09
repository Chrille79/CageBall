/**
 * A value from 0 to 1 that jumps up when something happens and then fades back to 0.
 * Used for how much the camera shakes and how bright a flash is.
 */
export class Pulse {
  private current = 0;

  /** How strong the pulse is right now, from 0 to 1. */
  get value(): number {
    return this.current;
  }

  /** Adds to the pulse. Several hits close together add up, but never past 1. */
  add(amount: number): void {
    if (amount > 0) {
      this.current = Math.min(1, this.current + amount);
    }
  }

  /** Raises the pulse to at least `amount`, without adding to what is already there. */
  raiseTo(amount: number): void {
    this.current = Math.max(this.current, Math.min(1, amount));
  }

  /** Fades the pulse. `fadeTime` is how many seconds a full pulse takes to fade to nothing. */
  step(deltaTime: number, fadeTime: number): void {
    this.current = fadeTime > 0 ? Math.max(0, this.current - deltaTime / fadeTime) : 0;
  }

  /** Stops the pulse at once. */
  clear(): void {
    this.current = 0;
  }
}
