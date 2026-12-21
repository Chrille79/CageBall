import { describe, expect, it } from 'vitest';
import {
  AI_DIFFICULTY_PRESETS,
  matchAiDifficulty,
  stepAiDifficulty,
} from './AiDifficulty';

describe('AiDifficulty', () => {
  it('orders presets from easier to harder reactions and goalkeeper skill', () => {
    const { easy, medium, hard } = AI_DIFFICULTY_PRESETS;
    expect(easy.reactionTime).toBeGreaterThan(medium.reactionTime);
    expect(medium.reactionTime).toBeGreaterThan(hard.reactionTime);
    expect(easy.keeperMissChance).toBeGreaterThan(medium.keeperMissChance);
    expect(medium.keeperMissChance).toBeGreaterThan(hard.keeperMissChance);
  });

  it('matches each preset and returns undefined when customized', () => {
    expect(matchAiDifficulty(AI_DIFFICULTY_PRESETS.easy)).toBe('easy');
    expect(matchAiDifficulty(AI_DIFFICULTY_PRESETS.medium)).toBe('medium');
    expect(matchAiDifficulty(AI_DIFFICULTY_PRESETS.hard)).toBe('hard');
    expect(
      matchAiDifficulty({ ...AI_DIFFICULTY_PRESETS.medium, reactionTime: 0.5 }),
    ).toBeUndefined();
  });

  it('steps cleanly between easy, medium and hard without wrapping out of bounds', () => {
    expect(stepAiDifficulty('medium', -1)).toBe('easy');
    expect(stepAiDifficulty('easy', -1)).toBe('easy');
    expect(stepAiDifficulty('medium', 1)).toBe('hard');
    expect(stepAiDifficulty('hard', 1)).toBe('hard');
    expect(stepAiDifficulty(undefined, 1)).toBe('hard');
  });
});
