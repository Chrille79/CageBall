import { Scene } from 'three/webgpu';
import { allSettings } from '../content/settings';
import { fixture } from '../content/teams';
import { arenaSettings } from '../content/settings/arena';
import { aiSettings } from '../content/settings/match';
import {
  arenaLookSettings,
  energyFieldSettings,
  floodlightSettings,
  graphicsSettings,
  pictureSettings,
} from '../content/settings/look';
import {
  AI_DIFFICULTY_PRESETS,
  matchAiDifficulty,
  type AiDifficulty,
} from '../core/ai/AiDifficulty';
import type { LoadProgress } from '../core/loading/LoadProgress';
import {
  GRAPHICS_PRESETS,
  matchGraphicsPreset,
  nextGraphicsQuality,
  type GraphicsQuality,
} from '../core/settings/GraphicsQuality';
import { SettingsStore } from '../core/settings/Settings';
import { MatchPhase } from '../core/match/MatchFlow';
import { Signal } from '../core/Signal';
import { Team } from '../core/Team';
import { ArenaColliders } from './arena/ArenaColliders';
import { BackgroundMusic } from './audio/BackgroundMusic';
import { CrowdAudio } from './audio/CrowdAudio';
import { SoundEffects } from './audio/SoundEffects';
import { readArenaDimensions } from './arena/arenaDimensions';
import { ArenaVisuals } from './arena/ArenaVisuals';
import { EnergyFieldEffects } from './arena/EnergyFieldEffects';
import { FloodlightTowers } from './arena/FloodlightTowers';
import { ArenaParticles } from './effects/ArenaParticles';
import { MatchEffects } from './effects/MatchEffects';
import { GoalReplay } from './replay/GoalReplay';
import { ReplayRecorder } from './replay/ReplayRecorder';
import { ReplayWipe } from './replay/ReplayWipe';
import { Ball } from './ball/Ball';
import { BallTrail } from './ball/BallTrail';
import { CelebrationCamera } from './camera/CelebrationCamera';
import { MatchCamera } from './camera/MatchCamera';
import { DebugPanel } from './hud/DebugPanel';
import { KeyHints } from './hud/KeyHints';
import { MatchHud } from './hud/MatchHud';
import { PauseMenu } from './hud/PauseMenu';
import { TeamSelect } from './hud/TeamSelect';
import { Match } from './match/Match';
import { createRenderer, type RendererBackend } from './createRenderer';
import { detectStartupGraphicsQuality } from './detectHardware';
import { ButtonInput, GamepadButton } from './input/ButtonInput';
import { GamepadRumble } from './input/GamepadRumble';
import { KEYBOARD, TOUCH } from './input/InputDevice';
import { PlayerInput } from './input/PlayerInput';
import { TouchControls } from './input/TouchControls';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { CharacterAssets } from './players/CharacterAssets';
import { HumanController } from './players/HumanController';
import { ControlMarker } from './players/ControlMarker';
import { PassIndicator } from './players/PassIndicator';
import { ShotIndicator } from './players/ShotIndicator';
import { CitySkyline } from './scene/CitySkyline';
import { Lighting } from './scene/Lighting';
import { NightSky } from './scene/NightSky';
import { Picture } from './scene/Picture';
import { SettingsPanel } from './settings/SettingsPanel';
import { SettingsStorage } from './settings/SettingsStorage';
import { settingUniforms } from './settings/settingUniforms';

/** A frame never counts as longer than this, so a pause or a hidden tab does not make things jump. */
const MAX_FRAME_TIME = 0.1;

/** The game is made for up to this many people on the same sofa. */
const MAX_PEOPLE = 4;

/** Saved quick graphics preset ('low' | 'medium' | 'high'), separate from manual tuning saves. */
const GRAPHICS_STORAGE_KEY = 'cageball.graphics';

/** Saved AI difficulty preset ('easy' | 'medium' | 'hard'). */
const DIFFICULTY_STORAGE_KEY = 'cageball.difficulty';

export interface GameHandle {
  readonly backend: RendererBackend;
  readonly settings: SettingsStore;
  readonly ball: Ball;
  readonly match: Match;
  /** Everyone who plays right now, in the order they joined. */
  readonly humans: readonly HumanController[];
  /** The screen where people pick teams. */
  readonly teamSelect: TeamSelect;
  readonly camera: MatchCamera;
  readonly panel: SettingsPanel;
  /** Debug scenario panel (available in dev mode or when `?debug` is in the address). */
  readonly debugPanel: DebugPanel | undefined;
  /** True while the match is paused. */
  readonly paused: boolean;
  /** True when pausing is currently allowed (an active match is running). */
  readonly canPause: boolean;
  /** Raised whenever `paused` or `canPause` changes. */
  readonly pauseChanged: Signal<void>;
  /** Raised once if the GPU backend or render pass reports an error. */
  readonly renderError: Signal<string>;
  /** First GPU/render error observed, if any. */
  readonly lastRenderError: string | undefined;
  togglePause(): void;
  setPaused(paused: boolean): void;
}

/** Work that is not a file still takes a moment. It counts as a file of this many bytes. */
const STARTUP_WORK_SIZE = 500_000;

/** Puts the game together on a canvas and starts it. `progress` hears how the loading goes. */
export async function startGame(
  canvas: HTMLCanvasElement,
  overlay: HTMLElement,
  progress?: LoadProgress,
): Promise<GameHandle> {
  const settings = new SettingsStore(allSettings);
  const storage = new SettingsStorage(settings);
  await storage.load();

  const startup = async <T>(work: Promise<T>): Promise<T> => {
    const task = progress?.add(STARTUP_WORK_SIZE);
    const result = await work;
    task?.finish();
    return result;
  };
  const [{ renderer, backend }, physics, characters, sounds] = await Promise.all([
    startup(createRenderer(canvas)),
    startup(PhysicsWorld.create()),
    CharacterAssets.load(
      [...fixture.home.formation, ...fixture.away.formation].map((slot) => slot.character),
      progress,
    ),
    SoundEffects.load(settings, progress),
  ]);
  renderer.shadowMap.enabled = true;

  const renderError = new Signal<string>();
  let lastRenderError: string | undefined;
  const reportRenderError = (message: string): void => {
    if (lastRenderError !== undefined) {
      return;
    }
    lastRenderError = message;
    renderError.emit(message);
  };
  const formatGpuError = (info: unknown): string => {
    if (typeof info === 'string') {
      return info;
    }
    if (info && typeof info === 'object') {
      const record = info as { api?: string; type?: string; reason?: string; message?: string };
      const prefix = [record.api, record.type ?? record.reason].filter(Boolean).join(' ');
      if (record.message) {
        return prefix ? `${prefix}: ${record.message}` : record.message;
      }
      if (prefix) {
        return prefix;
      }
    }
    return String(info);
  };
  const defaultOnError = renderer.onError.bind(renderer);
  renderer.onError = (info) => {
    defaultOnError(info);
    reportRenderError(formatGpuError(info));
  };
  const defaultOnDeviceLost = renderer.onDeviceLost.bind(renderer);
  renderer.onDeviceLost = (info) => {
    defaultOnDeviceLost(info);
    reportRenderError(`Device lost: ${formatGpuError(info)}`);
  };

  const detectedQuality = await detectStartupGraphicsQuality(backend, renderer);
  const applyGraphicsPreset = (quality: GraphicsQuality, persist: boolean): void => {
    const profile = GRAPHICS_PRESETS[quality];
    for (const [key, value] of Object.entries(profile)) {
      settings.set(graphicsSettings.id, key, value);
    }
    if (persist) {
      try {
        localStorage.setItem(GRAPHICS_STORAGE_KEY, quality);
      } catch {
        // Ignore storage restrictions.
      }
    }
  };

  // Apply saved quick preset, or auto-detected quality if the user has not saved custom graphics.
  const hasManualGraphics = Object.hasOwn(settings.overrides(), graphicsSettings.id);
  let savedPreset: GraphicsQuality | undefined;
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high') {
      savedPreset = raw;
    }
  } catch {
    // Ignore storage restrictions.
  }
  if (!hasManualGraphics) {
    applyGraphicsPreset(savedPreset ?? detectedQuality, false);
  }
  const graphics = settings.values(graphicsSettings);

  const applyAiDifficulty = (level: AiDifficulty, persist: boolean): void => {
    const profile = AI_DIFFICULTY_PRESETS[level];
    for (const [key, value] of Object.entries(profile)) {
      settings.set(aiSettings.id, key, value);
    }
    if (persist) {
      try {
        localStorage.setItem(DIFFICULTY_STORAGE_KEY, level);
      } catch {
        // Ignore storage restrictions.
      }
    }
  };
  const hasManualAi = Object.hasOwn(settings.overrides(), aiSettings.id);
  if (!hasManualAi) {
    try {
      const savedDiff = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
      if (savedDiff === 'easy' || savedDiff === 'medium' || savedDiff === 'hard') {
        applyAiDifficulty(savedDiff, false);
      }
    } catch {
      // Ignore storage restrictions.
    }
  }
  const aiValues = settings.values(aiSettings);

  const scene = new Scene();
  const fieldEffects = new EnergyFieldEffects(settings);
  const colliders = new ArenaColliders(physics);
  const visuals = new ArenaVisuals(settings, fieldEffects.nodes);
  const towers = new FloodlightTowers(settings);
  const ball = new Ball(settings, physics, (handle) => colliders.surfaceOf(handle));
  const camera = new MatchCamera(settings, ball);
  const sky = new NightSky(settingUniforms(settings, pictureSettings));
  const city = new CitySkyline(settings);
  const lighting = new Lighting(settings);
  const picture = new Picture(settings, renderer, scene, camera.camera);
  scene.add(sky.mesh, city.group, lighting.group, visuals.group, towers.group, ball.mesh);

  // Both teams, with the computer steering everyone the person does not.
  const match = new Match(settings, physics, ball, characters);
  const celebrationCamera = new CelebrationCamera(settings, match, camera);
  const ballTrail = new BallTrail(settings, match, ball);
  const particles = new ArenaParticles(settings, match, ball);
  const rumble = new GamepadRumble(settings, match, ball);
  const music = new BackgroundMusic(settings, match);
  const crowd = new CrowdAudio(settings, match);
  scene.add(match.group, ballTrail.mesh, particles.group);

  // The people who play. They are put together when a match starts, from the picks in the lobby.
  interface Person {
    readonly device: string;
    readonly input: PlayerInput;
    readonly controller: HumanController;
    readonly marker: ControlMarker;
    readonly passIndicator: PassIndicator;
    readonly shotIndicator: ShotIndicator;
  }
  let people: Person[] = [];
  const humans: HumanController[] = [];

  const sendEveryoneHome = (): void => {
    for (const person of people) {
      person.input.dispose();
      person.controller.dispose();
      person.marker.dispose();
      person.passIndicator.dispose();
      person.shotIndicator.dispose();
    }
    people = [];
    humans.length = 0;
    rumble.setParticipants([]);
    touchControls.setVisible(false);
    hud.setControllers(humans);
  };
  const pauseChanged = new Signal<void>();
  let paused = false;

  const canPause = (): boolean =>
    !teamSelect.open &&
    match.flow.phase !== MatchPhase.Waiting &&
    match.flow.phase !== MatchPhase.Finished;

  const setPaused = (next: boolean): void => {
    const target = next && canPause();
    if (target === paused) {
      return;
    }
    paused = target;
    if (paused) {
      rumble.stopAll();
      touchControls.setVisible(false);
      keyHints.sync(false, undefined);
      pauseMenu.show();
    } else {
      pauseMenu.hide();
      for (const person of people) {
        person.input.resetPending();
      }
    }
    pauseChanged.emit();
  };

  const togglePause = (): void => setPaused(!paused);

  const openTeamSelect = (): void => {
    setPaused(false);
    panel.toggle(false);
    sendEveryoneHome();
    match.backToStart();
    teamSelect.show();
    pauseChanged.emit();
  };
  const startMatch = (): void => {
    if (!teamSelect.lobby.canStart) {
      return;
    }

    setPaused(false);
    teamSelect.hide();
    const picks = teamSelect.picks();
    people = picks.map(({ device, team }) => {
      const input = new PlayerInput(window, settings, device, touchControls);
      const controller = new HumanController(settings, input, camera.camera, match, team);
      const marker = new ControlMarker(
        settings,
        controller,
        match.teamOf(team).color,
        camera.camera,
      );
      const passIndicator = new PassIndicator(settings, controller, match.teamOf(team).color);
      const shotIndicator = new ShotIndicator(settings, controller);
      scene.add(marker.mesh, marker.sprintBar, passIndicator.group, shotIndicator.group);
      return { device, input, controller, marker, passIndicator, shotIndicator };
    });
    humans.push(...people.map((person) => person.controller));
    rumble.setParticipants(
      picks.map((pick, index) => ({ device: pick.device, controller: people[index]!.controller })),
    );
    hud.setControllers(humans);
    match.restart();
    pauseChanged.emit();
  };

  const hud = new MatchHud(overlay, settings, match, camera.camera, openTeamSelect);
  const keyHints = new KeyHints(overlay);
  const teamSelect = new TeamSelect(overlay, window, match, MAX_PEOPLE, startMatch, {
    get: () => matchAiDifficulty(aiValues),
    pick: (level) => {
      applyAiDifficulty(level, true);
      teamSelect.refreshDifficulty();
    },
  });
  settings.changed.subscribe((change) => {
    if (change.groupId === aiSettings.id) {
      teamSelect.refreshDifficulty();
    }
  });
  const panel = new SettingsPanel(overlay, settings, storage, {
    detected: detectedQuality,
    backendLabel: backend === 'webgpu' ? 'WebGPU' : 'WebGL',
    onPick: (quality) => applyGraphicsPreset(quality, true),
    onAuto: () => {
      try {
        localStorage.removeItem(GRAPHICS_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions.
      }
      applyGraphicsPreset(detectedQuality, false);
    },
  });
  const pauseMenu = new PauseMenu(overlay, window, match, {
    onResume: () => {
      panel.toggle(false);
      setPaused(false);
    },
    onRestart: () => {
      panel.toggle(false);
      setPaused(false);
      match.restart();
      pauseChanged.emit();
    },
    onOpenTeams: () => openTeamSelect(),
    onCycleGraphics: () => {
      const next = nextGraphicsQuality(matchGraphicsPreset(graphics));
      applyGraphicsPreset(next, true);
    },
    getGraphicsQuality: () => matchGraphicsPreset(graphics),
    onToggleSettings: () => panel.toggle(),
  });
  const touchControls = new TouchControls(overlay, {
    onSwitchCamera: () => camera.showNextView(),
    onOpenTeams: () => !teamSelect.open && openTeamSelect(),
  });
  match.flow.fullTime.subscribe(() => {
    setPaused(false);
    pauseChanged.emit();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && people.length > 0 && canPause() && !paused) {
      setPaused(true);
    }
  });
  openTeamSelect();

  // Effects listen to events. Nothing in the ball knows that the field lights up.
  ball.energyFieldHit.subscribe(({ info, point }) => fieldEffects.showHit(point, info.strength));
  sounds.listenTo(match, ball);
  const effects = new MatchEffects(settings, match, ball, picture);

  // Replays record how everything looks and show it again after a goal.
  const recorder = new ReplayRecorder(ball.mesh, match.figures);
  sounds.played.subscribe(({ name, loudness }) => {
    // The cheering and the whistle belong to the real moment, not to the replay.
    if (name !== 'goal' && !name.startsWith('whistle')) {
      recorder.recordSound(name, loudness);
    }
  });
  ball.energyFieldHit.subscribe(({ info, point }) => recorder.recordFieldHit(point, info.strength));
  ballTrail.styled.subscribe(({ color, heat }) => recorder.recordTrail(color, heat));
  particles.goalExploded.subscribe(({ origin, inwardX, color }) =>
    recorder.recordGoalExplosion(origin, inwardX, color),
  );
  const replay = new GoalReplay(
    settings,
    match,
    recorder,
    camera.camera,
    new ReplayWipe(overlay, () => replay.skip()),
    sounds,
    fieldEffects,
    ballTrail,
    particles,
  );
  replay.playbackStarted.subscribe(() => hud.hideBanner());

  // The arena is rebuilt at most once per frame, however many sliders moved.
  let collidersAreStale = true;
  let visualsAreStale = true;
  let towersAreStale = true;
  let cityIsStale = true;
  settings.changed.subscribe(({ groupId, key }) => {
    if (groupId === arenaSettings.id) {
      collidersAreStale = true;
      visualsAreStale = true;
      towersAreStale = true;
      cityIsStale = true;
    } else if (groupId === arenaLookSettings.id) {
      visualsAreStale = true;
      if (key === 'boardThickness' || key === 'platformMargin') {
        towersAreStale = true;
      }
    } else if (groupId === energyFieldSettings.id && key === 'hexSize') {
      visualsAreStale = true;
    } else if (
      groupId === floodlightSettings.id &&
      (key === 'height' || key === 'beamLength' || key === 'beamSpread')
    ) {
      towersAreStale = true;
    }
  });
  const rebuildArena = (): void => {
    if (!collidersAreStale && !visualsAreStale && !towersAreStale && !cityIsStale) {
      return;
    }

    const dimensions = readArenaDimensions(settings);
    if (collidersAreStale) {
      colliders.rebuild(dimensions);
    }
    if (visualsAreStale) {
      visuals.rebuild(dimensions);
    }
    if (towersAreStale) {
      towers.rebuild(dimensions);
    }
    if (cityIsStale) {
      city.rebuild(dimensions);
    }
    collidersAreStale = false;
    visualsAreStale = false;
    towersAreStale = false;
    cityIsStale = false;
  };

  const input = new ButtonInput(window);
  input.bind({
    keys: ['Escape'],
    buttons: [GamepadButton.Menu],
    onPress: () => {
      if (teamSelect.open) {
        return;
      }
      if (panel.isOpen) {
        panel.toggle(false);
        return;
      }
      if (paused) {
        setPaused(false);
      } else if (canPause()) {
        setPaused(true);
      }
    },
  });
  input.bind({
    keys: ['KeyR'],
    buttons: [GamepadButton.Y],
    // Starts the match from the team screen. During a match it is a new kickoff,
    // and after the final whistle it leads back to the team screen.
    onPress: () => {
      if (paused) {
        return;
      }
      if (replay.freezesMatch) {
        replay.skip();
      } else if (match.isCelebrating) {
        match.flow.skipCelebration();
      } else if (teamSelect.open) {
        startMatch();
      } else if (match.flow.phase === MatchPhase.Finished) {
        openTeamSelect();
      } else {
        match.flow.startKickoff();
      }
    },
  });
  input.bind({
    keys: ['Enter'],
    onPress: () => {
      if (paused) {
        return;
      }
      if (replay.freezesMatch) {
        replay.skip();
      } else if (match.isCelebrating) {
        match.flow.skipCelebration();
      } else if (teamSelect.open) {
        startMatch();
      } else if (match.flow.phase === MatchPhase.Finished) {
        openTeamSelect();
      }
    },
  });
  const debugEnabled =
    import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug');
  const ensureLiveForDebug = (): void => {
    if (paused) {
      setPaused(false);
    }
    if (teamSelect.open) {
      startMatch();
    }
    if (replay.freezesMatch) {
      replay.skip();
    }
  };
  const backendLabel = backend === 'webgpu' ? 'WebGPU' : 'WebGL';
  const debugPanel = debugEnabled
    ? new DebugPanel(overlay, backendLabel, [
        {
          title: 'Mål & danser',
          items: [
            {
              label: 'Mål GLÖD',
              hint: 'Gör mål för GLÖD med slumpad måldans',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Home);
              },
            },
            {
              label: 'Mål VÅG',
              hint: 'Gör mål för VÅG med slumpad måldans',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Away);
              },
            },
            {
              label: 'Breakdance',
              hint: 'Mål med Breakdance-firande',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Home, 'breakdance');
              },
            },
            {
              label: 'Snake',
              hint: 'Mål med Snake Hip Hop-firande',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Home, 'snake');
              },
            },
            {
              label: 'Gangnam',
              hint: 'Mål med Gangnam Style-firande',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Home, 'gangnam');
              },
            },
            {
              label: 'Macarena',
              hint: 'Mål med Macarena-firande',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugGoal(Team.Home, 'macarena');
              },
            },
            {
              label: 'Hoppa vidare',
              hint: 'Hoppar förbi pågående firande eller repris',
              run: () => {
                if (replay.freezesMatch) {
                  replay.skip();
                } else if (match.isCelebrating) {
                  match.flow.skipCelebration();
                }
              },
            },
            {
              label: 'Byt kamera',
              hint: 'Växlar mellan kameravy 1 och 2',
              run: () => camera.showNextView(),
            },
          ],
        },
        {
          title: 'Matchflöde',
          items: [
            {
              label: 'Avspark 3–2–1',
              hint: 'Startar om med avsparksnedräkning',
              run: () => {
                ensureLiveForDebug();
                match.restart();
              },
            },
            {
              label: 'Halvtid (1,5s)',
              hint: 'Hoppar till 1,5 sekunder kvar av 1:a halvlek',
              run: () => {
                ensureLiveForDebug();
                match.flow.jumpToHalfEnd(1, 1.5);
              },
            },
            {
              label: 'Golden Goal (1,5s)',
              hint: 'Sätter oavgjort med 1,5 s kvar av 2:a halvlek',
              run: () => {
                ensureLiveForDebug();
                match.flow.jumpToHalfEnd(2, 1.5, true);
              },
            },
            {
              label: 'Slutsignal',
              hint: 'Visar slutsignal, matchstatistik och MVP direkt',
              run: () => {
                ensureLiveForDebug();
                match.flow.triggerFullTime();
              },
            },
          ],
        },
        {
          title: 'Spel & effekter',
          items: [
            {
              label: 'Hög boll',
              hint: 'Lyfter bollen högt framför anfallaren (nick/cykelspark)',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugHighBall();
              },
            },
            {
              label: 'Friläge',
              hint: 'Ställer anfallaren fri mot målvakten',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugBreakaway();
              },
            },
            {
              label: 'Skott i vägg',
              hint: 'Drar iväg bollen hårt i energifältet (gnistor & ringar)',
              run: () => {
                ensureLiveForDebug();
                match.triggerDebugWallBlast();
              },
            },
          ],
        },
        {
          title: 'Publik',
          items: [
            {
              label: 'Målvrål',
              hint: 'Spelar upp arenans målvrål direkt',
              run: () => crowd.playGoalRoar(),
            },
            {
              label: 'Läktarramsa',
              hint: 'Startar en slumpad läktarramsa',
              run: () => crowd.playRandomChant(),
            },
            {
              label: 'Räddningsjubel',
              hint: 'Spelar upp publikens räddningsjubel',
              run: () => crowd.playSaveCheer(0.85, true),
            },
            {
              label: 'Tackling (oooh)',
              hint: 'Spelar upp publikens "ooooh!" vid tackling',
              run: () => crowd.playTackleOoh(0.9, true, 0),
            },
            {
              label: 'Applåder',
              hint: 'Spelar upp stora arenaapplåder',
              run: () => crowd.playApplause(0.95),
            },
          ],
        },
      ])
    : undefined;

  input.bind({ keys: ['Digit1', 'Numpad1'], onPress: () => !paused && camera.showView(1) });
  input.bind({ keys: ['Digit2', 'Numpad2'], onPress: () => !paused && camera.showView(2) });
  input.bind({ buttons: [GamepadButton.View], onPress: () => !paused && camera.showNextView() });
  input.bind({ keys: ['KeyP'], onPress: () => panel.toggle() });
  if (debugPanel) {
    input.bind({ keys: ['F9'], onPress: () => debugPanel.toggle() });
  }
  input.bind({ keys: ['KeyT'], onPress: () => !paused && !teamSelect.open && openTeamSelect() });

  const resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, graphics.resolutionScale));
    renderer.setSize(width, height, false);
    camera.setAspect(width / height);
  };
  settings.changed.subscribe((change) => {
    if (change.groupId === graphicsSettings.id && change.key === 'resolutionScale') {
      resize();
    }
  });
  window.addEventListener('resize', resize);
  resize();

  const renderFrame = (): void => {
    try {
      picture.render();
    } catch (error) {
      console.error(error);
      reportRenderError(error instanceof Error ? error.message : String(error));
    }
  };

  let lastTime = performance.now();
  let elapsed = 0;
  await renderer.setAnimationLoop((now: number) => {
    const frameTime = Math.min(MAX_FRAME_TIME, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    input.update();
    sounds.update();
    music.update(frameTime, paused);
    crowd.update(frameTime, paused);
    teamSelect.update();
    pauseMenu.update(panel.isOpen);
    rebuildArena();

    if (paused) {
      renderFrame();
      return;
    }

    elapsed += frameTime;

    // Slow motion after a goal slows the match itself. The camera, the effects and
    // the score keep real time.
    const gameTime = frameTime * effects.timeScale;
    effects.update(frameTime);
    // During a replay the match stands still, and the replay shows the recording instead.
    if (!replay.freezesMatch) {
      recorder.advance(gameTime);
      for (const person of people) {
        person.controller.update(gameTime);
      }
      const blend = physics.advance(gameTime);
      ball.updateVisual(blend);
      match.updateVisuals(blend, gameTime);
      recorder.capture();
    }
    const replayTime = replay.update(frameTime);
    if (!replay.showsReplay) {
      camera.update(frameTime);
      celebrationCamera.apply(frameTime);
      effects.shakeCamera(camera.camera);
    }
    const hideOverlays = replay.showsReplay || celebrationCamera.isActive;
    for (const person of people) {
      person.marker.update(frameTime);
      person.passIndicator.update(frameTime, hideOverlays);
      person.shotIndicator.update(frameTime, hideOverlays);
      // The ring and the sprint bar belong to the match, not to the celebration close-up or replay.
      person.marker.mesh.visible = !hideOverlays;
      if (hideOverlays) {
        person.marker.sprintBar.visible = false;
      }
    }
    fieldEffects.update(elapsed);
    const effectTime = replay.showsReplay ? replayTime : replay.freezesMatch ? 0 : gameTime;
    ballTrail.update(effectTime, camera.camera.position, !replay.showsReplay);
    particles.update(effectTime, !replay.showsReplay);
    rumble.update(frameTime);
    sky.follow(camera.camera);
    const touchPerson = people.find((person) => person.device === TOUCH);
    const showTouch =
      touchPerson !== undefined && !teamSelect.open && match.inPlay && !match.isCelebrating && !replay.showsReplay;
    touchControls.setVisible(showTouch);
    if (showTouch) {
      touchControls.syncPlayer(touchPerson.controller.player);
    }
    const keyboardPerson = people.find((person) => person.device === KEYBOARD);
    keyHints.sync(
      keyboardPerson !== undefined && !teamSelect.open && match.inPlay && !match.isCelebrating && !replay.showsReplay,
      keyboardPerson?.controller.player,
    );
    hud.peopleHidden = hideOverlays;
    hud.update(elapsed);
    debugPanel?.update(frameTime, match.flow.phase, backendLabel);
    renderFrame();
  });

  return {
    backend,
    settings,
    ball,
    match,
    humans,
    teamSelect,
    camera,
    panel,
    debugPanel,
    get paused() {
      return paused;
    },
    get canPause() {
      return canPause();
    },
    pauseChanged,
    renderError,
    get lastRenderError() {
      return lastRenderError;
    },
    togglePause,
    setPaused,
  };
}
