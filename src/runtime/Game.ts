import { Scene } from 'three/webgpu';
import { allSettings } from '../content/settings';
import { arenaSettings } from '../content/settings/arena';
import { fixture } from '../content/teams';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
} from '../content/settings/look';
import { SettingsStore } from '../core/settings/Settings';
import { MatchPhase } from '../core/match/MatchFlow';
import { Team } from '../core/Team';
import { ArenaColliders } from './arena/ArenaColliders';
import { readArenaDimensions } from './arena/arenaDimensions';
import { ArenaVisuals } from './arena/ArenaVisuals';
import { EnergyFieldEffects } from './arena/EnergyFieldEffects';
import { Ball } from './ball/Ball';
import { MatchCamera } from './camera/MatchCamera';
import { MatchHud } from './hud/MatchHud';
import { Match } from './match/Match';
import { createRenderer, type RendererBackend } from './createRenderer';
import { ButtonInput, GamepadButton } from './input/ButtonInput';
import { PlayerInput } from './input/PlayerInput';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { CharacterAssets } from './players/CharacterAssets';
import { HumanController } from './players/HumanController';
import { ControlMarker } from './players/ControlMarker';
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
  readonly match: Match;
  /** The person at the gamepad or keyboard. */
  readonly human: HumanController;
  readonly camera: MatchCamera;
  readonly panel: SettingsPanel;
}

/** Puts the game together on a canvas and starts it. */
export async function startGame(canvas: HTMLCanvasElement, overlay: HTMLElement): Promise<GameHandle> {
  const settings = new SettingsStore(allSettings);
  const storage = new SettingsStorage(settings);
  await storage.load();

  const [{ renderer, backend }, physics, characters] = await Promise.all([
    createRenderer(canvas),
    PhysicsWorld.create(),
    CharacterAssets.load(),
  ]);
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  const fieldEffects = new EnergyFieldEffects(settings);
  const colliders = new ArenaColliders(physics);
  const visuals = new ArenaVisuals(settings, fieldEffects.nodes);
  const ball = new Ball(settings, physics, (handle) => colliders.surfaceOf(handle));
  const camera = new MatchCamera(settings, ball);
  const sky = new NightSky(settingUniforms(settings, pictureSettings));
  const lighting = new Lighting(settings);
  const picture = new Picture(settings, renderer, scene, camera.camera);
  scene.add(sky.mesh, lighting.group, visuals.group, ball.mesh);

  // Both teams, with the computer steering everyone the person does not.
  const match = new Match(settings, physics, ball, characters);
  const human = new HumanController(
    settings,
    new PlayerInput(window, settings),
    camera.camera,
    match,
    Team.Home,
  );
  const marker = new ControlMarker(settings, human, fixture.home.color);
  const hud = new MatchHud(overlay, settings, match, human, camera.camera);
  scene.add(match.group, marker.mesh);
  match.flow.restart();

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

    const dimensions = readArenaDimensions(settings);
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

  const input = new ButtonInput(window);
  input.bind({
    keys: ['KeyR'],
    buttons: [GamepadButton.Y],
    // During a match this is a new kickoff, after the final whistle a whole new match.
    onPress: () => (match.flow.phase === MatchPhase.Finished ? match.flow.restart() : match.flow.startKickoff()),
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
    human.update(frameTime);
    rebuildArena();
    const blend = physics.advance(frameTime);
    ball.updateVisual(blend);
    match.updateVisuals(blend, frameTime);
    marker.update(frameTime);
    fieldEffects.update(elapsed);
    camera.update(frameTime);
    sky.follow(camera.camera);
    hud.update(elapsed);
    picture.render();
  });

  return { backend, settings, ball, match, human, camera, panel };
}
