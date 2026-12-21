import { SeededRandom } from '../math/SeededRandom';
import type { Vec3 } from '../math/Vec3';

/** One live particle simulated in 3D space. */
export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  /** Base radius in meters before fade and velocity stretch. */
  size: number;
  /** Linear RGB color (values > 1 trigger bloom). */
  r: number;
  g: number;
  b: number;
  /** Downward acceleration in meters per second squared. */
  gravity: number;
  /** Exponential velocity damping per second. */
  drag: number;
  /** Fraction of vertical speed kept when bouncing off the grass (`y = 0`). */
  bounce: number;
  /** How much the particle stretches along its velocity vector. */
  stretch: number;
}

/** Shape of a burst of particles emitted from one point. */
export interface BurstSpec {
  readonly origin: Vec3;
  readonly count: number;
  /** Optional preferred spray direction (unit or unnormalized). */
  readonly direction?: Vec3;
  /** Cone spread around `direction`, 0 = tight beam, 1 = full sphere. */
  readonly spread: number;
  readonly minSpeed: number;
  readonly maxSpeed: number;
  readonly minLife: number;
  readonly maxLife: number;
  readonly minSize: number;
  readonly maxSize: number;
  readonly color: readonly [number, number, number];
  /** Optional second color blended randomly per particle (for fiery/bright core sparks). */
  readonly accentColor?: readonly [number, number, number];
  /** Chance (0–1) for a particle to pick `accentColor` instead of `color`. */
  readonly accentChance?: number;
  readonly gravity?: number;
  readonly drag?: number;
  readonly bounce?: number;
  readonly stretch?: number;
  /** Extra upward velocity added to every spawned particle. */
  readonly lift?: number;
  /** Random spawn radius around `origin`, in meters. */
  readonly spawnRadius?: number;
}

/**
 * Fixed-capacity 3D particle simulation in pure Core. Deterministic for a given seed,
 * zero per-frame heap allocations once warmed up, and completely independent of Three.js.
 */
export class ParticleSystem {
  readonly capacity: number;

  private readonly random: SeededRandom;
  private readonly pool: Particle[] = [];
  private activeCount = 0;

  constructor(capacity = 512, seed = 4242) {
    this.capacity = Math.max(1, capacity);
    this.random = new SeededRandom(seed);
  }

  /** Number of currently alive particles. */
  get count(): number {
    return this.activeCount;
  }

  /** Read-only view of the live particles (`0 .. count - 1`). */
  at(index: number): Particle {
    return this.pool[index]!;
  }

  /** Removes every active particle immediately (for example on kickoff or replay start). */
  clear(): void {
    this.activeCount = 0;
  }

  /** Spawns a burst of particles. Reuses the oldest slots when the pool is full. */
  emit(spec: BurstSpec): void {
    const count = Math.max(0, Math.round(spec.count));
    if (count === 0) {
      return;
    }

    const gravity = spec.gravity ?? 14;
    const drag = spec.drag ?? 1.4;
    const bounce = spec.bounce ?? 0.35;
    const stretch = spec.stretch ?? 1;
    const lift = spec.lift ?? 0;
    const spawnRadius = spec.spawnRadius ?? 0;
    const accentChance = spec.accentColor ? (spec.accentChance ?? 0.25) : 0;

    let dirX = 0;
    let dirY = 1;
    let dirZ = 0;
    let hasDirection = false;
    if (spec.direction) {
      const len = Math.hypot(spec.direction.x, spec.direction.y, spec.direction.z);
      if (len > 1e-4) {
        dirX = spec.direction.x / len;
        dirY = spec.direction.y / len;
        dirZ = spec.direction.z / len;
        hasDirection = true;
      }
    }

    for (let i = 0; i < count; i++) {
      const slot = this.acquireSlot();
      const randDir = this.randomUnitVector();

      let vx: number;
      let vy: number;
      let vz: number;
      if (hasDirection) {
        const s = Math.max(0, Math.min(1, spec.spread));
        vx = dirX * (1 - s) + randDir.x * s;
        vy = dirY * (1 - s) + randDir.y * s;
        vz = dirZ * (1 - s) + randDir.z * s;
        const vLen = Math.hypot(vx, vy, vz);
        if (vLen > 1e-4) {
          vx /= vLen;
          vy /= vLen;
          vz /= vLen;
        }
      } else {
        vx = randDir.x;
        vy = randDir.y;
        vz = randDir.z;
      }

      const speed = this.range(spec.minSpeed, spec.maxSpeed);
      const offset = spawnRadius > 0 ? this.randomUnitVector() : undefined;
      const rOffset = offset ? this.random.next() * spawnRadius : 0;

      const useAccent = spec.accentColor !== undefined && this.random.next() < accentChance;
      const col = useAccent ? spec.accentColor! : spec.color;
      // Slight per-particle brightness shimmer so bursts look organic rather than flat.
      const tone = 0.85 + this.random.next() * 0.3;

      slot.x = spec.origin.x + (offset ? offset.x * rOffset : 0);
      slot.y = Math.max(0.04, spec.origin.y + (offset ? offset.y * rOffset : 0));
      slot.z = spec.origin.z + (offset ? offset.z * rOffset : 0);
      slot.vx = vx * speed;
      slot.vy = vy * speed + lift;
      slot.vz = vz * speed;
      slot.age = 0;
      slot.lifetime = Math.max(0.02, this.range(spec.minLife, spec.maxLife));
      slot.size = this.range(spec.minSize, spec.maxSize);
      slot.r = col[0] * tone;
      slot.g = col[1] * tone;
      slot.b = col[2] * tone;
      slot.gravity = gravity;
      slot.drag = drag;
      slot.bounce = bounce;
      slot.stretch = stretch;
    }
  }

  /** Advances every active particle by `deltaTime` seconds and removes expired ones. */
  step(deltaTime: number): void {
    if (deltaTime <= 0 || this.activeCount === 0) {
      return;
    }

    let i = 0;
    while (i < this.activeCount) {
      const p = this.pool[i]!;
      p.age += deltaTime;
      if (p.age >= p.lifetime) {
        this.activeCount--;
        if (i < this.activeCount) {
          const last = this.pool[this.activeCount]!;
          this.pool[this.activeCount] = p;
          this.pool[i] = last;
        }
        continue;
      }

      const damp = p.drag > 0 ? Math.exp(-p.drag * deltaTime) : 1;
      p.vx *= damp;
      p.vy = (p.vy - p.gravity * deltaTime) * damp;
      p.vz *= damp;

      p.x += p.vx * deltaTime;
      p.y += p.vy * deltaTime;
      p.z += p.vz * deltaTime;

      if (p.y < 0.03) {
        p.y = 0.03;
        if (p.vy < 0) {
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.8;
          p.vz *= 0.8;
        }
      }

      i++;
    }
  }

  private acquireSlot(): Particle {
    if (this.activeCount < this.capacity) {
      const index = this.activeCount++;
      let slot = this.pool[index];
      if (!slot) {
        slot = {
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          age: 0,
          lifetime: 1,
          size: 0.1,
          r: 1,
          g: 1,
          b: 1,
          gravity: 0,
          drag: 0,
          bounce: 0,
          stretch: 1,
        };
        this.pool[index] = slot;
      }
      return slot;
    }

    // Pool is full: overwrite the oldest particle so new bursts always appear cleanly.
    let oldestIndex = 0;
    let maxRatio = -1;
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i]!;
      const ratio = p.age / p.lifetime;
      if (ratio > maxRatio) {
        maxRatio = ratio;
        oldestIndex = i;
      }
    }
    return this.pool[oldestIndex]!;
  }

  private range(min: number, max: number): number {
    return min + (max - min) * this.random.next();
  }

  private randomUnitVector(): Vec3 {
    const z = this.random.next() * 2 - 1;
    const angle = this.random.next() * Math.PI * 2;
    const radius = Math.sqrt(Math.max(0, 1 - z * z));
    return {
      x: Math.cos(angle) * radius,
      y: z,
      z: Math.sin(angle) * radius,
    };
  }
}

/**
 * Velocity kick that pushes a player away from a goal explosion.
 * Returns zero outside `radius`, and scales smoothly down with distance.
 */
export function goalExplosionPush(
  origin: Vec3,
  playerPosition: Vec3,
  radius: number,
  maxSpeed: number,
): Vec3 {
  if (radius <= 0 || maxSpeed <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const dx = playerPosition.x - origin.x;
  const dz = playerPosition.z - origin.z;
  const dist = Math.hypot(dx, dz);
  if (dist >= radius) {
    return { x: 0, y: 0, z: 0 };
  }
  const falloff = 1 - dist / radius;
  const speed = maxSpeed * falloff * falloff;
  if (dist < 0.01) {
    return { x: 0, y: speed * 0.45, z: 0 };
  }
  return {
    x: (dx / dist) * speed,
    y: speed * 0.4,
    z: (dz / dist) * speed,
  };
}
