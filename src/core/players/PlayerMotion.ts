import { deltaAngle } from '../camera/CameraFraming';
import type { Vec3 } from '../math/Vec3';

const DEGREES_TO_RADIANS = Math.PI / 180;

/**
 * The math behind how a player moves and kicks. A player's facing is a yaw angle in degrees:
 * 0 looks along +Z and 90 looks along +X.
 */

/** The yaw that looks along a direction on the ground. */
export function yawOf(direction: Vec3): number {
  return Math.atan2(direction.x, direction.z) / DEGREES_TO_RADIANS;
}

/** The direction along the ground that a yaw looks in. Length 1. */
export function forwardOf(yawDegrees: number): Vec3 {
  const yaw = yawDegrees * DEGREES_TO_RADIANS;
  return { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
}

/** Moves a velocity along the ground toward a wanted one, changing it by at most `maxChange`. */
export function moveTowards(current: Vec3, target: Vec3, maxChange: number): Vec3 {
  const x = target.x - current.x;
  const z = target.z - current.z;
  const distance = Math.hypot(x, z);
  if (distance <= maxChange || distance === 0) {
    return { x: target.x, y: 0, z: target.z };
  }

  const step = maxChange / distance;
  return { x: current.x + x * step, y: 0, z: current.z + z * step };
}

/** Turns a yaw toward another the shortest way, by at most `maxChange` degrees. */
export function turnTowards(yaw: number, targetYaw: number, maxChange: number): number {
  const delta = deltaAngle(yaw, targetYaw);
  if (Math.abs(delta) <= maxChange) {
    return targetYaw;
  }

  return yaw + Math.sign(delta) * maxChange;
}

/** The velocity of a kick straight ahead, lifted the given number of degrees off the ground. */
export function kickVelocity(yawDegrees: number, speed: number, liftDegrees: number): Vec3 {
  const forward = forwardOf(yawDegrees);
  const lift = liftDegrees * DEGREES_TO_RADIANS;
  const along = Math.cos(lift) * speed;
  return { x: forward.x * along, y: Math.sin(lift) * speed, z: forward.z * along };
}

/** A stick position with the small wobble around the middle removed. Length 0 to 1. */
export function applyDeadzone(x: number, y: number, deadzone: number): { x: number; y: number } {
  const size = Math.hypot(x, y);
  if (size <= deadzone || size === 0) {
    return { x: 0, y: 0 };
  }

  // Start from zero right outside the dead zone, so slow walking is still possible.
  const wanted = Math.min(1, (size - deadzone) / (1 - deadzone));
  return { x: (x / size) * wanted, y: (y / size) * wanted };
}

/**
 * Turns a stick position into a direction on the pitch, as seen from the camera:
 * up on the stick is away from the camera and right on the stick is right on the screen.
 * `stickY` is positive upward. `cameraForward` is the direction the camera looks in.
 */
export function stickToWorld(stickX: number, stickY: number, cameraForward: Vec3): Vec3 {
  const size = Math.hypot(cameraForward.x, cameraForward.z);
  if (size < 0.0001) {
    return { x: stickX, y: 0, z: -stickY };
  }

  const forwardX = cameraForward.x / size;
  const forwardZ = cameraForward.z / size;
  // Right on the screen, in a right-handed world with Y up.
  const rightX = -forwardZ;
  const rightZ = forwardX;
  return {
    x: rightX * stickX + forwardX * stickY,
    y: 0,
    z: rightZ * stickX + forwardZ * stickY,
  };
}
