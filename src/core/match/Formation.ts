import type { PlayerRole } from '../ai/AiTypes';
import type { Vec3 } from '../math/Vec3';

/** One player's place in a team's lineup. Both teams use the same formation, mirrored. */
export interface FormationSlot {
  readonly role: PlayerRole;
  /** How far up the pitch the player stands. 0 = own goal line, 0.5 = halfway line, 1 = the other goal line. */
  readonly forward: number;
  /** How far out to the side the player stands. 0 = the middle, -1 and 1 = the sidelines. */
  readonly side: number;
}

/**
 * Where a slot is on the pitch, measured from the center spot.
 * `attackDirection` is +1 for the team that attacks towards positive X, otherwise -1.
 */
export function formationPosition(
  slot: FormationSlot,
  attackDirection: 1 | -1,
  pitchLength: number,
  pitchWidth: number,
): Vec3 {
  return {
    x: attackDirection * (slot.forward - 0.5) * pitchLength,
    y: 0,
    z: attackDirection * slot.side * pitchWidth * 0.5,
  };
}
