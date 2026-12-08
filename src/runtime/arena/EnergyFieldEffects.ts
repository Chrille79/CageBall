import { Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { energyFieldSettings } from '../../content/settings/look';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Vec3 } from '../../core/math/Vec3';
import type { FieldHitNodes } from './materials/hexFieldMaterial';

const MAX_HITS = 8;

/**
 * Remembers where and when the ball hit the energy field and hands that to the shader,
 * so rings of light can spread out from each hit.
 */
export class EnergyFieldEffects {
  /** What the energy field shader reads. */
  readonly nodes: FieldHitNodes;

  private readonly look;
  private readonly time = uniform(0);
  private readonly hits = Array.from({ length: MAX_HITS }, () => uniform(new Vector4(0, 0, 0, -1000)));
  private readonly strengths = Array.from({ length: MAX_HITS }, () => uniform(0));
  private next = 0;

  constructor(settings: SettingsStore) {
    this.look = settings.values(energyFieldSettings);
    this.nodes = {
      time: this.time,
      hits: this.hits,
      strengths: this.strengths,
    };
  }

  /** Call once per drawn frame with the seconds since the game started. */
  update(timeSeconds: number): void {
    this.time.value = timeSeconds;
  }

  /** Shows a ring of light at a point on the field. Strength goes from 0 to 1. */
  showHit(point: Vec3, strength: number): void {
    const hit = this.hits[this.next];
    const hitStrength = this.strengths[this.next];
    if (!hit || !hitStrength) {
      return;
    }

    const clamped = Math.max(0, Math.min(1, strength));
    hit.value.set(point.x, point.y, point.z, this.time.value);
    hitStrength.value =
      (this.look.minimumRing + (1 - this.look.minimumRing) * clamped) * this.look.ringBrightness;
    this.next = (this.next + 1) % MAX_HITS;
  }
}
