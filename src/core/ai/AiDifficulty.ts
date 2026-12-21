/** The three AI difficulty levels selectable in the lobby. */
export type AiDifficulty = 'easy' | 'medium' | 'hard';

export const AI_DIFFICULTIES: readonly AiDifficulty[] = ['easy', 'medium', 'hard'];

/** The subset of `aiSettings` shaped by the AI difficulty preset. */
export interface AiDifficultyProfile {
  readonly reactionTime: number;
  readonly shotChargeChance: number;
  readonly crossChance: number;
  readonly bicycleKickChance: number;
  readonly pressureDistance: number;
  readonly tackleRange: number;
  readonly roleDiscipline: number;
  readonly keeperRushDistance: number;
  readonly keeperDiveTime: number;
  readonly keeperMissChance: number;
}

export const AI_DIFFICULTY_PRESETS: Readonly<Record<AiDifficulty, AiDifficultyProfile>> = {
  easy: {
    reactionTime: 0.34,
    shotChargeChance: 0.2,
    crossChance: 0.1,
    bicycleKickChance: 0.1,
    pressureDistance: 3.5,
    tackleRange: 1.8,
    roleDiscipline: 0.35,
    keeperRushDistance: 4.5,
    keeperDiveTime: 0.32,
    keeperMissChance: 0.55,
  },
  medium: {
    reactionTime: 0.15,
    shotChargeChance: 0.6,
    crossChance: 0.35,
    bicycleKickChance: 0.35,
    pressureDistance: 4.5,
    tackleRange: 2.2,
    roleDiscipline: 0.55,
    keeperRushDistance: 6,
    keeperDiveTime: 0.45,
    keeperMissChance: 0.3,
  },
  hard: {
    reactionTime: 0.07,
    shotChargeChance: 0.85,
    crossChance: 0.55,
    bicycleKickChance: 0.55,
    pressureDistance: 5.5,
    tackleRange: 2.4,
    roleDiscipline: 0.72,
    keeperRushDistance: 7.5,
    keeperDiveTime: 0.62,
    keeperMissChance: 0.1,
  },
};

/** Returns which difficulty preset matches `values`, or `undefined` if tweaked by hand. */
export function matchAiDifficulty(values: AiDifficultyProfile): AiDifficulty | undefined {
  for (const level of AI_DIFFICULTIES) {
    const preset = AI_DIFFICULTY_PRESETS[level];
    const matches = (Object.keys(preset) as (keyof AiDifficultyProfile)[]).every(
      (key) => Math.abs(values[key] - preset[key]) < 0.015,
    );
    if (matches) {
      return level;
    }
  }
  return undefined;
}

/** Steps difficulty left (-1) or right (+1), clamped to easy..hard. */
export function stepAiDifficulty(
  current: AiDifficulty | undefined,
  delta: -1 | 1,
): AiDifficulty {
  const index = current === undefined ? 1 : AI_DIFFICULTIES.indexOf(current);
  const next = Math.max(0, Math.min(AI_DIFFICULTIES.length - 1, index + delta));
  return AI_DIFFICULTIES[next]!;
}
