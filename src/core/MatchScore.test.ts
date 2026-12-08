import { describe, expect, it } from 'vitest';
import { MatchScore } from './MatchScore';
import { Team } from './Team';

describe('MatchScore', () => {
  it('starts at zero–zero', () => {
    const score = new MatchScore();

    expect(score.home).toBe(0);
    expect(score.away).toBe(0);
  });

  it('increases only the scoring team when a goal is added', () => {
    const score = new MatchScore();

    score.addGoal(Team.Away);
    score.addGoal(Team.Away);
    score.addGoal(Team.Home);

    expect(score.goalsFor(Team.Home)).toBe(1);
    expect(score.goalsFor(Team.Away)).toBe(2);
  });

  it('raises goalScored with the scoring team', () => {
    const score = new MatchScore();
    let scorer: Team | null = null;
    score.goalScored.subscribe((team) => {
      scorer = team;
    });

    score.addGoal(Team.Away);

    expect(scorer).toBe(Team.Away);
  });

  it('clears both teams on reset', () => {
    const score = new MatchScore();
    score.addGoal(Team.Home);
    score.addGoal(Team.Away);

    score.reset();

    expect(score.home).toBe(0);
    expect(score.away).toBe(0);
  });
});
