/**
 * A point or direction in 3D. Core has its own plain type so it does not depend
 * on the renderer's or the physics engine's vectors. Y is up.
 */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const ZERO: Vec3 = Object.freeze({ x: 0, y: 0, z: 0 });

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, factor: number): Vec3 {
  return { x: v.x * factor, y: v.y * factor, z: v.z * factor };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function lengthSquared(v: Vec3): number {
  return dot(v, v);
}

export function length(v: Vec3): number {
  return Math.sqrt(lengthSquared(v));
}

/** The same vector with length 1. A zero vector stays zero. */
export function normalize(v: Vec3): Vec3 {
  const size = length(v);
  return size < 0.0001 ? ZERO : scale(v, 1 / size);
}

/** The vector laid down on the ground: y becomes 0. */
export function flat(v: Vec3): Vec3 {
  return { x: v.x, y: 0, z: v.z };
}

/** The direction along the ground with length 1. A zero vector stays zero. */
export function flatDirection(v: Vec3): Vec3 {
  return normalize(flat(v));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
