import type { Vec3 } from '../math/Vec3';

/** Where a ball has to be, seen from a player's feet, for a header or a bicycle kick. In meters. */
export interface HighBallZone {
  /** Lowest height of the ball's center above the feet. */
  readonly minHeight: number;
  /** Highest height of the ball's center above the feet. */
  readonly maxHeight: number;
  /** Farthest the ball may be from the player along the ground. */
  readonly reach: number;
}

/** True when the ball is inside the zone around a player standing at `feet`. */
export function inHighBallZone(feet: Vec3, ball: Vec3, zone: HighBallZone): boolean {
  const height = ball.y - feet.y;
  if (height < zone.minHeight || height > zone.maxHeight) {
    return false;
  }

  const x = ball.x - feet.x;
  const z = ball.z - feet.z;
  return x * x + z * z <= zone.reach * zone.reach;
}

/**
 * Remembers a button press for a short while, so that a press a moment too early still counts
 * when the ball arrives. A new press starts the wait over.
 */
export class BufferedPress {
  private timeLeft = 0;

  /** How long a press is remembered, in seconds. Can be changed while the game runs. */
  window: number;

  constructor(window: number) {
    this.window = window;
  }

  /** True while a press is waiting to be used. */
  get waiting(): boolean {
    return this.timeLeft > 0;
  }

  press(): void {
    // A press always counts at least on the frame it happens, even with no waiting time.
    this.timeLeft = Math.max(this.window, Number.EPSILON);
  }

  /** Moves time forward. Call after trying to use the press this frame. */
  tick(deltaTime: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - deltaTime);
  }

  /** Uses up the press. */
  clear(): void {
    this.timeLeft = 0;
  }
}
