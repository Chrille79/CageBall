import { Scene } from 'three/webgpu';
import { allSettings } from '../content/settings';
import { arenaSettings } from '../content/settings/arena';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
} from '../content/settings/look';
import { palette } from '../content/palette';
import { ArenaDimensions } from '../core/arena/ArenaDimensions';
import { SettingsStore } from '../core/settings/Settings';
import { Team } from '../core/Team';
import { ArenaColliders } from './arena/ArenaColliders';
import { ArenaVisuals } from './arena/ArenaVisuals';
import { EnergyFieldEffects } from './arena/EnergyFieldEffects';
import { Ball } from './ball/Ball';
import { MatchCamera } from './camera/MatchCamera';
import { createRenderer, type RendererBackend } from './createRenderer';
import { ButtonInput, GamepadButton } from './input/ButtonInput';
import { PlayerInput } from './input/PlayerInput';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { CharacterAssets } from './players/CharacterAssets';
import { HumanController } from './players/HumanController';
import { Player } from './players/Player';
import { PlayerCharacter } from './players/PlayerCharacter';
import { Lighting } from './scene/Lighting';
import { NightSky } from './scene/NightSky';
import { Picture } from './scene/Picture';
import { SettingsPanel } from './settings/SettingsPanel';
import { SettingsStorage } from './settings/SettingsStorage';
import { settingUniforms } from './settings/settingUniforms';

/** A frame never counts as longer than this, so a pause or a hidden tab does not make things jump. */
const MAX_FRAME_TIME = 0.1;

/** How far from the center spot the steered player starts, in meters. */
const PLAYER_START_DISTANCE = 4;

/** How far from the center spot the standing opponent starts, in meters. */
const OPPONENT_START_DISTANCE = 10;

export interface GameHandle {
  readonly backend: RendererBackend;
  readonly settings: SettingsStore;
  readonly ball: Ball;
  /** The player the person steers. */
  readonly player: Player;
  /** A player who only stands there, to have someone to tackle until there are teams. */
  readonly opponent: Player;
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

  // One player to steer and one who only stands there, until there are teams.
  const players: Player[] = [];
  const player = new Player(settings, physics, ball, Team.Home, players);
  const opponent = new Player(settings, physics, ball, Team.Away, players);
  players.push(player, opponent);
  const figures = [
    new PlayerCharacter(characters, player, settings, palette.teamHome),
    new PlayerCharacter(characters, opponent, settings, palette.teamAway),
  ];
  scene.add(player.root, opponent.root);
  const human = new HumanController(new PlayerInput(window, settings), camera.camera, player);

  const kickOff = (): void => {
    player.teleport({ x: -PLAYER_START_DISTANCE, y: 0, z: 0 }, 90);
    opponent.teleport({ x: OPPONENT_START_DISTANCE, y: 0, z: 0 }, -90);
    ball.place({ x: 0, y: ball.radius, z: 0 });
  };
  kickOff();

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

  const input = new ButtonInput(window);
  input.bind({ keys: ['KeyR'], buttons: [GamepadButton.Y], onPress: kickOff });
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
    human.update();
    rebuildArena();
    const blend = physics.advance(frameTime);
    ball.updateVisual(blend);
    for (const each of players) {
      each.updateVisual(blend);
    }
    for (const figure of figures) {
      figure.update(frameTime);
    }
    fieldEffects.update(elapsed);
    camera.update(frameTime);
    sky.follow(camera.camera);
    picture.render();
  });

  return { backend, settings, ball, player, opponent, camera, panel };
}
