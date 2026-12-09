/** How fast a replay plays, and where it slows down. */
export interface ReplayPace {
  /** How fast the replay plays most of the time. 1 = as fast as it happened. */
  readonly speed: number;
  /** How fast it plays around the moment the ball goes in. */
  readonly goalSpeed: number;
  /** How many seconds before the goal the slowest part begins. */
  readonly goalWindow: number;
}

/** How many recorded seconds it takes to go from the normal speed to the goal speed. */
const SLOWDOWN_LENGTH = 0.3;

/**
 * How fast the replay plays at `time` in the recording, when the ball went in at `goalTime`.
 * It plays at the normal speed, softly slows down to the goal speed just before the goal
 * and stays there until the end.
 */
export function replayRate(time: number, goalTime: number, pace: ReplayPace): number {
  const slowFrom = goalTime - pace.goalWindow;
  const blend = smoothStep((time - (slowFrom - SLOWDOWN_LENGTH)) / SLOWDOWN_LENGTH);
  const rate = pace.speed + (pace.goalSpeed - pace.speed) * blend;
  return Math.max(0.01, rate);
}

/** Which two recorded frames a moment falls between, and how far between them. */
export interface FramePick {
  /** The frame at or just before the moment. */
  readonly index: number;
  /** The frame after it, or the same frame at the very end. */
  readonly next: number;
  /** 0 = exactly at `index`, 1 = exactly at `next`. */
  readonly blend: number;
}

/**
 * Finds where `time` falls among recorded frames. `timeOf` gives the time of each frame,
 * which must grow from the first to the last. Times outside the recording give its first or last frame.
 */
export function pickFrame(count: number, timeOf: (index: number) => number, time: number): FramePick {
  if (count <= 0) {
    return { index: 0, next: 0, blend: 0 };
  }
  const last = count - 1;
  if (time <= timeOf(0)) {
    return { index: 0, next: 0, blend: 0 };
  }
  if (time >= timeOf(last)) {
    return { index: last, next: last, blend: 0 };
  }

  // The last frame at or before the time.
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (timeOf(middle) <= time) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const from = timeOf(low);
  const to = timeOf(high);
  return { index: low, next: high, blend: to > from ? (time - from) / (to - from) : 0 };
}

function smoothStep(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}
