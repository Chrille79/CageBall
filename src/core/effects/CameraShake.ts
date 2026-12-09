/** How far the camera is pushed away from where it should be, in its own sideways, up and roll directions. */
export interface ShakeOffset {
  /** Sideways, in meters. */
  readonly x: number;
  /** Up, in meters. */
  readonly y: number;
  /** Tilt around the viewing direction, in radians. */
  readonly roll: number;
}

export interface ShakeLimits {
  /** How far the camera moves at a full shake, in meters. */
  readonly distance: number;
  /** How far the camera tilts at a full shake, in degrees. */
  readonly roll: number;
  /** How many times per second the shake goes back and forth. */
  readonly speed: number;
}

/**
 * Where a shaking camera is pushed at a moment in time. `trauma` goes from 0 (still) to 1
 * (as hard as it gets). The shake grows with the square of the trauma, so small hits stay
 * gentle and big ones are felt. The movement is a smooth wobble made of a few waves with
 * uneven speeds, so it never repeats in a way the eye notices, and the same time always
 * gives the same result.
 */
export function shakeOffset(trauma: number, time: number, limits: ShakeLimits): ShakeOffset {
  const amount = Math.max(0, Math.min(1, trauma)) ** 2;
  if (amount === 0) {
    return { x: 0, y: 0, roll: 0 };
  }

  const t = time * limits.speed * Math.PI * 2;
  return {
    x: amount * limits.distance * wobble(t, 0),
    y: amount * limits.distance * wobble(t, 1),
    roll: amount * ((limits.roll * Math.PI) / 180) * wobble(t, 2),
  };
}

/** A smooth value from -1 to 1. Each channel gets its own mix of waves. */
function wobble(t: number, channel: number): number {
  const phase = channel * 2.1;
  return (
    0.5 * Math.sin(t + phase) +
    0.3 * Math.sin(t * 1.73 + phase * 1.9) +
    0.2 * Math.sin(t * 2.91 + phase * 3.7)
  );
}
