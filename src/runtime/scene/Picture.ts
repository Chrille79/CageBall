import {
  ACESFilmicToneMapping,
  RenderPipeline,
  type Camera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pictureSettings } from '../../content/settings/look';
import type { SettingsStore } from '../../core/settings/Settings';

/**
 * Draws the scene and adds the finish on top: a glow around bright lights (bloom)
 * and film-like handling of very bright colors.
 */
export class Picture {
  private readonly pipeline: RenderPipeline;

  constructor(settings: SettingsStore, renderer: WebGPURenderer, scene: Scene, camera: Camera) {
    const look = settings.values(pictureSettings);
    renderer.toneMapping = ACESFilmicToneMapping;

    const scenePass = pass(scene, camera);
    const sceneColor = scenePass.getTextureNode('output');
    const glow = bloom(sceneColor, look.bloomStrength, look.bloomRadius, look.bloomThreshold);

    this.pipeline = new RenderPipeline(renderer);
    this.pipeline.outputNode = sceneColor.add(glow);

    const apply = (): void => {
      renderer.toneMappingExposure = look.exposure;
      glow.strength.value = look.bloomStrength;
      glow.radius.value = look.bloomRadius;
      glow.threshold.value = look.bloomThreshold;
    };
    apply();
    settings.changed.subscribe((change) => {
      if (change.groupId === pictureSettings.id) {
        apply();
      }
    });
  }

  render(): void {
    this.pipeline.render();
  }
}
