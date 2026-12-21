import { crowdFiles } from '../../content/sounds';
import { crowdSettings, soundSettings } from '../../content/settings/sound';
import {
  ChantScheduler,
  CrowdMix,
  crowdMoodFor,
  pickNextChantIndex,
} from '../../core/audio/CrowdMix';
import { MatchPhase } from '../../core/match/MatchFlow';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Match } from '../match/Match';

/** Trim small MP3 encoder padding at both ends when looping the seamless ambience bed. */
const AMBIENCE_LOOP_TRIM = 0.05;

/** Minimum seconds between consecutive save/bicycle-kick crowd cheers. */
const SAVE_CHEER_COOLDOWN = 3.5;

/** Randomized cooldown range (seconds) between tackle "oooh" crowd reactions. */
const TACKLE_OOH_COOLDOWN_MIN = 15;
const TACKLE_OOH_COOLDOWN_MAX = 24;

/** Chance (0..1) that an eligible tackle triggers a crowd "oooh" once off cooldown. */
const TACKLE_OOH_CHANCE = 0.55;

/** Brief stadium reaction delay (s) so the physical tackle impact lands right before the "oooh". */
const TACKLE_REACTION_DELAY = 0.1;

interface ActiveVoice {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

/**
 * Brings the stadium stands to life: a continuous looping crowd bed shaped by match tension,
 * massive goal roars, save cheers, half-time/full-time applause, and periodic spontaneous chants.
 *
 * Lazy-loaded after the player's first gesture so startup loading time is unaffected.
 */
export class CrowdAudio {
  private readonly sound;
  private readonly crowd;
  private readonly match: Match;
  private readonly mix = new CrowdMix(0);
  private readonly chants = new ChantScheduler();

  private context: AudioContext | undefined;
  private ambienceGain: GainNode | undefined;
  private reactionsGain: GainNode | undefined;
  private ambienceSource: AudioBufferSourceNode | undefined;

  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | undefined>>();
  private activeChant: ActiveVoice | undefined;
  private lastManualChant = -1;
  private lastTackleIndex = -1;
  private saveCheerCooldown = 0;
  private tackleOohCooldown = 0;
  private unlocked = false;
  private unlockPromise: Promise<boolean> | undefined;

  constructor(settings: SettingsStore, match: Match) {
    this.sound = settings.values(soundSettings);
    this.crowd = settings.values(crowdSettings);
    this.match = match;

    this.listenTo(match);
    this.wakeOnFirstTouch();
  }

  /** Call once per frame with real seconds. */
  update(realDeltaTime: number, paused = false): void {
    if (this.saveCheerCooldown > 0) {
      this.saveCheerCooldown = Math.max(0, this.saveCheerCooldown - realDeltaTime);
    }
    if (this.tackleOohCooldown > 0) {
      this.tackleOohCooldown = Math.max(0, this.tackleOohCooldown - realDeltaTime);
    }

    const mood = crowdMoodFor(this.match.flow.phase, this.match.flow.isOvertime, paused);
    const ambienceLevel = this.mix.step(realDeltaTime, mood, {
      masterVolume: this.sound.masterVolume,
      ambienceVolume: this.crowd.ambienceVolume,
      lobbyVolume: this.crowd.lobbyVolume,
      fadeTime: this.crowd.fadeTime,
    });

    if (this.ambienceGain && this.context) {
      this.ambienceGain.gain.setTargetAtTime(ambienceLevel, this.context.currentTime, 0.04);
    }

    if (this.reactionsGain && this.context) {
      const reactionLevel =
        (paused ? 0.15 : 1) * this.sound.masterVolume * this.crowd.reactionsVolume;
      this.reactionsGain.gain.setTargetAtTime(reactionLevel, this.context.currentTime, 0.05);
    }

    if (!this.unlocked) {
      if (this.wantsAudio() && !this.unlockPromise && anyGamepadPressed()) {
        void this.unlock();
      }
      return;
    }

    if (ambienceLevel > 0.001 && !this.ambienceSource) {
      this.ensureAmbiencePlaying();
    }

    const canChant =
      !paused &&
      this.match.flow.phase === MatchPhase.Playing &&
      this.activeChant === undefined &&
      this.sound.masterVolume > 0 &&
      this.crowd.reactionsVolume > 0;

    const chantIndex = this.chants.step(realDeltaTime, canChant, crowdFiles.chants.length, {
      frequency: this.crowd.chants,
      isOvertime: this.match.flow.isOvertime,
    });
    if (chantIndex !== undefined) {
      this.playChant(chantIndex);
    }
  }

  /** Plays the massive stadium goal roar immediately (used on goals and from the debug panel). */
  playGoalRoar(): void {
    this.fadeOutActiveChant(0.25);
    this.chants.defer(18);
    this.playOneShot(crowdFiles.goal, 1.0);
  }

  /** Plays wide stadium applause (used at half-time, full-time and from the debug panel). */
  playApplause(loudness = 0.85): void {
    this.fadeOutActiveChant(0.35);
    this.chants.defer(12);
    this.playOneShot(crowdFiles.applause, loudness);
  }

  /** Plays a short cheer and clapping burst (used for saves, bicycle kicks and debug). */
  playSaveCheer(loudness = 0.78, ignoreCooldown = false): void {
    if (!ignoreCooldown && this.saveCheerCooldown > 0) {
      return;
    }
    this.saveCheerCooldown = SAVE_CHEER_COOLDOWN;
    this.chants.defer(8);
    this.playOneShot(crowdFiles.save, loudness);
  }

  /** Plays one of the short stadium crowd "ooooh!" reactions when someone gets tackled down. */
  playTackleOoh(loudness = 0.65, ignoreCooldown = false, delay = TACKLE_REACTION_DELAY): void {
    const count: number = crowdFiles.tackles.length;
    if (count === 0) {
      return;
    }
    if (!ignoreCooldown) {
      if (this.tackleOohCooldown > 0 || Math.random() > TACKLE_OOH_CHANCE) {
        return;
      }
    }
    this.tackleOohCooldown =
      TACKLE_OOH_COOLDOWN_MIN +
      Math.random() * (TACKLE_OOH_COOLDOWN_MAX - TACKLE_OOH_COOLDOWN_MIN);
    this.chants.defer(6);
    const index = pickNextChantIndex(this.lastTackleIndex, count);
    this.lastTackleIndex = index;
    const path = crowdFiles.tackles[index];
    if (!path) {
      return;
    }
    const variedLoudness = loudness * (0.88 + Math.random() * 0.16);
    this.playOneShot(path, variedLoudness, delay, 0.05);
  }

  /** Plays a random stadium chant immediately (useful from the debug panel). */
  playRandomChant(): void {
    const count: number = crowdFiles.chants.length;
    if (count === 0) {
      return;
    }
    const index = pickNextChantIndex(this.lastManualChant, count);
    this.lastManualChant = index;
    this.fadeOutActiveChant(0.2);
    this.playChant(index);
  }

  private listenTo(match: Match): void {
    match.flow.goalScored.subscribe(() => this.playGoalRoar());
    match.flow.halfTime.subscribe(() => this.playApplause(0.7));
    match.flow.overtimeStarted.subscribe(() => {
      this.playApplause(0.75);
      this.chants.reset();
    });
    match.flow.fullTime.subscribe(() => this.playApplause(0.95));
    match.flow.kickoff.subscribe(() => {
      if (match.flow.half === 1 && match.flow.score.home === 0 && match.flow.score.away === 0) {
        this.chants.reset();
      }
    });

    match.saved.subscribe(() => this.playSaveCheer(0.8));
    for (const player of match.players) {
      player.logic.bicycleKicked.subscribe(() => this.playSaveCheer(0.65));
      player.logic.tackled.subscribe(() => this.playTackleOoh(0.65));
    }
  }

  private wantsAudio(): boolean {
    return (
      this.sound.masterVolume > 0 &&
      (this.crowd.ambienceVolume > 0 || this.crowd.reactionsVolume > 0)
    );
  }

  private wakeOnFirstTouch(): void {
    const wake = (): void => {
      if (this.unlocked) {
        window.removeEventListener('keydown', wake);
        window.removeEventListener('pointerdown', wake);
        return;
      }
      if (!this.wantsAudio()) {
        return;
      }
      if (!this.unlockPromise) {
        void this.unlock(() => {
          window.removeEventListener('keydown', wake);
          window.removeEventListener('pointerdown', wake);
        });
      }
    };
    window.addEventListener('keydown', wake);
    window.addEventListener('pointerdown', wake);
  }

  private unlock(onUnlocked?: () => void): Promise<boolean> {
    if (this.unlocked) {
      return Promise.resolve(true);
    }
    if (this.unlockPromise) {
      return this.unlockPromise;
    }
    const context = this.ensureContext();
    const attempt = context
      .resume()
      .then(() => {
        if (context.state !== 'running') {
          return false;
        }
        this.unlocked = true;
        onUnlocked?.();

        // Warm up ambience and core reaction clips in the background so goals/saves fire instantly.
        this.ensureAmbiencePlaying();
        void this.loadBuffer(crowdFiles.goal);
        void this.loadBuffer(crowdFiles.save);
        for (const path of crowdFiles.tackles) {
          void this.loadBuffer(path);
        }
        void this.loadBuffer(crowdFiles.applause);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        if (this.unlockPromise === attempt) {
          this.unlockPromise = undefined;
        }
      });
    this.unlockPromise = attempt;
    return attempt;
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      const context = new AudioContext();
      this.ambienceGain = context.createGain();
      this.ambienceGain.gain.value = 0;
      this.ambienceGain.connect(context.destination);

      this.reactionsGain = context.createGain();
      this.reactionsGain.gain.value = this.sound.masterVolume * this.crowd.reactionsVolume;
      this.reactionsGain.connect(context.destination);

      this.context = context;
    }
    return this.context;
  }

  private ensureAmbiencePlaying(): void {
    if (this.ambienceSource || !this.unlocked || !this.context || !this.ambienceGain) {
      return;
    }
    void this.loadBuffer(crowdFiles.ambience).then((buffer) => {
      if (!buffer || this.ambienceSource || !this.context || !this.ambienceGain) {
        return;
      }
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const trim = Math.min(AMBIENCE_LOOP_TRIM, buffer.duration * 0.1);
      source.loopStart = trim;
      source.loopEnd = Math.max(trim + 0.1, buffer.duration - trim);
      source.connect(this.ambienceGain);
      source.start(0, trim);
      this.ambienceSource = source;
    });
  }

  private playOneShot(path: string, loudness: number, delay = 0, pitchSpread = 0.03): void {
    if (this.sound.masterVolume <= 0 || this.crowd.reactionsVolume <= 0) {
      return;
    }
    const ready = this.unlocked ? Promise.resolve(true) : this.unlockPromise;
    if (!ready) {
      return;
    }
    void ready.then((ok) => {
      if (!ok || !this.context || !this.reactionsGain) {
        return;
      }
      void this.loadBuffer(path).then((buffer) => {
        if (!buffer || !this.context || !this.reactionsGain || this.context.state !== 'running') {
          return;
        }
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        // Subtle pitch variation so repeated cheers and applause feel organic.
        source.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchSpread;

        const gain = this.context.createGain();
        gain.gain.value = loudness;
        source.connect(gain).connect(this.reactionsGain);
        source.start(this.context.currentTime + Math.max(0, delay));
      });
    });
  }

  private playChant(index: number): void {
    const path = crowdFiles.chants[index];
    if (!path || this.sound.masterVolume <= 0 || this.crowd.reactionsVolume <= 0) {
      return;
    }
    const ready = this.unlocked ? Promise.resolve(true) : this.unlockPromise;
    if (!ready) {
      return;
    }
    void ready.then((ok) => {
      if (!ok || !this.context || !this.reactionsGain) {
        return;
      }
      void this.loadBuffer(path).then((buffer) => {
        if (!buffer || !this.context || !this.reactionsGain || this.context.state !== 'running') {
          return;
        }
        this.fadeOutActiveChant(0.2);

        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 0.98 + Math.random() * 0.04;

        const gain = this.context.createGain();
        gain.gain.value = 0.72;
        source.connect(gain).connect(this.reactionsGain);

        const voice: ActiveVoice = { source, gain };
        this.activeChant = voice;
        source.addEventListener('ended', () => {
          if (this.activeChant === voice) {
            this.activeChant = undefined;
          }
        });
        source.start();
      });
    });
  }

  private fadeOutActiveChant(seconds: number): void {
    const voice = this.activeChant;
    if (!voice || !this.context) {
      return;
    }
    this.activeChant = undefined;
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
    voice.gain.gain.linearRampToValueAtTime(0, now + seconds);
    try {
      voice.source.stop(now + seconds + 0.02);
    } catch {
      // Source may already have ended.
    }
  }

  private loadBuffer(path: string): Promise<AudioBuffer | undefined> {
    const cached = this.buffers.get(path);
    if (cached) {
      return Promise.resolve(cached);
    }
    const existing = this.loading.get(path);
    if (existing) {
      return existing;
    }
    const context = this.ensureContext();
    const request = fetch(path)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`${response.status} ${response.statusText}`);
        }
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => {
        this.buffers.set(path, buffer);
        return buffer;
      })
      .catch((error) => {
        console.warn(`The crowd sound ${path} could not be loaded:`, error);
        return undefined;
      })
      .finally(() => {
        this.loading.delete(path);
      });
    this.loading.set(path, request);
    return request;
  }
}

function anyGamepadPressed(): boolean {
  return navigator
    .getGamepads()
    .some((pad) => pad?.buttons.some((button) => button.pressed) ?? false);
}
