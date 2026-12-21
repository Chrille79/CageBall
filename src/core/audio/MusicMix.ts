import { MatchPhase } from '../match/MatchFlow';

/** How prominent the background music should be right now. */
export type MusicMood = 'lobby' | 'match' | 'ducked';

/** Volume and ducking settings that shape the background music. */
export interface MusicMixOptions {
  /** Master game volume, 0 to 1. */
  readonly masterVolume: number;
  /** Music's own volume, 0 to 1. */
  readonly musicVolume: number;
  /** How much the music dips during goals, replays and whistles, 0 to 1. */
  readonly goalDuck: number;
  /** Relative music volume while picking teams in the lobby, 0 to 1. */
  readonly lobbyVolume: number;
  /** Seconds to fade smoothly across a full volume change. */
  readonly fadeTime: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Advances to the next track in a playlist, wrapping around cleanly. */
export function nextTrackIndex(current: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  return (current + 1) % count;
}

/** Maps the current match phase to how loud the music should sit in the mix. */
export function musicMoodFor(phase: MatchPhase, paused = false): MusicMood {
  if (paused) {
    return 'lobby';
  }
  switch (phase) {
    case MatchPhase.Playing:
      return 'match';
    case MatchPhase.Waiting:
    case MatchPhase.Countdown:
      return 'lobby';
    case MatchPhase.Celebrating:
    case MatchPhase.Replay:
    case MatchPhase.HalfTime:
    case MatchPhase.OvertimePause:
    case MatchPhase.Finished:
      return 'ducked';
  }
}

/** Target relative level (0 to 1) for a mood before master and music volume are applied. */
export function musicTargetLevel(mood: MusicMood, options: MusicMixOptions): number {
  switch (mood) {
    case 'match':
      return 1;
    case 'lobby':
      return clamp01(options.lobbyVolume);
    case 'ducked':
      return clamp01(1 - options.goalDuck);
  }
}

/**
 * Smoothly fades background music level between the lobby, active play and ducked moments
 * (goals, replays, half time and full time) so cheers and whistles stay clear.
 */
export class MusicMix {
  private currentLevel: number;

  constructor(initialLevel = 0) {
    this.currentLevel = clamp01(initialLevel);
  }

  /** Current relative envelope level, from 0 to 1. */
  get level(): number {
    return this.currentLevel;
  }

  /**
   * Moves the fade forward by `deltaTime` seconds and returns the final gain (0 to 1)
   * ready to apply to the audio player.
   */
  step(deltaTime: number, mood: MusicMood, options: MusicMixOptions): number {
    const target = musicTargetLevel(mood, options);
    if (deltaTime > 0) {
      if (options.fadeTime <= 0) {
        this.currentLevel = target;
      } else {
        const maxChange = deltaTime / options.fadeTime;
        const diff = target - this.currentLevel;
        if (Math.abs(diff) <= maxChange) {
          this.currentLevel = target;
        } else {
          this.currentLevel += Math.sign(diff) * maxChange;
        }
      }
    }
    return clamp01(options.masterVolume) * clamp01(options.musicVolume) * this.currentLevel;
  }
}
