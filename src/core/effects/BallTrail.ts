import type { Vec3 } from '../math/Vec3';

export type RgbColor = readonly [number, number, number];

/** One point along the ball's recent path. */
export interface BallTrailSample {
  x: number;
  y: number;
  z: number;
  /** Seconds since this point was left behind by the ball. */
  age: number;
  /** How bright the trail was when the ball passed here, from 0 to 1. */
  strength: number;
  /** Extra fiery intensity from a charged shot or bicycle kick, from 0 to 1. */
  heat: number;
  r: number;
  g: number;
  b: number;
}

/** Everything needed to advance the trail by one frame. */
export interface BallTrailUpdate {
  /** How long each point lives, in seconds. */
  readonly lifetime: number;
  /** Ball speed in m/s where the trail starts to show. */
  readonly minSpeed: number;
  /** Ball speed in m/s where the trail reaches full strength. */
  readonly fullSpeed: number;
  /** Base color of the trail right now. */
  readonly color: RgbColor;
  /** Extra fiery intensity from a charged shot or bicycle kick, from 0 to 1. */
  readonly heat: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Smoothly maps ball speed and shot heat to a 0..1 trail strength. */
export function trailStrength(
  speed: number,
  minSpeed: number,
  fullSpeed: number,
  heat: number,
): number {
  let fromSpeed: number;
  if (fullSpeed <= minSpeed) {
    fromSpeed = speed >= minSpeed ? 1 : 0;
  } else {
    const t = clamp01((speed - minSpeed) / (fullSpeed - minSpeed));
    fromSpeed = t * t * (3 - 2 * t);
  }
  return Math.max(fromSpeed, clamp01(heat));
}

/**
 * Unit vector pointing sideways across a camera-facing trail ribbon at a point
 * whose path runs along `tangent` and whose camera lies along `toCamera`.
 * Falls back cleanly when the ball flies straight towards or away from the camera.
 */
export function ribbonSide(tangent: Vec3, toCamera: Vec3): Vec3 {
  let sx = toCamera.y * tangent.z - toCamera.z * tangent.y;
  let sy = toCamera.z * tangent.x - toCamera.x * tangent.z;
  let sz = toCamera.x * tangent.y - toCamera.y * tangent.x;
  let length = Math.hypot(sx, sy, sz);
  if (length > 1e-5) {
    return { x: sx / length, y: sy / length, z: sz / length };
  }

  // Tangent is parallel to the camera direction: cross with world up instead.
  sx = tangent.z;
  sy = 0;
  sz = -tangent.x;
  length = Math.hypot(sx, sy, sz);
  if (length > 1e-5) {
    return { x: sx / length, y: 0, z: sz / length };
  }
  return { x: 1, y: 0, z: 0 };
}

/**
 * Remembers the recent path of the ball for drawing a glowing ribbon behind it.
 * Sample 0 always sits on the ball itself; older samples trail behind and fade out.
 * Clears itself automatically if the ball jumps far in one frame, such as on a kickoff.
 */
export class BallTrailHistory {
  private readonly points: BallTrailSample[] = [];
  private readonly maxSamples: number;
  private readonly minSpacing: number;
  private readonly teleportDistance: number;
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  private hasLast = false;

  constructor(maxSamples = 64, minSpacing = 0.08, teleportDistance = 4) {
    this.maxSamples = Math.max(2, maxSamples);
    this.minSpacing = Math.max(0.001, minSpacing);
    this.teleportDistance = Math.max(0.1, teleportDistance);
  }

  /** Ordered from newest (index 0, at the ball) to oldest. */
  get samples(): readonly BallTrailSample[] {
    return this.points;
  }

  /** Drops every point, for example at a kickoff or when a replay starts. */
  clear(): void {
    this.points.length = 0;
    this.hasLast = false;
  }

  /** Advances the trail by `deltaTime` seconds with the ball now at `position`. */
  update(position: Vec3, deltaTime: number, options: BallTrailUpdate): void {
    if (deltaTime <= 0) {
      return;
    }
    if (options.lifetime <= 0) {
      this.clear();
      return;
    }

    let speed = 0;
    if (this.hasLast) {
      const moved = Math.hypot(
        position.x - this.lastX,
        position.y - this.lastY,
        position.z - this.lastZ,
      );
      if (moved > this.teleportDistance) {
        this.clear();
      } else {
        speed = moved / deltaTime;
      }
    }

    this.lastX = position.x;
    this.lastY = position.y;
    this.lastZ = position.z;
    this.hasLast = true;

    for (const point of this.points) {
      point.age += deltaTime;
    }

    const heat = clamp01(options.heat);
    const strength = trailStrength(speed, options.minSpeed, options.fullSpeed, heat);
    const [r, g, b] = options.color;

    if (this.points.length === 0) {
      this.points.push({
        x: position.x,
        y: position.y,
        z: position.z,
        age: 0,
        strength,
        heat,
        r,
        g,
        b,
      });
      return;
    }

    const head = this.points[0]!;
    if (this.points.length === 1) {
      const dist = Math.hypot(position.x - head.x, position.y - head.y, position.z - head.z);
      if (dist > 1e-4) {
        this.points.unshift({
          x: position.x,
          y: position.y,
          z: position.z,
          age: 0,
          strength,
          heat,
          r,
          g,
          b,
        });
      } else {
        head.age = 0;
        head.strength = strength;
        head.heat = heat;
        head.r = r;
        head.g = g;
        head.b = b;
      }
    } else {
      const anchor = this.points[1]!;
      const distFromAnchor = Math.hypot(
        position.x - anchor.x,
        position.y - anchor.y,
        position.z - anchor.z,
      );
      if (distFromAnchor >= this.minSpacing) {
        this.points.unshift({
          x: position.x,
          y: position.y,
          z: position.z,
          age: 0,
          strength,
          heat,
          r,
          g,
          b,
        });
        if (this.points.length > this.maxSamples) {
          this.points.pop();
        }
      } else {
        head.x = position.x;
        head.y = position.y;
        head.z = position.z;
        head.age = 0;
        head.strength = strength;
        head.heat = heat;
        head.r = r;
        head.g = g;
        head.b = b;
      }
    }

    // Keep one tail sample at or past lifetime so the end fades to zero instead of popping off.
    while (this.points.length > 2) {
      const secondLast = this.points[this.points.length - 2]!;
      if (secondLast.age >= options.lifetime) {
        this.points.pop();
      } else {
        break;
      }
    }
    if (this.points.length === 2 && this.points[1]!.age >= options.lifetime) {
      this.points.pop();
    }
  }
}
