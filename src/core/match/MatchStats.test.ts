import { describe, expect, it } from 'vitest';
import { Team } from '../Team';
import { MatchStats } from './MatchStats';

describe('MatchStats', () => {
  it('counts team and player stats and credits the last touch on the scoring team', () => {
    const stats = new MatchStats();
    stats.registerPlayer('h1', 'Amy', Team.Home);
    stats.registerPlayer('h2', 'Ty', Team.Home);
    stats.registerPlayer('a1', 'Granny', Team.Away);

    stats.recordPass('h2');
    stats.recordShot('h1');
    stats.recordWallBounce();
    stats.recordSave('a1');
    stats.recordShot('h1');
    const scorer = stats.recordGoal(Team.Home);
    stats.recordTackle(Team.Away);

    expect(scorer).toBe('Amy');
    expect(stats.of(Team.Home)).toEqual({
      goals: 1,
      shots: 2,
      saves: 0,
      tackles: 0,
      passes: 1,
      wallBounces: 1,
    });
    expect(stats.of(Team.Away)).toEqual({
      goals: 0,
      shots: 0,
      saves: 1,
      tackles: 1,
      passes: 0,
      wallBounces: 0,
    });
  });

  it('picks the highest-impact player as MVP and resets cleanly for a new match', () => {
    const stats = new MatchStats();
    stats.registerPlayer('h1', 'Amy', Team.Home);
    stats.registerPlayer('a1', 'Granny', Team.Away);

    expect(stats.mvp()).toBeUndefined();

    stats.recordShot('h1');
    stats.recordGoal(Team.Home);
    stats.recordSave('a1');
    stats.recordSave('a1');
    stats.recordSave('a1');

    // Granny's 3 saves (7.5) beat Amy's 1 goal + 1 shot (4.6 + 0.5 win bonus = 5.1).
    expect(stats.mvp(Team.Home)?.name).toBe('Granny');

    stats.reset();
    expect(stats.of(Team.Home).goals).toBe(0);
    expect(stats.mvp()).toBeUndefined();
  });
});
