import { musicFile } from '../../content/sounds';
import { musicSettings, soundSettings } from '../../content/settings/sound';
import { MusicMix, musicMoodFor } from '../../core/audio/MusicMix';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Match } from '../match/Match';

/**
 * Plays the looping background track and fades its volume smoothly between the lobby,
 * live play, and ducked moments (goals, replays, half time and final whistle).
 * Waits for the first click, key press or gamepad button press before starting,
 * matching browser autoplay rules without console warnings.
 */
export class BackgroundMusic {
  private readonly audio: HTMLAudioElement;
  private readonly sound;
  private readonly music;
  private readonly match: Match;
  private readonly mix = new MusicMix(0);

  private unlocked = false;
  private starting = false;
  private lastGain = 0;

  constructor(settings: SettingsStore, match: Match) {
    this.sound = settings.values(soundSettings);
    this.music = settings.values(musicSettings);
    this.match = match;

    this.audio = new Audio(musicFile);
    this.audio.loop = true;
    this.audio.preload = 'auto';
    this.audio.volume = 0;

    this.wakeOnFirstTouch();
  }

  /** Call once per drawn frame with real seconds. */
  update(realDeltaTime: number): void {
    const mood = musicMoodFor(this.match.flow.phase);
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
