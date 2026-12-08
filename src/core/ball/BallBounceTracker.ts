import { ArenaSurfaceKind } from '../arena/ArenaSurfaceKind';
import { Signal } from '../Signal';
import type { BounceInfo } from './BounceInfo';

/**
 * Decides which ball impacts count as a bounce and tells listeners about them.
 * Tiny impacts (the ball rolling or resting) are ignored so effects do not fire constantly.
 */
export class BallBounceTracker {
  /** Raised for every bounce that counts, on any surface. */
  readonly bounced = new Signal<BounceInfo>();

  /** Raised in addition to `bounced` when the surface is the energy field. */
  readonly energyFieldHit = new Signal<BounceInfo>();

  /** Impacts slower than this are ignored. */
  minImpactSpeed = 2;

  /** Impact speed that gives a strength of 1. */
  fullStrengthSpeed = 30;

  /** Reports an impact. Returns true if it counted as a bounce. */
  report(surface: ArenaSurfaceKind, impactSpeed: number): boolean {
    const speed = Math.abs(impactSpeed);
    if (speed < this.minImpactSpeed) {
      return false;
    }

    const strength = this.fullStrengthSpeed > 0 ? Math.min(speed / this.fullStrengthSpeed, 1) : 1;
    const info: BounceInfo = { surface, impactSpeed: speed, strength };

    this.bounced.emit(info);
    if (surface === ArenaSurfaceKind.EnergyField) {
      this.energyFieldHit.emit(info);
    }

    return true;
  }
}
