import { Scene } from 'three/webgpu';
import { allSettings } from '../content/settings';
import { arenaSettings } from '../content/settings/arena';
import { testKickSettings } from '../content/settings/ball';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
} from '../content/settings/look';
import { ArenaDimensions } from '../core/arena/ArenaDimensions';
import { SeededRandom } from '../core/math/SeededRandom';
import { SettingsStore } from '../core/settings/Settings';
import { ArenaColliders } from './arena/ArenaColliders';
import { ArenaVisuals } from './arena/ArenaVisuals';
import { EnergyFieldEffects } from './arena/EnergyFieldEffects';
import { Ball } from './ball/Ball';
import { MatchCamera } from './camera/MatchCamera';
import { createRenderer, type RendererBackend } from './createRenderer';
import { ButtonInput, GamepadButton } from './input/ButtonInput';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { Lighting } from './scene/Lighting';
import { NightSky } from './scene/NightSky';
import { Picture } from './scene/Picture';
import { SettingsPanel } from './settings/SettingsPanel';
import { SettingsStorage } from './settings/SettingsStorage';
import { settingUniforms } from './settings/settingUniforms';

/** A frame never counts as longer than this, so a pause or a hidden tab does not make things jump. */
const MAX_FRAME_TIME = 0.1;

export interface GameHandle {
  readonly backend: RendererBackend;
  readonly settings: SettingsStore;
  readonly ball: Ball;
  readonly camera: MatchCamera;
  readonly panel: SettingsPanel;
}

/** Puts the game together on a canvas and starts it. */
export async function startGame(canvas: HTMLCanvasElement, overlay: HTMLElement): Promise<GameHandle> {
  const settings = new SettingsStore(allSettings);
  const storage = new SettingsStorage(settings);
  await storage.load();

  const [{ renderer, backend }, physics] = await Promise.all([
    createRenderer(canvas),
    PhysicsWorld.create(),
  ]);
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  const arena = settings.values(arenaSettings);
  const fieldEffects = new EnergyFieldEffects(settings);
  const colliders = new ArenaColliders(physics);
  const visuals = new ArenaVisuals(settings, fieldEffects.nodes);
  const ball = new Ball(settings, physics, (handle) => colliders.surfaceOf(handle));
  const camera = new MatchCamera(settings, ball);
  const sky = new NightSky(settingUniforms(settings, pictureSettings));
  const lighting = new Lighting(settings);
  const picture = new Picture(settings, renderer, scene, camera.camera);
  scene.add(sky.mesh, lighting.group, visuals.group, ball.mesh);

  // Effects listen to events. Nothing in the ball knows that the field lights up.
  ball.energyFieldHit.subscribe(({ info, point }) => fieldEffects.showHit(point, info.strength));

  // The arena is rebuilt at most once per frame, however many sliders moved.
  let collidersAreStale = true;
  let visualsAreStale = true;
  settings.changed.subscribe(({ groupId, key }) => {
    if (groupId === arenaSettings.id) {
      collidersAreStale = true;
      visualsAreStale = true;
    } else if (
      groupId === arenaLookSettings.id ||
      (groupId === energyFieldSettings.id && key === 'hexSize')
    ) {
      visualsAreStale = true;
    }
  });
  const rebuildArena = (): void => {
    if (!collidersAreStale && !visualsAreStale) {
      return;
    }

    const dimensions = new ArenaDimensions({
      length: arena.pitchLength,
      width: arena.pitchWidth,
      boardHeight: arena.boardHeight,
      fieldHeight: arena.fieldHeight,
      wallThickness: arena.wallThickness,
      cornerRadius: arena.cornerRadius,
      cornerSegments: arena.cornerSegments,
      goalWidth: arena.goalWidth,
      goalHeight: arena.goalHeight,
      goalDepth: arena.goalDepth,
    });
    if (collidersAreStale) {
      colliders.rebuild(dimensions);
    }
    if (visualsAreStale) {
      visuals.rebuild(dimensions);
    }
    collidersAreStale = false;
    visualsAreStale = false;
  };

  const panel = new SettingsPanel(overlay, settings, storage);

  // Stand-ins until there are players: kick the ball and put it back on the center spot.
  const testKick = settings.values(testKickSettings);
  const random = new SeededRandom(1);
  const input = new ButtonInput(window);
  input.bind({
    keys: ['Space'],
    buttons: [GamepadButton.A],
    onPress: () => {
      const angle = random.next() * Math.PI * 2;
      ball.kick({
        x: Math.cos(angle) * testKick.speed,
        y: testKick.lift * testKick.speed,
        z: Math.sin(angle) * testKick.speed,
      });
    },
  });
  input.bind({
    keys: ['KeyR'],
    buttons: [GamepadButton.Y],
    onPress: () => ball.place({ x: 0, y: ball.radius, z: 0 }),
  });
  input.bind({ keys: ['Digit1', 'Numpad1'], onPress: () => camera.showView(1) });
  input.bind({ keys: ['Digit2', 'Numpad2'], onPress: () => camera.showView(2) });
  input.bind({ buttons: [GamepadButton.View], onPress: () => camera.showNextView() });
  input.bind({ keys: ['KeyP'], buttons: [GamepadButton.Menu], onPress: () => panel.toggle() });

  const resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.setAspect(width / height);
  };
  window.addEventListener('resize', resize);
  resize();

  let lastTime = performance.now();
  let elapsed = 0;
  await renderer.setAnimationLoop((now: number) => {
    const frameTime = Math.min(MAX_FRAME_TIME, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += frameTime;

    input.update();
    rebuildArena();
    const blend = physics.advance(frameTime);
    ball.updateVisual(blend);
    fieldEffects.update(elapsed);
    camera.update(frameTime);
    sky.follow(camera.camera);
    picture.render();
  });

  return { backend, settings, ball, camera, panel };
}
