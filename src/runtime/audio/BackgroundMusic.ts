import { musicFiles } from '../../content/sounds';
import { musicSettings, soundSettings } from '../../content/settings/sound';
import { MusicMix, musicMoodFor, nextTrackIndex } from '../../core/audio/MusicMix';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Match } from '../match/Match';

/**
 * Plays background tracks in rotation and fades volume smoothly between the lobby,
 * live play, and ducked moments (goals, replays, half time and final whistle).
 *
 * Lazy-loaded: nothing is fetched at startup or while muted. The first track begins
 * streaming only after the player's first gesture, and the next track is loaded on demand
 * when the current track finishes.
 */
export class BackgroundMusic {
  private readonly audio: HTMLAudioElement;
  private readonly sound;
  private readonly music;
  private readonly match: Match;
  private readonly mix = new MusicMix(0);

  private trackIndex: number;
  private loadedSrc = '';
  private unlocked = false;
  private starting = false;
  private lastGain = 0;

  constructor(settings: SettingsStore, match: Match) {
    this.sound = settings.values(soundSettings);
    this.music = settings.values(musicSettings);
    this.match = match;
    this.trackIndex =
      musicFiles.length > 0 ? Math.floor(Math.random() * musicFiles.length) : 0;

    this.audio = new Audio();
    this.audio.preload = 'none';
    this.audio.loop = musicFiles.length <= 1;
    this.audio.volume = 0;

    this.audio.addEventListener('ended', () => {
      if (musicFiles.length <= 1) {
        return;
      }
      this.trackIndex = nextTrackIndex(this.trackIndex, musicFiles.length);
      if (this.lastGain > 0.001 && this.unlocked) {
        this.tryStart();
      }
    });

    this.wakeOnFirstTouch();
  }

  /** Call once per drawn frame with real seconds. */
  update(realDeltaTime: number, paused = false): void {
    if (musicFiles.length === 0) {
      return;
    }

    const mood = musicMoodFor(this.match.flow.phase, paused);
    const gain = this.mix.step(realDeltaTime, mood, {
      masterVolume: this.sound.masterVolume,
      musicVolume: this.music.volume,
      goalDuck: this.music.goalDuck,
      lobbyVolume: this.music.lobbyVolume,
      fadeTime: this.music.fadeTime,
    });
    this.lastGain = gain;
    this.audio.volume = gain;

    if (gain <= 0.001) {
      if (!this.audio.paused) {
        this.audio.pause();
      }
      return;
    }

    if (this.unlocked) {
      if (this.audio.paused && !this.starting) {
        this.tryStart();
      }
      return;
    }

    if (!this.starting && anyGamepadPressed()) {
      this.tryStart();
    }
  }

  private wakeOnFirstTouch(): void {
    const wake = (): void => {
      if (this.unlocked) {
        window.removeEventListener('keydown', wake);
        window.removeEventListener('pointerdown', wake);
        return;
      }
      // Do not fetch any music file while muted; unlock once volume is above zero.
      if (this.sound.masterVolume <= 0 || this.music.volume <= 0) {
        return;
      }
      if (!this.starting) {
        this.tryStart(() => {
          window.removeEventListener('keydown', wake);
          window.removeEventListener('pointerdown', wake);
        });
      }
    };
    window.addEventListener('keydown', wake);
    window.addEventListener('pointerdown', wake);
  }

  private tryStart(onUnlocked?: () => void): void {
    const src = musicFiles[this.trackIndex];
    if (!src) {
      return;
    }
    if (this.loadedSrc !== src) {
      this.audio.src = src;
      this.loadedSrc = src;
    }
    this.starting = true;
    this.audio.volume = this.lastGain;
    void this.audio
      .play()
      .then(() => {
        this.unlocked = true;
        this.starting = false;
        onUnlocked?.();
        if (this.lastGain <= 0.001 && !this.audio.paused) {
          this.audio.pause();
        }
      })
      .catch(() => {
        // Browser still waiting for a gesture, or audio file unavailable.
        this.starting = false;
      });
  }
}

function anyGamepadPressed(): boolean {
  return navigator
    .getGamepads()
    .some((pad) => pad?.buttons.some((button) => button.pressed) ?? false);
}
