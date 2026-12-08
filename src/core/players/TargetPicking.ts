import type { Vec3 } from '../math/Vec3';

const RADIANS_TO_DEGREES = 180 / Math.PI;

/**
 * Finds the point that lies most exactly in a direction along the ground, seen from `from`.
 * Points further off than `maxAngleDegrees`, or closer than `minDistance`, do not count.
 * Returns the index of the point, or -1 when none fits.
 */
export function pickInDirection(
  from: Vec3,
  direction: Vec3,
  candidates: readonly Vec3[],
  maxAngleDegrees: number,
  minDistance = 1,
): number {
  const directionLength = Math.hypot(direction.x, direction.z);
  if (directionLength < 0.0001) {
    return -1;
  }

  let best = -1;
  let bestAngle = maxAngleDegrees;
  candidates.forEach((candidate, index) => {
    const x = candidate.x - from.x;
    const z = candidate.z - from.z;
    const distance = Math.hypot(x, z);
    if (distance <= minDistance) {
      return;
    }

    const cosine = (x * direction.x + z * direction.z) / (distance * directionLength);
    const angle = Math.acos(Math.min(1, Math.max(-1, cosine))) * RADIANS_TO_DEGREES;
    if (angle < bestAngle) {
      bestAngle = angle;
      best = index;
    }
  });

  return best;
}

/**
 * Finds the point closest to `target` along the ground.
 * Returns its index, or -1 when there are no points.
 */
export function pickClosest(target: Vec3, candidates: readonly Vec3[]): number {
  let best = -1;
  let bestDistance = Infinity;
  candidates.forEach((candidate, index) => {
    const x = candidate.x - target.x;
    const z = candidate.z - target.z;
    const distance = x * x + z * z;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}
