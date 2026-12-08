import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three/webgpu';

export interface StartupScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
}

/**
 * Placeholder for roadmap step 1: a lit green plane with the pitch's
 * proportions, only to prove that the renderer works. Step 3 replaces it with
 * the real arena, and its values then move to settings files.
 */
export function createStartupScene(): StartupScene {
  const scene = new Scene();
  scene.background = new Color(0x05070f);

  const pitch = new Mesh(
    new PlaneGeometry(64, 32),
    new MeshStandardMaterial({ color: 0x2e9d4f, roughness: 0.9 }),
  );
  pitch.rotation.x = -Math.PI / 2;
  scene.add(pitch);

  // Cold night sky from above, warm floodlight from the side.
  scene.add(new HemisphereLight(0x6f8cff, 0x0a0f1e, 0.6));
  const floodlight = new DirectionalLight(0xffe2b8, 2.5);
  floodlight.position.set(20, 30, 15);
  scene.add(floodlight);

  const camera = new PerspectiveCamera(45, 1, 0.1, 500);
  camera.position.set(0, 48, 56);
  camera.lookAt(0, 0, 0);

  return { scene, camera };
}
