import { clamp, vec3, type Vec3 } from '../math/Vec3';

/** The numbers of one camera view. Two framings can be mixed while the camera swings between views. */
export interface CameraFraming {
  /** Which way the camera looks, in degrees. 90 looks along the pitch towards positive X, 0 from the long side. */
  readonly direction: number;
  /** How steeply the camera looks down, in degrees. */
  readonly tilt: number;
  /** How far from the focus point the camera is, in meters. */
  readonly distance: number;
  /** The camera's field of view in degrees. */
  readonly fieldOfView: number;
  /** How high above the grass the camera aims, in meters. */
  readonly lookHeight: number;
  /** How much the camera follows the ball sideways in the picture, 0 to 1. */
  readonly sideFollow: number;
  /** How much the camera follows the ball into the picture, 0 to 1. */
  readonly depthFollow: number;
  /** How far ahead of a moving ball the camera aims, in seconds of the ball's speed. */
  readonly lookAhead: number;
  /** How far from the far end of the pitch the camera stops following, in meters. */
  readonly endMargin: number;
  /** The same, for the end closest to the camera. */
  readonly nearEndMargin: number;
  /**
   * From the long side: how far behind the goal line the picture must reach when the ball
   * is at that end, in meters. On a narrow screen the camera follows further to manage it.
   */
  readonly endReveal: number;
}

const DEG_TO_RAD = Math.PI / 180;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/** The shortest way from one angle to another, in degrees from -180 to 180. */
export function deltaAngle(from: number, to: number): number {
  const delta = (((to - from) % 360) + 360) % 360;
  return delta > 180 ? delta - 360 : delta;
}

/** Mixes two framings. The direction takes the shortest way around the pitch. */
export function mixFramings(a: CameraFraming, b: CameraFraming, t: number): CameraFraming {
  return {
    direction: a.direction + deltaAngle(a.direction, b.direction) * t,
    tilt: lerp(a.tilt, b.tilt, t),
    distance: lerp(a.distance, b.distance, t),
    fieldOfView: lerp(a.fieldOfView, b.fieldOfView, t),
    lookHeight: lerp(a.lookHeight, b.lookHeight, t),
    sideFollow: lerp(a.sideFollow, b.sideFollow, t),
    depthFollow: lerp(a.depthFollow, b.depthFollow, t),
    lookAhead: lerp(a.lookAhead, b.lookAhead, t),
    endMargin: lerp(a.endMargin, b.endMargin, t),
    nearEndMargin: lerp(a.nearEndMargin, b.nearEndMargin, t),
    endReveal: lerp(a.endReveal, b.endReveal, t),
  };
}

/**
 * How far a swing has come in the picture when `progress` (0 to 1) of its time has passed.
 * Softness 0 gives an even speed, 1 a soft start and a soft stop.
 */
export function easeSwing(progress: number, softness: number): number {
  const t = clamp01(progress);
  const smooth = t * t * (3 - 2 * t);
  return lerp(t, smooth, clamp01(softness));
}

/** The direction along the ground the camera looks in. */
function forwardOf(direction: number): Vec3 {
  const angle = direction * DEG_TO_RAD;
  return vec3(Math.sin(angle), 0, Math.cos(angle));
}

/**
 * The point on the ground the camera wants to aim at: the ball, a bit ahead of where it is going,
 * held back near the ends of the pitch and following more or less along each screen axis.
 * `aspect` is the picture's width divided by its height. A narrow picture shows less of the
 * pitch from the long side, so there the camera follows further towards the goals.
 */
export function wantedFocus(
  framing: CameraFraming,
  ballPosition: Vec3,
  ballVelocity: Vec3,
  pitchLength: number,
  aspect = 16 / 9,
): Vec3 {
  const forward = forwardOf(framing.direction);
  const right = vec3(forward.z, 0, -forward.x);

  // The end the camera stands at has its own margin, so the camera can back up far enough
  // to show the goal there. From the long side both ends count as far. In between the margin
  // changes gradually, so nothing jumps during a swing.
  const half = pitchLength * 0.5;
  const westMargin = lerp(framing.endMargin, framing.nearEndMargin, clamp01(forward.x));
  const eastMargin = lerp(framing.endMargin, framing.nearEndMargin, clamp01(-forward.x));
  const x = clamp(
    ballPosition.x + ballVelocity.x * framing.lookAhead,
    Math.min(0, -half + westMargin),
    Math.max(0, half - eastMargin),
  );
  const z = ballPosition.z + ballVelocity.z * framing.lookAhead;

  // Split the position into "sideways in the picture" and "into the picture".
  let side = (x * right.x + z * right.z) * framing.sideFollow;

  // From the long side the goals are out at the edges of the picture. When the picture is too
  // narrow to reach them, follow the ball further, so that the goal is in view when the ball is there.
  const margin = x >= 0 ? eastMargin : westMargin;
  const reach = Math.max(0, half - margin) * framing.sideFollow;
  const visible = Math.tan(framing.fieldOfView * 0.5 * DEG_TO_RAD) * framing.distance * aspect;
  const needed = Math.min(half, half + framing.endReveal - visible);
  if (reach > 0 && needed > reach) {
    side *= lerp(1, needed / reach, Math.abs(right.x));
  }
  const depth = (x * forward.x + z * forward.z) * framing.depthFollow;
  return vec3(right.x * side + forward.x * depth, 0, right.z * side + forward.z * depth);
}

/**
 * Where the camera stands, measured from the point it looks at: back from it and up.
 * `lift` raises the camera further, which is used in the middle of a swing.
 */
export function cameraOffset(framing: CameraFraming, lift = 0): Vec3 {
  const forward = forwardOf(framing.direction);
  const tilt = framing.tilt * DEG_TO_RAD;
  const back = -Math.cos(tilt) * framing.distance;
  return vec3(forward.x * back, Math.sin(tilt) * framing.distance + lift, forward.z * back);
}

/**
 * Moves a value towards a target like a soft spring that never overshoots.
 * Returns the new value and its speed, which must be passed in again next time.
 */
export function smoothDamp(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  deltaTime: number,
): { value: number; velocity: number } {
  if (deltaTime <= 0) {
    return { value: current, velocity };
  }

  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * deltaTime;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * deltaTime;
  const value = target + (change + temp) * decay;

  // Stop exactly on the target instead of passing it.
  if (target - current > 0 === value > target) {
    return { value: target, velocity: 0 };
  }

  return { value, velocity: (velocity - omega * temp) * decay };
}
