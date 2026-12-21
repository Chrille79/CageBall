import {
  ACESFilmicToneMapping,
  RenderPipeline,
  type Camera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { graphicsSettings, pictureSettings } from '../../content/settings/look';
import type { SettingsStore } from '../../core/settings/Settings';

/**
 * Draws the scene and adds the finish on top: a glow around bright lights (bloom)
 * and film-like handling of very bright colors. Skips the bloom pass altogether when
 * bloom is turned off in graphics settings.
 */
export class Picture {
  private readonly renderer: WebGPURenderer;
  private readonly scene: Scene;
  private readonly camera: Camera;
  private readonly graphics;
  private readonly pipeline: RenderPipeline;
  private readonly apply: () => void;
  private readonly supportsBloom: boolean;
  private pipelineFailed = false;
  private brightness = 1;
  private extraGlow = 0;

  constructor(settings: SettingsStore, renderer: WebGPURenderer, scene: Scene, camera: Camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.graphics = settings.values(graphicsSettings);
    this.supportsBloom = canRenderHalfFloatBloom(renderer);
    const look = settings.values(pictureSettings);
    renderer.toneMapping = ACESFilmicToneMapping;

    const scenePass = pass(scene, camera);
    const sceneColor = scenePass.getTextureNode('output');
    const glow = bloom(sceneColor, look.bloomStrength, look.bloomRadius, look.bloomThreshold);

    this.pipeline = new RenderPipeline(renderer);
    this.pipeline.outputNode = sceneColor.add(glow);

    this.apply = (): void => {
      renderer.toneMappingExposure = look.exposure * this.brightness;
      glow.strength.value = look.bloomStrength + this.extraGlow;
      glow.radius.value = look.bloomRadius;
      glow.threshold.value = look.bloomThreshold;
    };
    this.apply();
    settings.changed.subscribe((change) => {
      if (change.groupId === pictureSettings.id) {
        this.apply();
      }
    });
  }

  /**
   * Makes the picture brighter for a moment, for example in a flash when someone scores.
   * `brightness` multiplies the brightness (1 = as set), `extraGlow` is added to the bloom.
   */
  setBoost(brightness: number, extraGlow: number): void {
    if (brightness === this.brightness && extraGlow === this.extraGlow) {
      return;
    }
    this.brightness = brightness;
    this.extraGlow = extraGlow;
    this.apply();
  }

  render(): void {
    if (this.graphics.bloom < 0.5 || !this.supportsBloom || this.pipelineFailed) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    try {
      this.pipeline.render();
    } catch (error) {
      this.pipelineFailed = true;
      console.warn('Bloom pipeline failed, falling back to direct rendering.', error);
      this.renderer.render(this.scene, this.camera);
    }
  }
}

/** Bloom renders into HalfFloatType targets; verify WebGL 2 supports rendering to half-float FBOs. */
function canRenderHalfFloatBloom(renderer: WebGPURenderer): boolean {
  const gl = (renderer.backend as { gl?: WebGL2RenderingContext | null }).gl;
  if (!gl) {
    return true;
  }
  return Boolean(
    gl.getExtension('EXT_color_buffer_half_float') ?? gl.getExtension('EXT_color_buffer_float'),
  );
}
