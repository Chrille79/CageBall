import type { ArenaSurfaceKind } from '../arena/ArenaSurfaceKind';

/** Describes one bounce of the ball against the arena. */
export interface BounceInfo {
  /** What the ball hit. */
  readonly surface: ArenaSurfaceKind;
  /** How fast the ball hit the surface, in meters per second. */
  readonly impactSpeed: number;
  /** How hard the bounce was, from 0 (barely counts) to 1 (full power). Handy for volume and shake. */
  readonly strength: number;
}
