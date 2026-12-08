import type { Vec3 } from '../math/Vec3';
import type { ArenaSurfaceKind } from './ArenaSurfaceKind';

/** One collision box of the arena, in arena-local space. It can be turned around the up axis. */
export class ArenaBox {
  readonly name: string;
  readonly kind: ArenaSurfaceKind;
  readonly center: Vec3;
  readonly size: Vec3;

  /**
   * Rotation around the up axis in degrees, counted the same way as in the
   * Unity prototype: a box with yaw 90 has its local Z axis pointing along world X.
   */
  readonly yawDegrees: number;

  constructor(name: string, kind: ArenaSurfaceKind, center: Vec3, size: Vec3, yawDegrees = 0) {
    this.name = name;
    this.kind = kind;
    this.center = center;
    this.size = size;
    this.yawDegrees = yawDegrees;
  }

  contains(point: Vec3): boolean {
    const yaw = (this.yawDegrees * Math.PI) / 180;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const dx = point.x - this.center.x;
    const dy = point.y - this.center.y;
    const dz = point.z - this.center.z;
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    return (
      Math.abs(localX) <= this.size.x * 0.5 &&
      Math.abs(dy) <= this.size.y * 0.5 &&
      Math.abs(localZ) <= this.size.z * 0.5
    );
  }
}
