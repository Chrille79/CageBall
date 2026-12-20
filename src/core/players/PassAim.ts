import type { Vec3 } from '../math/Vec3';

const DEGREES_TO_RADIANS = Math.PI / 180;

/** The kind of pass being aimed or kicked. */
export type PassKind = 'ground' | 'lofted';

/**
 * Tracks holding the pass button (ground) or lofted-pass button while aiming.
 * Pressing starts aiming; releasing fires that pass. If the player loses the ball
 * or switches away while holding, the aim is cancelled cleanly.
 */
export class PassHold {
  private current: PassKind | undefined;

  /** The pass currently being aimed while the button is held, or undefined when idle. */
  get aiming(): PassKind | undefined {
    return this.current;
  }

  /**
   * Advances the hold state for one frame.
   * Returns the pass kind on the frame the player lets go of the button.
   */
  update(
    groundPressed: boolean,
    groundHeld: boolean,
    loftedPressed: boolean,
    loftedHeld: boolean,
    allowed: boolean,
  ): PassKind | undefined {
    if (!allowed) {
      this.current = undefined;
      return undefined;
    }

    if (this.current === 'ground') {
      if (loftedPressed) {
        this.current = 'lofted';
        if (!loftedHeld) {
          this.current = undefined;
          return 'lofted';
        }
        return undefined;
      }
      if (!groundHeld) {
        this.current = undefined;
        return 'ground';
      }
      return undefined;
    }

    if (this.current === 'lofted') {
      if (groundPressed) {
        this.current = 'ground';
        if (!groundHeld) {
          this.current = undefined;
          return 'ground';
        }
        return undefined;
      }
      if (!loftedHeld) {
        this.current = undefined;
        return 'lofted';
      }
      return undefined;
    }

    if (loftedPressed) {
      if (!loftedHeld) {
        return 'lofted';
      }
      this.current = 'lofted';
      return undefined;
    }

    if (groundPressed) {
      if (!groundHeld) {
        return 'ground';
      }
      this.current = 'ground';
      return undefined;
    }

    return undefined;
  }

  /** Cancels any pass currently being aimed. */
  cancel(): void {
    this.current = undefined;
  }
}

/**
 * Calculates where on the pitch to aim a ground pass so it arrives in stride
 * ahead of a running teammate. `leadFactor` goes from 0 (straight at current spot)
 * to 1 (full travel-time prediction).
 */
export function leadGroundPass(
  from: Vec3,
  target: Vec3,
  targetVelocity: Vec3,
  passSpeed: number,
  passLiftDegrees: number,
  leadFactor: number,
  maxLeadTime = 1.2,
): Vec3 {
  const lead = Math.max(0, Math.min(1, leadFactor));
  const speedSq = targetVelocity.x * targetVelocity.x + targetVelocity.z * targetVelocity.z;
  if (lead <= 0 || speedSq < 0.01) {
    return { x: target.x, y: target.y, z: target.z };
  }

  const horizontalSpeed = Math.max(1, passSpeed * Math.cos(passLiftDegrees * DEGREES_TO_RADIANS));
  const dist1 = Math.hypot(target.x - from.x, target.z - from.z);
  const t1 = Math.min(maxLeadTime, dist1 / horizontalSpeed);

  const px1 = target.x + targetVelocity.x * t1 * lead;
  const pz1 = target.z + targetVelocity.z * t1 * lead;
  const dist2 = Math.hypot(px1 - from.x, pz1 - from.z);
  const t2 = Math.min(maxLeadTime, dist2 / horizontalSpeed);

  return {
    x: target.x + targetVelocity.x * t2 * lead,
    y: target.y,
    z: target.z + targetVelocity.z * t2 * lead,
  };
}
