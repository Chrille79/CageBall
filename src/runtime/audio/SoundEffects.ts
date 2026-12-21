import { soundFiles, type SoundName } from '../../content/sounds';
import {
  soundPitchSettings,
  soundSettings,
  soundVolumeSettings,
} from '../../content/settings/sound';
import { ArenaSurfaceKind } from '../../core/arena/ArenaSurfaceKind';
import type { LoadProgress } from '../../core/loading/LoadProgress';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Ball } from '../ball/Ball';
import type { Match } from '../match/Match';
import { Signal } from '../../core/Signal';

/** One sound that was played, and how loud. */
export interface PlayedSound {
  readonly name: SoundName;
  readonly loudness: number;
}

/** The settings a sound listens to. The three whistles share one. */
type Channel = keyof typeof soundVolumeSettings.settings;

const channelOf: Record<SoundName, Channel> = {
  shot: 'shot',
  hardShot: 'hardShot',
  pass: 'pass',
  header: 'header',
  bicycleKick: 'bicycleKick',
  save: 'save',
  tackle: 'tackle',
  bounce: 'bounce',
  energyField: 'energyField',
  goal: 'goal',
  whistleShort: 'whistle',
  whistleLong: 'whistle',
  whistlePip: 'whistle',
};

/**
 * Plays the game's sounds. It only listens to events, so nothing in the game logic
 * knows that there is sound. Browsers keep sound off until the page has been clicked
 * or a key pressed, so the first sounds may come after that.
 */
export class SoundEffects {
  /** Raised for every sound the game asks for, so a replay can play the same sounds again. */
  readonly played = new Signal<PlayedSound>();

  private readonly context: AudioContext;
  private readonly output: GainNode;
  private readonly clips: ReadonlyMap<SoundName, readonly AudioBuffer[]>;
  private readonly general;
  private readonly volumes;
  private readonly pitches;

  private constructor(
    context: AudioContext,
    clips: ReadonlyMap<SoundName, readonly AudioBuffer[]>,
    settings: SettingsStore,
  ) {
    this.context = context;
    this.clips = clips;
    this.general = settings.values(soundSettings);
    this.volumes = settings.values(soundVolumeSettings);
    this.pitches = settings.values(soundPitchSettings);
    this.output = context.createGain();
    this.output.connect(context.destination);
  }

  /**
   * Loads every sound file and tells `progress` how it goes.
   * A file that cannot be loaded is skipped, and the rest still play.
   */
  static async load(settings: SettingsStore, progress?: LoadProgress): Promise<SoundEffects> {
    const context = new AudioContext();
    const paths = [...new Set(Object.values(soundFiles).flat())];
    const decoded = new Map<string, AudioBuffer>();
    await Promise.all(
      paths.map(async (path) => {
        const task = progress?.add();
        try {
          const response = await fetch(path);
          if (!response.ok) {
            throw new Error(`${response.status} ${response.statusText}`);
          }
          task?.report(0, Number(response.headers.get('Content-Length')) || undefined);
          decoded.set(path, await context.decodeAudioData(await response.arrayBuffer()));
        } catch (error) {
          console.warn(`The sound ${path} could not be loaded:`, error);
        } finally {
          task?.finish();
        }
      }),
    );

    const clips = new Map<SoundName, AudioBuffer[]>();
    for (const [name, files] of Object.entries(soundFiles) as [SoundName, readonly string[]][]) {
      clips.set(
        name,
        files.flatMap((path) => decoded.get(path) ?? []),
      );
    }

    const effects = new SoundEffects(context, clips, settings);
    effects.wakeOnFirstTouch();
    return effects;
  }

  /** Connects sounds to everything that happens in the match. */
  listenTo(match: Match, ball: Ball): void {
    for (const player of match.players) {
      const logic = player.logic;
      player.shotFired.subscribe((charged) =>
        this.play(charged >= this.general.hardShotFrom ? 'hardShot' : 'shot', 0.6 + 0.4 * charged),
      );
      logic.passed.subscribe(() => this.play('pass'));
      logic.headed.subscribe(() => this.play('header'));
      logic.bicycleKicked.subscribe(() => this.play('bicycleKick'));
      logic.tackled.subscribe(() => this.play('tackle'));
    }
    match.saved.subscribe(() => this.play('save'));

    ball.bounced.subscribe(({ info }) => {
      if (info.surface === ArenaSurfaceKind.EnergyField) {
        this.play('energyField', 0.4 + 0.6 * info.strength);
      } else if (info.strength >= this.general.softestBounce) {
        this.play('bounce', 0.3 + 0.7 * info.strength);
      }
    });

    const flow = match.flow;
    flow.goalScored.subscribe(() => this.play('goal'));
    flow.countdownTick.subscribe(() => this.play('whistlePip', 0.45));
    flow.kickoff.subscribe(() => this.play('whistleShort'));
    flow.halfTime.subscribe(() => this.play('whistleLong'));
    flow.overtimeStarted.subscribe(() => this.play('whistleLong'));
    flow.fullTime.subscribe(() => {
      const gap = this.general.finalWhistleGap;
      const pip = this.clipLength('whistlePip');
      this.play('whistlePip');
      this.play('whistlePip', 1, pip + gap);
      this.play('whistleLong', 1, 2 * (pip + gap));
    });
  }

  /** Plays one of the files for a sound. Loudness goes from 0 to 1, delay is in seconds. */
  play(name: SoundName, loudness = 1, delay = 0): void {
    if (delay === 0) {
      this.played.emit({ name, loudness });
    }
    const clips = this.clips.get(name);
    if (!clips || clips.length === 0 || this.context.state !== 'running') {
      return;
    }

    const channel = channelOf[name];
    const gain = this.general.masterVolume * this.volumes[channel] * loudness;
    if (gain <= 0) {
      return;
    }

    const source = this.context.createBufferSource();
    source.buffer = clips[Math.floor(Math.random() * clips.length)] ?? null;
    const variation = this.general.pitchVariation;
    source.playbackRate.value = this.pitches[channel] * (1 + (Math.random() * 2 - 1) * variation);

    const level = this.context.createGain();
    level.gain.value = gain;
    source.connect(level).connect(this.output);
    source.start(this.context.currentTime + delay);
  }

  /** How long the first file of a sound is, in seconds, at its current pitch. */
  private clipLength(name: SoundName): number {
    const clip = this.clips.get(name)?.[0];
    return clip ? clip.duration / this.pitches[channelOf[name]] : 0;
  }

  /** Browsers start sound only after the player has done something on the page. */
  private wakeOnFirstTouch(): void {
    const wake = (): void => {
      if (this.context.state === 'suspended') {
        void this.context.resume();
      }
      if (this.context.state === 'running') {
        window.removeEventListener('keydown', wake);
        window.removeEventListener('pointerdown', wake);
      }
    };
    window.addEventListener('keydown', wake);
    window.addEventListener('pointerdown', wake);
  }

  /** Call every frame. A button on a controller can also turn the sound on. */
  update(): void {
    if (this.context.state !== 'suspended') {
      return;
    }
    const pressed = navigator
      .getGamepads()
      .some((pad) => pad?.buttons.some((button) => button.pressed) ?? false);
    if (pressed) {
      void this.context.resume();
    }
  }
}
