export interface SlowMotionShape {
  /** How fast the game runs while it is slowest. 1 = normal speed, 0.25 = a quarter. */
  readonly speed: number;
  /** How many seconds the game stays at its slowest. */
  readonly holdTime: number;
  /** How many seconds it takes to speed back up to normal. */
  readonly recoverTime: number;
}

/**
 * Slows the game down for a moment, for example right after a goal. It is measured in real
 * seconds, so it ends on time however slow the game runs meanwhile.
 */
export class SlowMotion {
  private elapsed = Number.POSITIVE_INFINITY;

  /** Starts the slow motion from the beginning. */
  start(): void {
    this.elapsed = 0;
  }

  /** Ends the slow motion at once. */
  stop(): void {
    this.elapsed = Number.POSITIVE_INFINITY;
  }

  /** Moves on by real seconds. */
  step(realDeltaTime: number): void {
    this.elapsed += Math.max(0, realDeltaTime);
  }

  /** How fast the game should run right now: 1 is normal speed. */
  timeScale(shape: SlowMotionShape): number {
    return slowMotionScale(this.elapsed, shape);
  }
}

/** How fast the game runs `elapsed` real seconds after the slow motion started. */
export function slowMotionScale(elapsed: number, shape: SlowMotionShape): number {
  const slowest = Math.max(0, Math.min(1, shape.speed));
  if (elapsed < 0 || slowest >= 1) {
    return 1;
  }
  if (elapsed < shape.holdTime) {
    return slowest;
  }

  const recovering = elapsed - shape.holdTime;
  if (shape.recoverTime <= 0 || recovering >= shape.recoverTime) {
    return 1;
  }

  // Eases back up: slowly at first, then faster.
  const progress = recovering / shape.recoverTime;
  return slowest + (1 - slowest) * progress * progress;
}
