import type { Vec3 } from '../math/Vec3';

const DEGREES_TO_RADIANS = Math.PI / 180;

/** Settings controlling how much shots pull inside the opponent's goal posts. */
export interface ShotAimOptions {
  /** Degrees outside either goal post where shot assist still helps. 0 = manual. */
  readonly assistAngle: number;
  /** How strongly an assisted shot pulls inside the post, from 0 (none) to 1 (full). */
  readonly assistStrength: number;
  /** Meters inside each post that corner-assisted shots target so they stay on frame. */
  readonly postInset?: number;
  /** Preview length in meters when not aimed towards the goal. */
  readonly freeLength?: number;
}

/** Resolved shot direction and where the aim line ends on the pitch. */
export interface ShotAimResult {
  /** Unit direction along the ground in which the shot should leave. */
  readonly direction: Vec3;
  /** World point on the grass where the aim indicator ends (on the goal line when on target). */
  readonly aimPoint: Vec3;
  /** True when the resolved shot line crosses the goal mouth between the posts. */
  readonly onGoal: boolean;
}

function wrapAngle(radians: number): number {
  let a = radians;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the final shot direction and ground aim point for a shot from `from`
 * aimed along `wantedDirection` towards the goal at `goalX`.
 *
 * - Shots already between the posts stay exact (so you can place left/right corners).
 * - Shots slightly wide of a post (within `assistAngle`) pull smoothly inside that corner.
 * - Shots aimed far away from goal (e.g. bank shots off the side wall) stay completely free.
 */
export function resolveShotAim(
  from: Vec3,
  wantedDirection: Vec3,
  goalX: number,
  goalHalfWidth: number,
  options: ShotAimOptions,
): ShotAimResult {
  const postInset = options.postInset ?? 0.5;
  const freeLength = options.freeLength ?? 14;
  const innerHalf = Math.max(0.2, goalHalfWidth - postInset);

  const toGoalCenterX = goalX - from.x;
  const toGoalCenterZ = -from.z;
  const centerAngle = Math.atan2(toGoalCenterZ, toGoalCenterX);

  const wantedLen = Math.hypot(wantedDirection.x, wantedDirection.z);
  const rawAngle =
    wantedLen > 0.0001 ? Math.atan2(wantedDirection.z, wantedDirection.x) : centerAngle;

  const relWanted = wrapAngle(rawAngle - centerAngle);
  const relNeg = wrapAngle(Math.atan2(-innerHalf - from.z, goalX - from.x) - centerAngle);
  const relPos = wrapAngle(Math.atan2(innerHalf - from.z, goalX - from.x) - centerAngle);
  const minGoalRel = Math.min(relNeg, relPos);
  const maxGoalRel = Math.max(relNeg, relPos);

  let finalRel = relWanted;
  const assistRad = Math.max(0, options.assistAngle) * DEGREES_TO_RADIANS;
  const strength = Math.max(0, Math.min(1, options.assistStrength));

  if (assistRad > 0 && strength > 0) {
    let outside = 0;
    let nearestCornerRel = relWanted;
    if (relWanted < minGoalRel) {
      outside = minGoalRel - relWanted;
      nearestCornerRel = minGoalRel;
    } else if (relWanted > maxGoalRel) {
      outside = relWanted - maxGoalRel;
      nearestCornerRel = maxGoalRel;
    }

    if (outside > 0 && outside < assistRad) {
      // Full assist across the inner 70% of the cone, fading softly to 0 at the outer edge
      // so sweeping towards a side-wall bank shot never snaps abruptly.
      const edgeFade = smoothstep(1, 0.7, outside / assistRad);
      finalRel = relWanted + (nearestCornerRel - relWanted) * strength * edgeFade;
    }
  }

  const finalAngle = centerAngle + finalRel;
  const dirX = Math.cos(finalAngle);
  const dirZ = Math.sin(finalAngle);
  const direction: Vec3 = { x: dirX, y: 0, z: dirZ };

  // Check if the ray crosses the goal line between the physical goal posts.
  if (Math.abs(dirX) > 1e-4) {
    const t = (goalX - from.x) / dirX;
    if (t > 0.2) {
      const hitZ = from.z + dirZ * t;
      if (Math.abs(hitZ) <= goalHalfWidth) {
        return {
          direction,
          aimPoint: { x: goalX, y: from.y, z: hitZ },
          onGoal: true,
        };
      }
    }
  }

  return {
    direction,
    aimPoint: {
      x: from.x + dirX * freeLength,
      y: from.y,
      z: from.z + dirZ * freeLength,
    },
    onGoal: false,
  };
}
