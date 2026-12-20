/** Strength for the two motors inside a gamepad, each from 0 to 1. */
export interface RumbleMotor {
  /** Low-frequency heavy rumble motor. */
  readonly strong: number;
  /** High-frequency light buzz motor. */
  readonly weak: number;
}

/** One rumble burst to play on a gamepad. */
export interface RumblePulse extends RumbleMotor {
  /** How long the rumble lasts, in seconds. */
  readonly duration: number;
}

interface ActivePulse {
  readonly strong: number;
  readonly weak: number;
  readonly duration: number;
  timeLeft: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Tracks overlapping rumble bursts for one gamepad and blends them into a single
 * strong/weak motor output. Holds full strength for the first half of each burst
 * and fades smoothly to zero over the second half, so hits feel punchy without cutting off sharply.
 */
export class RumbleChannel {
  private readonly pulses: ActivePulse[] = [];

  /** True while at least one burst is still playing. */
  get active(): boolean {
    return this.pulses.length > 0;
  }

  /** Starts a new rumble burst. Zero-strength or zero-duration bursts are ignored. */
  trigger(pulse: RumblePulse): void {
    const strong = clamp01(pulse.strong);
    const weak = clamp01(pulse.weak);
    if (pulse.duration <= 0 || (strong <= 0 && weak <= 0)) {
      return;
    }
    this.pulses.push({ strong, weak, duration: pulse.duration, timeLeft: pulse.duration });
  }

  /** Moves time forward in seconds and drops bursts that have finished. */
  step(deltaTime: number): void {
    if (deltaTime <= 0 || this.pulses.length === 0) {
      return;
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i]!;
      pulse.timeLeft -= deltaTime;
      if (pulse.timeLeft <= 0) {
        this.pulses.splice(i, 1);
      }
    }
  }

  /** Combined strength for both motors, scaled by `masterStrength` and clamped to 0..1. */
  output(masterStrength = 1): RumbleMotor {
    if (masterStrength <= 0 || this.pulses.length === 0) {
      return { strong: 0, weak: 0 };
    }
    let strong = 0;
    let weak = 0;
    for (const pulse of this.pulses) {
      const fade = Math.min(1, (pulse.timeLeft / pulse.duration) * 2);
      strong = Math.max(strong, pulse.strong * fade);
      weak = Math.max(weak, pulse.weak * fade);
    }
    return {
      strong: clamp01(strong * masterStrength),
      weak: clamp01(weak * masterStrength),
    };
  }

  /** Stops every active burst at once. */
  clear(): void {
    this.pulses.length = 0;
  }
}
