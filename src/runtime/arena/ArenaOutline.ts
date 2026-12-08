import { Vector3 } from 'three/webgpu';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import { at } from './MeshBuilder';

/**
 * The outline of the pitch seen from above: a rectangle with rounded corners.
 * Gives closed loops of points that the arena's meshes are built from.
 */
export class ArenaOutline {
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly cornerRadius: number;
  readonly cornerSegments: number;
  readonly hasGoals: boolean;
  readonly goalHalfWidth: number;

  constructor(dimensions: ArenaDimensions) {
    this.halfLength = dimensions.length * 0.5;
    this.halfWidth = dimensions.width * 0.5;
    this.cornerRadius = dimensions.effectiveCornerRadius;
    this.cornerSegments =
      this.cornerRadius > 0.001 ? Math.max(1, Math.round(dimensions.cornerSegments)) : 1;
    this.hasGoals = dimensions.hasGoals;
    this.goalHalfWidth = dimensions.effectiveGoalWidth * 0.5;
  }

  /**
   * The outline as a closed loop of points at one height, moved outwards by `offset` meters
   * (negative moves it inwards). Every corner gets the same number of points no matter the
   * offset, so two loops can always be joined into a band.
   */
  loop(offset: number, y: number, segments: number): Vector3[] {
    const halfX = this.halfLength + offset;
    const halfZ = this.halfWidth + offset;
    const radius = Math.max(0, this.cornerRadius + offset);
    const points: Vector3[] = [];
    for (let corner = 0; corner < 4; corner++) {
      const signX = corner === 0 || corner === 3 ? 1 : -1;
      const signZ = corner < 2 ? 1 : -1;
      const centerX = signX * (halfX - radius);
      const centerZ = signZ * (halfZ - radius);
      for (let i = 0; i <= segments; i++) {
        const angle = (corner + i / segments) * Math.PI * 0.5;
        points.push(
          new Vector3(centerX + Math.cos(angle) * radius, y, centerZ + Math.sin(angle) * radius),
        );
      }
    }

    return points;
  }

  /**
   * The outline used for walls: the same as `loop` with the pitch's own corner segments,
   * plus a point at every goal post, so that the stretch between the posts can be left open.
   */
  wallLoop(offset: number, y: number): Vector3[] {
    const loop = this.loop(offset, y, this.cornerSegments);
    if (!this.hasGoals) {
      return loop;
    }

    const half = loop.length / 2;
    const x = this.halfLength + offset;
    return [
      ...loop.slice(0, half),
      new Vector3(-x, y, this.goalHalfWidth),
      new Vector3(-x, y, -this.goalHalfWidth),
      ...loop.slice(half),
      new Vector3(x, y, -this.goalHalfWidth),
      new Vector3(x, y, this.goalHalfWidth),
    ];
  }

  /** True for the two edges of a wall loop that run between a pair of goal posts. */
  isGoalMouth = (edge: number): boolean => {
    if (!this.hasGoals) {
      return false;
    }

    const half = 2 * (this.cornerSegments + 1);
    return edge === half || edge === 2 * half + 2;
  };
}

/** The distance along a closed loop to each point. The last extra value is the whole way around. */
export function distancesAlong(loop: readonly Vector3[]): number[] {
  const distances = [0];
  for (let i = 0; i < loop.length; i++) {
    const previous = distances[i] ?? 0;
    distances.push(previous + at(loop, i).distanceTo(at(loop, (i + 1) % loop.length)));
  }
  return distances;
}

/** The point a given distance along a closed loop. */
export function pointAlong(
  loop: readonly Vector3[],
  distances: readonly number[],
  distance: number,
): Vector3 {
  for (let i = 0; i < loop.length; i++) {
    const start = distances[i] ?? 0;
    const end = distances[i + 1] ?? 0;
    const segment = end - start;
    if (distance <= end && segment > 0.0001) {
      return at(loop, i)
        .clone()
        .lerp(at(loop, (i + 1) % loop.length), (distance - start) / segment);
    }
  }

  return at(loop, 0).clone();
}
