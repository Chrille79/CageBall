import { describe, expect, it } from 'vitest';
import { GoalSide } from '../arena/GoalSide';
import { Team } from '../Team';
import { attackDirectionOf, MatchFlow, MatchPhase, opponentOf } from './MatchFlow';

/** A match that has kicked off. Halves are 60 seconds unless told otherwise. */
function started(kickoffDelay: number, halfLength = 60, halfTimePause = 3): MatchFlow {
  const flow = new MatchFlow({ kickoffDelay, halfLength, halfTimePause });
  flow.restart();
  return flow;
}

describe('MatchFlow', () => {
  it('gives the home team a goal when the ball is in the east goal', () => {
    const flow = started(2);
    const scorers: Team[] = [];
    flow.goalScored.subscribe((team) => scorers.push(team));

    flow.step(1 / 60, GoalSide.East);

    expect(flow.score.home).toBe(1);
    expect(flow.score.away).toBe(0);
    expect(scorers).toEqual([Team.Home]);
  });

  it('gives the away team a goal when the ball is in the west goal', () => {
    const flow = started(2);
    flow.step(1 / 60, GoalSide.West);
    expect(flow.score.away).toBe(1);
  });

  it('counts a goal only once while the ball stays in the net', () => {
    const flow = started(2);
    for (let i = 0; i < 30; i++) {
      flow.step(1 / 60, GoalSide.East);
    }
    expect(flow.score.home).toBe(1);
    expect(flow.isCelebrating).toBe(true);
  });

  it('kicks off again when the pause after a goal is over', () => {
    const flow = started(0.5);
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
    const flow = started(0.1);
    flow.step(0.1, GoalSide.East);
    flow.step(0.2, GoalSide.None);
    flow.step(0.1, GoalSide.West);
    expect(flow.score.home).toBe(1);
    expect(flow.score.away).toBe(1);
  });

  it('does nothing while the ball is in play', () => {
    const flow = started(2);
    flow.step(1, GoalSide.None);
    expect(flow.score.home + flow.score.away).toBe(0);
    expect(flow.isCelebrating).toBe(false);
  });

  it('can be told to kick off at once', () => {
    const flow = started(5);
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

  it('waits for the match to be started', () => {
    const flow = new MatchFlow({ kickoffDelay: 2, halfLength: 60, halfTimePause: 3 });
    flow.step(1, GoalSide.East);
    expect(flow.phase).toBe(MatchPhase.Waiting);
    expect(flow.score.home).toBe(0);
    expect(flow.timeLeft).toBe(60);
  });

  it('counts the clock down while the ball is in play', () => {
    const flow = started(2, 60);
    flow.step(10, GoalSide.None);
    expect(flow.timeLeft).toBeCloseTo(50);
    expect(flow.half).toBe(1);
  });

  it('stops the clock while a goal is celebrated', () => {
    const flow = started(2, 60);
    flow.step(10, GoalSide.None);
    flow.step(0.1, GoalSide.East);
    flow.step(1, GoalSide.East);
    expect(flow.timeLeft).toBeCloseTo(50);
  });

  it('pauses at half time and then kicks off the second half', () => {
    const flow = started(2, 60, 3);
    let halfTimes = 0;
    let kickoffs = 0;
    flow.halfTime.subscribe(() => halfTimes++);
    flow.kickoff.subscribe(() => kickoffs++);

    flow.step(60, GoalSide.None);
    expect(halfTimes).toBe(1);
    expect(flow.phase).toBe(MatchPhase.HalfTime);

    // Nothing counts during the pause.
    flow.step(1, GoalSide.East);
    expect(flow.score.home).toBe(0);
    expect(kickoffs).toBe(0);

    flow.step(2.5, GoalSide.None);
    expect(kickoffs).toBe(1);
    expect(flow.phase).toBe(MatchPhase.Playing);
    expect(flow.half).toBe(2);
    expect(flow.timeLeft).toBe(60);
  });

  it('blows the final whistle after the second half and names the winner', () => {
    const flow = started(0.1, 60, 1);
    const winners: (Team | undefined)[] = [];
    flow.fullTime.subscribe((winner) => winners.push(winner));

    flow.step(0.1, GoalSide.West);
    flow.step(0.2, GoalSide.None);
    flow.step(60, GoalSide.None);
    flow.step(1, GoalSide.None);
    flow.step(60, GoalSide.None);

    expect(winners).toEqual([Team.Away]);
    expect(flow.phase).toBe(MatchPhase.Finished);

    // The match is over: no more goals and no more kickoffs.
    flow.step(1, GoalSide.East);
    flow.startKickoff();
    expect(flow.score.home).toBe(0);
    expect(flow.phase).toBe(MatchPhase.Finished);
  });

  it('has no winner when the score is level', () => {
    const flow = started(2, 10, 0);
    let winner: Team | undefined = Team.Home;
    flow.fullTime.subscribe((team) => (winner = team));
    flow.step(10, GoalSide.None);
    flow.step(0.1, GoalSide.None);
    flow.step(10, GoalSide.None);
    expect(winner).toBeUndefined();
  });

  it('starts over from 0-0 and the first half', () => {
    const flow = started(0.1, 10, 0);
    flow.step(0.1, GoalSide.East);
    flow.step(0.2, GoalSide.None);
    flow.step(10, GoalSide.None);
    flow.step(0.1, GoalSide.None);
    flow.step(10, GoalSide.None);

    flow.restart();

    expect(flow.phase).toBe(MatchPhase.Playing);
    expect(flow.score.home).toBe(0);
    expect(flow.half).toBe(1);
    expect(flow.timeLeft).toBe(10);
  });

  it('follows a half length that is changed during the match', () => {
    const flow = started(2, 60);
    flow.step(10, GoalSide.None);
    flow.timings.halfLength = 30;
    expect(flow.timeLeft).toBeCloseTo(20);
  });

  describe('replays', () => {
    function withReplay(replayDelay = 1.5): MatchFlow {
      const flow = new MatchFlow({ kickoffDelay: 2, halfLength: 60, halfTimePause: 3, replayDelay });
      flow.restart();
      return flow;
    }

    it('starts the replay after the replay delay, with the scoring team', () => {
      const flow = withReplay(1.5);
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));

      flow.step(1 / 60, GoalSide.West);
      flow.step(1.4, GoalSide.West);
      expect(replays).toEqual([]);

      flow.step(0.2, GoalSide.West);
      expect(replays).toEqual([Team.Away]);
      expect(flow.phase).toBe(MatchPhase.Replay);
    });

    it('waits for the replay to end before the kickoff', () => {
      const flow = withReplay(1);
      let kickoffs = 0;
      flow.kickoff.subscribe(() => kickoffs++);
      flow.step(1 / 60, GoalSide.East);
      flow.step(1.1, GoalSide.None);

      flow.step(30, GoalSide.None);
      expect(kickoffs).toBe(0);
      expect(flow.isRunning).toBe(false);

      flow.endReplay();
      expect(kickoffs).toBe(1);
      expect(flow.phase).toBe(MatchPhase.Playing);
    });

    it('keeps the clock still during the replay', () => {
      const flow = withReplay(1);
      flow.step(10, GoalSide.None);
      flow.step(1 / 60, GoalSide.East);
      flow.step(1.1, GoalSide.None);
      flow.step(30, GoalSide.None);
      flow.endReplay();

      expect(flow.timeLeft).toBeCloseTo(50);
    });

    it('lets a kickoff skip the replay', () => {
      const flow = withReplay(1);
      flow.step(1 / 60, GoalSide.East);
      flow.step(1.1, GoalSide.None);

      flow.startKickoff();

      expect(flow.phase).toBe(MatchPhase.Playing);
    });

    it('skips a pending replay when a kickoff comes first', () => {
      const flow = withReplay(1);
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));
      flow.step(1 / 60, GoalSide.East);

      flow.startKickoff();
      flow.step(2, GoalSide.None);

      expect(replays).toEqual([]);
      expect(flow.phase).toBe(MatchPhase.Playing);
    });

    it('ignores endReplay when no replay is showing', () => {
      const flow = withReplay(1);
      let kickoffs = 0;
      flow.kickoff.subscribe(() => kickoffs++);

      flow.endReplay();

      expect(kickoffs).toBe(0);
    });

    it('kicks off after the kickoff delay when replays are off', () => {
      const flow = started(2);
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));
      flow.step(1 / 60, GoalSide.East);
      flow.step(2.1, GoalSide.None);

      expect(replays).toEqual([]);
      expect(flow.phase).toBe(MatchPhase.Playing);
    });
  });

  describe('Golden Goal overtime', () => {
    function withGoldenGoal(replayDelay?: number): MatchFlow {
      const flow = new MatchFlow({
        kickoffDelay: 1,
        halfLength: 10,
        halfTimePause: 2,
        replayDelay,
        goldenGoal: true,
      });
      flow.restart();
      return flow;
    }

    it('enters Golden Goal when tied after full time and ends immediately after the winning goal', () => {
      const flow = withGoldenGoal();
      let overtimes = 0;
      let winner: Team | undefined;
      flow.overtimeStarted.subscribe(() => overtimes++);
      flow.fullTime.subscribe((team) => (winner = team));

      // Play through both halves 0-0.
      flow.step(10, GoalSide.None);
      flow.step(2, GoalSide.None);
      flow.step(10, GoalSide.None);

      expect(overtimes).toBe(1);
      expect(flow.isOvertime).toBe(true);
      expect(flow.phase).toBe(MatchPhase.OvertimePause);
      expect(winner).toBeUndefined();

      // Pause ends -> overtime kicks off and clock counts up.
      flow.step(2, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.Playing);
      flow.step(15, GoalSide.None);
      expect(flow.overtimePlayed).toBeCloseTo(15);
      expect(flow.phase).toBe(MatchPhase.Playing);

      // Away scores -> celebrates -> match finishes with Away as winner.
      flow.step(0.1, GoalSide.West);
      expect(flow.wonByGoldenGoal).toBe(true);
      expect(flow.phase).toBe(MatchPhase.Celebrating);
      flow.step(1.1, GoalSide.None);

      expect(flow.phase).toBe(MatchPhase.Finished);
      expect(winner).toBe(Team.Away);
    });

    it('still shows the winning replay before blowing full time when replays are on', () => {
      const flow = withGoldenGoal(1);
      const winners: (Team | undefined)[] = [];
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));
      flow.fullTime.subscribe((team) => winners.push(team));

      flow.step(10, GoalSide.None);
      flow.step(2, GoalSide.None);
      flow.step(10, GoalSide.None);
      flow.step(2, GoalSide.None);

      flow.step(0.1, GoalSide.East);
      flow.step(1.1, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.Replay);
      expect(replays).toEqual([Team.Home]);
      expect(winners).toEqual([]);

      flow.endReplay();
      expect(flow.phase).toBe(MatchPhase.Finished);
      expect(winners).toEqual([Team.Home]);
    });
  });

  describe('kickoff countdown', () => {
    it('counts down 3-2-1 before kicking off and freezes play until KÖR', () => {
      const flow = new MatchFlow({
        kickoffDelay: 1,
        halfLength: 30,
        halfTimePause: 2,
        countdownStep: 0.6,
      });
      const ticks: number[] = [];
      let lineups = 0;
      let kickoffs = 0;
      flow.lineupRequested.subscribe(() => lineups++);
      flow.countdownTick.subscribe((value) => ticks.push(value));
      flow.kickoff.subscribe(() => kickoffs++);

      flow.restart();
      expect(flow.phase).toBe(MatchPhase.Countdown);
      expect(flow.isRunning).toBe(false);
      expect(flow.countdownValue).toBe(3);
      expect(lineups).toBe(1);
      expect(ticks).toEqual([3]);
      expect(kickoffs).toBe(0);

      flow.step(0.6, GoalSide.East);
      expect(flow.countdownValue).toBe(2);
      expect(flow.score.home).toBe(0);

      flow.step(0.6, GoalSide.None);
      expect(flow.countdownValue).toBe(1);

      flow.step(0.6, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.Playing);
      expect(flow.countdownValue).toBe(0);
      expect(ticks).toEqual([3, 2, 1]);
      expect(kickoffs).toBe(1);
    });

    it('lets startKickoff skip the countdown immediately', () => {
      const flow = new MatchFlow({
        kickoffDelay: 1,
        halfLength: 30,
        halfTimePause: 2,
        countdownStep: 0.6,
      });
      flow.restart();
      expect(flow.phase).toBe(MatchPhase.Countdown);

      flow.startKickoff();
      expect(flow.phase).toBe(MatchPhase.Playing);
      expect(flow.countdownValue).toBe(0);
    });
  });

  describe('celebration length and skip', () => {
    it('extends celebration so long dance clips finish before replay starts', () => {
      const flow = new MatchFlow({
        kickoffDelay: 2,
        replayDelay: 2,
        halfLength: 60,
        halfTimePause: 2,
      });
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));

      flow.restart();
      flow.step(0.1, GoalSide.East);
      expect(flow.phase).toBe(MatchPhase.Celebrating);

      flow.extendCelebration(8.5);
      flow.step(5, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.Celebrating);
      expect(replays).toEqual([]);

      flow.step(3.6, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.Replay);
      expect(replays).toEqual([Team.Home]);
    });

    it('lets skipCelebration jump straight to replay', () => {
      const flow = new MatchFlow({
        kickoffDelay: 2,
        replayDelay: 2,
        halfLength: 60,
        halfTimePause: 2,
      });
      const replays: Team[] = [];
      flow.replayStarted.subscribe((team) => replays.push(team));

      flow.restart();
      flow.step(0.1, GoalSide.West);
      flow.extendCelebration(12);
      expect(flow.phase).toBe(MatchPhase.Celebrating);

      flow.skipCelebration();
      expect(flow.phase).toBe(MatchPhase.Replay);
      expect(replays).toEqual([Team.Away]);
    });

    it('lets debug jumpToHalfEnd trigger Golden Goal and triggerFullTime end the match', () => {
      const flow = new MatchFlow({
        kickoffDelay: 2,
        halfLength: 60,
        halfTimePause: 1,
        goldenGoal: true,
      });
      let overtime = 0;
      let finished = 0;
      flow.overtimeStarted.subscribe(() => overtime++);
      flow.fullTime.subscribe(() => finished++);

      flow.jumpToHalfEnd(2, 1, true);
      expect(flow.phase).toBe(MatchPhase.Playing);
      expect(flow.score.home).toBe(1);
      expect(flow.score.away).toBe(1);

      flow.step(1.1, GoalSide.None);
      expect(flow.phase).toBe(MatchPhase.OvertimePause);
      expect(overtime).toBe(1);

      flow.triggerFullTime();
      expect(flow.phase).toBe(MatchPhase.Finished);
      expect(finished).toBe(1);
    });
  });
});
