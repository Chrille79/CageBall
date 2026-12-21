import { DirectionalLight, Group, HemisphereLight } from 'three/webgpu';
import { palette } from '../../content/palette';
import { arenaSettings } from '../../content/settings/arena';
import { graphicsSettings, pictureSettings } from '../../content/settings/look';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor } from '../settings/settingUniforms';

const SHADOW_SIZES = [0, 1024, 2048, 4096] as const;

/**
 * Warm floodlight on the pitch against a cold blue night.
 * The floodlight casts the shadows, which is what shows how high the ball is.
 */
export class Lighting {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly picture;
  private readonly arena;
  private readonly graphics;
  private readonly night: HemisphereLight;
  private readonly floodlight: DirectionalLight;
  private currentShadowSize = 0;

  constructor(settings: SettingsStore) {
    this.picture = settings.values(pictureSettings);
    this.arena = settings.values(arenaSettings);
    this.graphics = settings.values(graphicsSettings);
    this.group.name = 'Lighting';

    this.night = new HemisphereLight(
      glowColor(palette.nightSkyLight),
      glowColor(palette.nightGroundLight),
    );
    this.floodlight = new DirectionalLight(glowColor(palette.floodlight));
    // Small margins so shadows reach all the way in under the ball and the players' feet.
    this.floodlight.shadow.bias = -0.00005;
    this.floodlight.shadow.normalBias = 0.015;
    this.group.add(this.night, this.floodlight, this.floodlight.target);

    this.apply();
    settings.changed.subscribe((change) => {
      if (
        change.groupId === pictureSettings.id ||
        change.groupId === arenaSettings.id ||
        (change.groupId === graphicsSettings.id && change.key === 'shadows')
      ) {
        this.apply();
      }
    });
  }

  private apply(): void {
    this.night.intensity = this.picture.nightLight;
    this.floodlight.intensity = this.picture.floodlight;

    const level = Math.max(0, Math.min(3, Math.round(this.graphics.shadows)));
    const shadowSize = SHADOW_SIZES[level] ?? 2048;
    this.floodlight.castShadow = shadowSize > 0;
    if (shadowSize > 0 && shadowSize !== this.currentShadowSize) {
      this.currentShadowSize = shadowSize;
      this.floodlight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.floodlight.shadow.map) {
        this.floodlight.shadow.map.dispose();
        this.floodlight.shadow.map = null;
      }
    }

    // The light stands high above one long side and its shadows cover the whole pitch.
    const reach = Math.hypot(this.arena.pitchLength, this.arena.pitchWidth) * 0.5 + 6;
    this.floodlight.position.set(reach * 0.25, reach * 1.2, reach * 0.55);
    const shadowCamera = this.floodlight.shadow.camera;
    shadowCamera.left = -reach;
    shadowCamera.right = reach;
    shadowCamera.top = reach;
    shadowCamera.bottom = -reach;
    shadowCamera.near = 1;
    shadowCamera.far = reach * 3;
    shadowCamera.updateProjectionMatrix();
  }
}
