import { describe, expect, it } from 'vitest';
import { PlayerRole } from '../ai/AiTypes';
import { formationPosition } from './Formation';

describe('formationPosition', () => {
  it('puts the home goalkeeper near the goal at negative X', () => {
    const position = formationPosition(
      { role: PlayerRole.Goalkeeper, forward: 0.04, side: 0 },
      1,
      64,
      32,
    );
    expect(position.x).toBeCloseTo(-29.44);
    expect(position.z).toBeCloseTo(0);
  });

  it('mirrors the away team through the center spot', () => {
    const slot = { role: PlayerRole.Forward, forward: 0.42, side: 0.45 };
    const home = formationPosition(slot, 1, 64, 32);
    const away = formationPosition(slot, -1, 64, 32);
    expect(away.x).toBeCloseTo(-home.x);
    expect(away.z).toBeCloseTo(-home.z);
  });

  it('reaches the sideline when side is 1', () => {
    const position = formationPosition({ role: PlayerRole.Midfielder, forward: 0.5, side: 1 }, 1, 64, 32);
    expect(position.x).toBeCloseTo(0);
    expect(position.z).toBeCloseTo(16);
  });
});
