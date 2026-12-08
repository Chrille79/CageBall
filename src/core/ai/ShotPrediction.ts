import type { Vec3 } from '../math/Vec3';

/** Where and when a rolling or flying ball passes a line across the pitch. */
export interface LineCrossing {
  /** Seconds until the ball is there. */
  readonly time: number;
  /** Where along the line, sideways on the pitch. */
  readonly z: number;
}

/**
 * Works out where the ball passes the line at `lineX`, if it keeps its speed and direction.
 * Gives nothing when the ball is not on its way there. Bounces and friction are left out:
 * good enough for a shot, which is fast and over in a moment.
 */
export function predictCrossing(
  ballPosition: Vec3,
  ballVelocity: Vec3,
  lineX: number,
): LineCrossing | undefined {
  const distance = lineX - ballPosition.x;
  if (Math.abs(ballVelocity.x) < 0.001 || distance * ballVelocity.x < 0) {
    return undefined;
  }

  const time = distance / ballVelocity.x;
  return { time, z: ballPosition.z + ballVelocity.z * time };
}
