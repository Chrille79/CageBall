import { MatchPhase } from '../match/MatchFlow';

/** How intense the stadium ambience bed should feel right now. */
export type CrowdMood =
  | 'paused'
  | 'lobby'
  | 'countdown'
  | 'match'
  | 'overtime'
  | 'celebrating'
  | 'replay'
  | 'break'
  | 'finished';

/** Volume and fading settings that shape the continuous stadium ambience. */
export interface CrowdMixOptions {
  /** Master game volume, 0 to 1. */
  readonly masterVolume: number;
  /** Crowd ambience's own volume, 0 to 1. */
  readonly ambienceVolume: number;
  /** Relative ambience level while picking teams in the lobby, 0 to 1. */
  readonly lobbyVolume: number;
  /** Seconds to fade across a full 0 -> 1 level swing. */
  readonly fadeTime: number;
}

/** Tuning for periodic spontaneous stadium chants during live play. */
export interface ChantScheduleOptions {
  /** How often chants fire: 0 = never, 0.5 = normal, 1 = frequent. */
  readonly frequency: number;
  /** True during sudden-death Golden Goal overtime (shorter cooldowns). */
  readonly isOvertime: boolean;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Maps the current match phase to how energetic the crowd ambience should be. */
export function crowdMoodFor(
  phase: MatchPhase,
  isOvertime = false,
  paused = false,
): CrowdMood {
  if (paused) {
    return 'paused';
  }
  switch (phase) {
    case MatchPhase.Waiting:
      return 'lobby';
    case MatchPhase.Countdown:
      return 'countdown';
    case MatchPhase.Playing:
      return isOvertime ? 'overtime' : 'match';
    case MatchPhase.Celebrating:
      return 'celebrating';
    case MatchPhase.Replay:
      return 'replay';
    case MatchPhase.HalfTime:
    case MatchPhase.OvertimePause:
      return 'break';
    case MatchPhase.Finished:
      return 'finished';
  }
}

/** Relative ambience level (0 to 1) before master and crowd ambience volume are applied. */
export function crowdTargetLevel(mood: CrowdMood, options: CrowdMixOptions): number {
  switch (mood) {
    case 'paused':
      return 0.12;
    case 'lobby':
      return clamp01(options.lobbyVolume);
    case 'countdown':
      return 0.72;
    case 'match':
      return 0.82;
    case 'overtime':
      return 0.96;
    case 'celebrating':
      return 1;
    case 'replay':
      return 0.58;
    case 'break':
      return 0.5;
    case 'finished':
      return 0.55;
  }
}

/**
 * Smoothly fades the continuous stadium ambience between lobby, live play,
 * Golden Goal overtime, goal celebrations and pause.
 */
export class CrowdMix {
  private currentLevel: number;

  constructor(initialLevel = 0) {
    this.currentLevel = clamp01(initialLevel);
  }

  /** Current relative envelope level, from 0 to 1. */
  get level(): number {
    return this.currentLevel;
  }

  /**
   * Advances the fade by `deltaTime` seconds and returns the final gain (0 to 1)
   * ready to apply to the ambience output.
   */
  step(deltaTime: number, mood: CrowdMood, options: CrowdMixOptions): number {
    const target = crowdTargetLevel(mood, options);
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
    return clamp01(options.masterVolume) * clamp01(options.ambienceVolume) * this.currentLevel;
  }
}

/** Picks a random chant index while avoiding playing the same chant twice in a row. */
export function pickNextChantIndex(
  lastIndex: number,
  count: number,
  random: () => number = Math.random,
): number {
  if (count <= 1) {
    return 0;
  }
  const r = clamp01(random());
  if (lastIndex < 0 || lastIndex >= count) {
    return Math.min(count - 1, Math.floor(r * count));
  }
  const offset = 1 + Math.min(count - 2, Math.floor(r * (count - 1)));
  return (lastIndex + offset) % count;
}

/**
 * Decides when spontaneous stadium chants should kick in during live play,
 * avoiding overlaps with goals, saves or back-to-back repeats.
 */
export class ChantScheduler {
  private cooldown: number;
  private lastIndex = -1;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.cooldown = this.initialDelay();
  }

  /** Remaining seconds until the next chant may start. */
  get timeUntilNext(): number {
    return this.cooldown;
  }

  /** Pushes back the next chant after a big reaction (goal roar, save cheer, applause). */
  defer(minSeconds: number): void {
    if (this.cooldown < minSeconds) {
      this.cooldown = minSeconds;
    }
  }

  /** Resets the timer for a fresh match start. */
  reset(): void {
    this.cooldown = this.initialDelay();
  }

  /**
   * Advances the timer during live play. Returns a chant index (`0..chantCount-1`)
   * when it is time to trigger one, or `undefined` otherwise.
   */
  step(
    deltaTime: number,
    canChant: boolean,
    chantCount: number,
    options: ChantScheduleOptions,
  ): number | undefined {
    const freq = clamp01(options.frequency);
    if (!canChant || chantCount <= 0 || freq <= 0 || deltaTime <= 0) {
      return undefined;
    }

    const pace = options.isOvertime ? 1.45 : 1;
    this.cooldown -= deltaTime * pace;
    if (this.cooldown > 0) {
      return undefined;
    }

    const index = pickNextChantIndex(this.lastIndex, chantCount, this.random);
    this.lastIndex = index;
    this.cooldown = this.nextInterval(freq);
    return index;
  }

  private initialDelay(): number {
    return 7 + clamp01(this.random()) * 6;
  }

  private nextInterval(frequency: number): number {
    // frequency = 1 -> 14..22 s, frequency = 0.5 -> 24..36 s, frequency = 0.1 -> 42..58 s
    const baseMin = 14 + (1 - frequency) * 28;
    const spread = 8 + (1 - frequency) * 8;
    return baseMin + clamp01(this.random()) * spread;
  }
}
