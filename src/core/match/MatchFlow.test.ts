import { describe, expect, it } from 'vitest';
import { GoalSide } from '../arena/GoalSide';
import { Team } from '../Team';
import { attackDirectionOf, MatchFlow, opponentOf } from './MatchFlow';

describe('MatchFlow', () => {
  it('gives the home team a goal when the ball is in the east goal', () => {
    const flow = new MatchFlow(2);
    const scorers: Team[] = [];
    flow.goalScored.subscribe((team) => scorers.push(team));

    flow.step(1 / 60, GoalSide.East);

    expect(flow.score.home).toBe(1);
    expect(flow.score.away).toBe(0);
    expect(scorers).toEqual([Team.Home]);
  });

  it('gives the away team a goal when the ball is in the west goal', () => {
    const flow = new MatchFlow(2);
    flow.step(1 / 60, GoalSide.West);
    expect(flow.score.away).toBe(1);
  });

  it('counts a goal only once while the ball stays in the net', () => {
    const flow = new MatchFlow(2);
    for (let i = 0; i < 30; i++) {
      flow.step(1 / 60, GoalSide.East);
    }
    expect(flow.score.home).toBe(1);
    expect(flow.isCelebrating).toBe(true);
  });

  it('kicks off again when the pause after a goal is over', () => {
    const flow = new MatchFlow(0.5);
    let kickoffs = 0;
    flow.kickoff.subscribe(() => kickoffs++);

    flow.step(0.1, GoalSide.East);
    flow.step(0.3, GoalSide.East);
    expect(kickoffs).toBe(0);

    flow.step(0.3, GoalSide.East);
    expect(kickoffs).toBe(1);
    expect(flow.isCelebrating).toBe(false);
  });

  it('can score again after the kickoff', () => {
    const flow = new MatchFlow(0.1);
    flow.step(0.1, GoalSide.East);
    flow.step(0.2, GoalSide.None);
    flow.step(0.1, GoalSide.West);
    expect(flow.score.home).toBe(1);
    expect(flow.score.away).toBe(1);
  });

  it('does nothing while the ball is in play', () => {
    const flow = new MatchFlow(2);
    flow.step(1, GoalSide.None);
    expect(flow.score.home + flow.score.away).toBe(0);
    expect(flow.isCelebrating).toBe(false);
  });

  it('can be told to kick off at once', () => {
    const flow = new MatchFlow(5);
    let kickoffs = 0;
    flow.kickoff.subscribe(() => kickoffs++);
    flow.step(0.1, GoalSide.East);

    flow.startKickoff();

    expect(kickoffs).toBe(1);
    expect(flow.isCelebrating).toBe(false);
  });

  it('lets the home team attack east and the away team west', () => {
    expect(attackDirectionOf(Team.Home)).toBe(1);
    expect(attackDirectionOf(Team.Away)).toBe(-1);
    expect(opponentOf(Team.Home)).toBe(Team.Away);
    expect(opponentOf(Team.Away)).toBe(Team.Home);
  });
});
