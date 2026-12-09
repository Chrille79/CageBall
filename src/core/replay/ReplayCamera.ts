import { easeSwing } from '../camera/CameraFraming';
import type { Vec3 } from '../math/Vec3';

/** Where the replay camera starts and ends its sweep around the goal. */
export interface ReplaySweep {
  /**
   * Around the goal, in degrees. 0 = straight out in front of the goal, looking into it.
   * 90 = out at the side of the goal, level with the goal line.
   */
  readonly startAngle: number;
  readonly endAngle: number;
  /** How far from the goal, in meters. */
  readonly startDistance: number;
  readonly endDistance: number;
  /** How high above the grass, in meters. */
  readonly startHeight: number;
  readonly endHeight: number;
  /** 0 = moves at an even pace, 1 = starts and stops softly. */
  readonly softness: number;
}

/**
 * Where the replay camera is when the replay has come `progress` of the way (0 to 1).
 * It sweeps around the goal that was scored in, which stands at `goalX` on the long axis.
 * The camera always stays on the pitch side of the goal.
 */
export function replayCameraPosition(progress: number, goalX: number, sweep: ReplaySweep): Vec3 {
  const t = easeSwing(progress, sweep.softness);
  const angle = ((sweep.startAngle + (sweep.endAngle - sweep.startAngle) * t) * Math.PI) / 180;
  const distance = sweep.startDistance + (sweep.endDistance - sweep.startDistance) * t;
  const height = sweep.startHeight + (sweep.endHeight - sweep.startHeight) * t;

  // Out of the goal is towards the middle of the pitch.
  const out = goalX >= 0 ? -1 : 1;
  return {
    x: goalX + out * Math.cos(angle) * distance,
    y: height,
    z: Math.sin(angle) * distance,
  };
}
