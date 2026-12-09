import type { Vec3 } from '../math/Vec3';

/** How the ball flies, the same way the physics moves it. */
export interface BallFlight {
  /** How hard the ball is pulled down, in meters per second squared. Positive. */
  readonly gravity: number;
  /** How fast the air slows the ball, the physics engine's linear damping. */
  readonly drag: number;
  /** The length of one physics step, in seconds. */
  readonly step: number;
}

/** A kick worked out for a lofted ball. */
export interface LoftedKick {
  readonly velocity: Vec3;
  /** How long the ball is in the air until it reaches the target, in seconds. */
  readonly time: number;
}

/**
 * The kick that sends a ball in an arc from `from` to land exactly on `to`, rising about
 * `peak` meters above the start on the way. The arc is worked out step by step the way the
 * physics moves the ball: gravity first, then the air slows it, then it moves.
 */
export function loftedKick(from: Vec3, to: Vec3, peak: number, flight: BallFlight): LoftedKick {
  const { gravity, drag, step } = flight;
  const x = to.x - from.x;
  const z = to.z - from.z;
  const distance = Math.hypot(x, z);
  const rise = to.y - from.y;

  // How long the flight takes without air, for an arc that tops out at the wanted height.
  const top = Math.max(peak, rise + 0.25, 0.25);
  const up = Math.sqrt((2 * top) / gravity);
  const down = Math.sqrt((2 * (top - rise)) / gravity);
  const steps = Math.max(1, Math.round((up + down) / step));

  // Every step keeps this much of the speed.
  const kept = 1 / (1 + step * drag);

  // Along the ground the speed only fades: after step i it is the start speed times kept^i.
  // The height also falls by gravity, which is worked out by moving a ball kicked flat.
  let fade = 0;
  let keptPower = 1;
  let fallSpeed = 0;
  let fall = 0;
  for (let i = 0; i < steps; i++) {
    keptPower *= kept;
    fade += keptPower;
    fallSpeed = (fallSpeed - gravity * step) * kept;
    fall += fallSpeed * step;
  }

  const along = distance > 0 ? distance / (step * fade) : 0;
  const upSpeed = (rise - fall) / (step * fade);
  return {
    velocity: {
      x: distance > 0 ? (x / distance) * along : 0,
      y: upSpeed,
      z: distance > 0 ? (z / distance) * along : 0,
    },
    time: steps * step,
  };
}
