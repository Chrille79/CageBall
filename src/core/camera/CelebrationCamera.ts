import type { Vec3 } from '../math/Vec3';
import { yawOf } from '../players/PlayerMotion';

const DEGREES_TO_RADIANS = Math.PI / 180;

/** Tunable shape and timing of the sweeping close-up camera on a celebrating goal scorer. */
export interface CelebrationCameraConfig {
  /** Real seconds after the goal before the camera starts swooping in (leaves room for the explosion). */
  readonly introDelay: number;
  /** Real seconds to ease smoothly from the match camera into the close-up orbit. */
  readonly swoopTime: number;
  /** Total real seconds over which the sweep arc plays. */
  readonly sweepDuration: number;
  /** Total horizontal arc swept around the scorer's front, in degrees (centered on their front). */
  readonly sweepArc: number;
  /** Distance from the scorer at the start of the close-up, in meters (at player size 1). */
  readonly startDistance: number;
  /** Distance from the scorer at the end of the close-up, in meters (at player size 1). */
  readonly endDistance: number;
  /** Camera height above the grass at the start of the sweep, in meters (at player size 1). */
  readonly startHeight: number;
  /** Camera height above the grass at the end of the sweep, in meters (at player size 1). */
  readonly endHeight: number;
  /** Point on the scorer's body the camera looks at, in meters above the feet (at player size 1). */
  readonly lookHeight: number;
  /** Close-up field of view, in degrees. */
  readonly fieldOfView: number;
}

export const DEFAULT_CELEBRATION_CAMERA: CelebrationCameraConfig = {
  introDelay: 0.55,
  swoopTime: 0.75,
  sweepDuration: 3.1,
  sweepArc: 82,
  startDistance: 4.5,
  endDistance: 3.4,
  startHeight: 1.85,
  endHeight: 1.25,
  lookHeight: 1.05,
  fieldOfView: 40,
};

/** Arena bounds used to keep the close-up camera inside the glass cage. */
export interface CelebrationArenaBounds {
  readonly pitchLength: number;
  readonly pitchWidth: number;
}

/** One evaluated frame of the celebration close-up camera. */
export interface CelebrationCameraFrame {
  /** 0 = still on the match camera (during intro delay), 1 = fully in the close-up sweep. */
  readonly blend: number;
  readonly position: Vec3;
  readonly lookAt: Vec3;
  readonly fieldOfView: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Picks a hero facing angle (in degrees, 0 = +Z, 90 = +X) for a celebrating goal scorer
 * so they dance facing open pitch rather than into a goal net or side board.
 * Prefers facing generally toward the broadcast camera (+Z) and inward from the goals.
 */
export function celebrationFacingYaw(scorer: Vec3, arena: CelebrationArenaBounds): number {
  const halfLength = arena.pitchLength * 0.5;
  const halfWidth = arena.pitchWidth * 0.5;

  // Target a spacious spot in front of the scorer: pull inward from either goal line,
  // and favor +Z (toward the broadcast camera) unless the scorer is right against the south board.
  const targetX = clamp(scorer.x, -(halfLength - 8), halfLength - 8) * 0.45;
  const nearSouthBoard = scorer.z > halfWidth - 5.5;
  const targetZ = nearSouthBoard
    ? Math.max(-halfWidth + 5, scorer.z - 6)
    : Math.min(halfWidth - 2, scorer.z + 6);

  const dx = targetX - scorer.x;
  const dz = targetZ - scorer.z;
  if (dx * dx + dz * dz < 0.01) {
    return 0;
  }
  return yawOf({ x: dx, y: 0, z: dz });
}

/**
 * Evaluates the sweeping close-up camera around a dancing goal scorer at `elapsed` real seconds
 * after the goal. `sweepDirection` (+1 or -1) alternates left-to-right vs right-to-left sweeps.
 */
export function celebrationCameraFrame(
  scorer: Vec3,
  facingYaw: number,
  elapsed: number,
  playerScale: number,
  arena: CelebrationArenaBounds,
  config: CelebrationCameraConfig = DEFAULT_CELEBRATION_CAMERA,
  sweepDirection: 1 | -1 = 1,
): CelebrationCameraFrame {
  const scale = Math.max(0.5, playerScale);
  const afterIntro = Math.max(0, elapsed - config.introDelay);
  const blend = config.swoopTime > 0 ? smoothstep(afterIntro / config.swoopTime) : afterIntro > 0 ? 1 : 0;

  const sweepT = smoothstep(afterIntro / Math.max(0.1, config.sweepDuration));
  const halfArc = config.sweepArc * 0.5;
  const angleDeg = facingYaw + sweepDirection * (-halfArc + config.sweepArc * sweepT);
  const angleRad = angleDeg * DEGREES_TO_RADIANS;

  const distance = (config.startDistance + (config.endDistance - config.startDistance) * sweepT) * scale;
  const height = (config.startHeight + (config.endHeight - config.startHeight) * sweepT) * scale;

  const margin = 1.25;
  const maxX = Math.max(1, arena.pitchLength * 0.5 - margin);
  const maxZ = Math.max(1, arena.pitchWidth * 0.5 - margin);

  // forwardOf(yaw) is (sin(yaw), 0, cos(yaw)), so stepping along angleRad places the camera in front.
  const position: Vec3 = {
    x: clamp(scorer.x + Math.sin(angleRad) * distance, -maxX, maxX),
    y: Math.max(0.7, scorer.y + height),
    z: clamp(scorer.z + Math.cos(angleRad) * distance, -maxZ, maxZ),
  };

  const lookAt: Vec3 = {
    x: scorer.x,
    y: scorer.y + config.lookHeight * scale,
    z: scorer.z,
  };

  return {
    blend,
    position,
    lookAt,
    fieldOfView: config.fieldOfView,
  };
}
