import { GoalSide } from '../arena/GoalSide';
import { MatchScore } from '../MatchScore';
import { Signal } from '../Signal';
import { Team } from '../Team';

/** +1 when the team attacks towards positive X, otherwise -1. The home team attacks east. */
export function attackDirectionOf(team: Team): 1 | -1 {
  return team === Team.Home ? 1 : -1;
}

/** The other team. */
export function opponentOf(team: Team): Team {
  return team === Team.Home ? Team.Away : Team.Home;
}

/** Where in a match we are. */
export const MatchPhase = {
  /** Before the first kickoff, for example while people pick teams. */
  Waiting: 'waiting',
  /** Brief 3-2-1 countdown before match start, second half or Golden Goal kickoff. */
  Countdown: 'countdown',
  Playing: 'playing',
  /** From a goal until the next kickoff, or until its replay. */
  Celebrating: 'celebrating',
  /** A replay of the goal is shown. Lasts until `endReplay` is called. */
  Replay: 'replay',
  /** The pause between the two halves. */
  HalfTime: 'halfTime',
  /** Brief dramatic pause after a tied second half before Golden Goal overtime kicks off. */
  OvertimePause: 'overtimePause',
  /** After the final whistle. */
  Finished: 'finished',
} as const;

export type MatchPhase = (typeof MatchPhase)[keyof typeof MatchPhase];

/** The numbers that shape a match. All of them are in seconds and can be changed while the game runs. */
export interface MatchTimings {
  /** From a goal until the next kickoff, when there is no replay. */
  kickoffDelay: number;
  /** From a goal until its replay starts. Leave it out for no replays. */
  replayDelay?: number;
  /** How long one half is. A match has two. */
  halfLength: number;
  /** The pause between the halves. */
  halfTimePause: number;
  /** When true, a level score after the second half goes to sudden-death Golden Goal overtime. */
  goldenGoal?: boolean;
  /** Seconds per beat of the 3-2-1 kickoff countdown. Leave out or 0 for instant kickoff. */
  countdownStep?: number;
}

/**
 * The flow of a match: runs the clock over two halves, notices goals, keeps the score and
 * calls for kickoffs. The clock stands still while a goal is celebrated.
 * Knows nothing about players or physics.
 */
export class MatchFlow {
  /** The goals so far. */
  readonly score = new MatchScore();

  /** Raised when a team scores. The value is the team that scored. */
  readonly goalScored = new Signal<Team>();

  /** Raised when players should line up in formation before a 3-2-1 countdown starts. */
  readonly lineupRequested = new Signal<void>();

  /** Raised for each beat of the kickoff countdown: 3, 2, then 1. */
  readonly countdownTick = new Signal<number>();

  /** Raised when everyone should line up and the ball go to the center spot. */
  readonly kickoff = new Signal<void>();

  /** Raised when the replay of a goal should start. The value is the team that scored. */
  readonly replayStarted = new Signal<Team>();

  /** Raised when the first half is over. */
  readonly halfTime = new Signal<void>();

  /** Raised when a tied match enters sudden-death Golden Goal overtime. */
  readonly overtimeStarted = new Signal<void>();

  /** Raised at the final whistle. The value is the winner, or nothing when the match is a draw. */
  readonly fullTime = new Signal<Team | undefined>();

  timings: MatchTimings;

  private currentPhase: MatchPhase = MatchPhase.Waiting;
  private currentHalf: 1 | 2 = 1;
  private playedInHalf = 0;
  private overtimeElapsed = 0;
  private inOvertime = false;
  private goldenGoalDecided = false;
  private countdownBeatsLeft = 0;
  private countdownTimer = 0;
  private pauseLeft = 0;
  private lastScorer: Team = Team.Home;
  private replayPending = false;

  constructor(timings: MatchTimings) {
    this.timings = { ...timings };
  }

  get phase(): MatchPhase {
    return this.currentPhase;
  }

  /** Which half is being played, 1 or 2. */
  get half(): 1 | 2 {
    return this.currentHalf;
  }

  /** Seconds left of the half that is being played. */
  get timeLeft(): number {
    return Math.max(0, this.timings.halfLength - this.playedInHalf);
  }

  /** True once Golden Goal overtime has been triggered (during the intro pause, live play, and winning replay). */
  get isOvertime(): boolean {
    return this.inOvertime;
  }

  /** Seconds elapsed in Golden Goal overtime (counts up). */
  get overtimePlayed(): number {
    return this.overtimeElapsed;
  }

  /** True when the match was won by a sudden-death Golden Goal. */
  get wonByGoldenGoal(): boolean {
    return this.goldenGoalDecided;
  }

  /** Current countdown number (3, 2 or 1) during `MatchPhase.Countdown`, otherwise 0. */
  get countdownValue(): number {
    return this.currentPhase === MatchPhase.Countdown ? this.countdownBeatsLeft : 0;
  }

  /** True from a goal until the next kickoff. */
  get isCelebrating(): boolean {
    return this.currentPhase === MatchPhase.Celebrating;
  }

  /** True while the ball is in play, also during the cheering after a goal. */
  get isRunning(): boolean {
    return (
      this.currentPhase === MatchPhase.Playing || this.currentPhase === MatchPhase.Celebrating
    );
  }

  /** The team that is ahead, or nothing when the score is level. */
  get leader(): Team | undefined {
    if (this.score.home === this.score.away) {
      return undefined;
    }
    return this.score.home > this.score.away ? Team.Home : Team.Away;
  }

  /**
   * Moves the match forward. Call once per physics step and tell which goal the ball is in, if any.
   */
  step(deltaTime: number, ballIn: GoalSide): void {
    switch (this.currentPhase) {
      case MatchPhase.Waiting:
      case MatchPhase.Finished:
      case MatchPhase.Replay:
        return;

      case MatchPhase.Countdown:
        this.countdownTimer -= deltaTime;
        if (this.countdownTimer > 0) {
          return;
        }
        this.countdownBeatsLeft--;
        if (this.countdownBeatsLeft > 0) {
          this.countdownTimer += this.countdownDuration();
          this.countdownTick.emit(this.countdownBeatsLeft);
        } else {
          this.play();
        }
        return;

      case MatchPhase.Celebrating:
        this.pauseLeft -= deltaTime;
        if (this.pauseLeft > 0) {
          return;
        }
        if (this.replayPending) {
          this.replayPending = false;
          this.currentPhase = MatchPhase.Replay;
          this.replayStarted.emit(this.lastScorer);
        } else if (this.goldenGoalDecided) {
          this.finishMatch();
        } else {
          this.play();
        }
        return;

      case MatchPhase.HalfTime:
        this.pauseLeft -= deltaTime;
        if (this.pauseLeft <= 0) {
          this.startSecondHalf();
        }
        return;

      case MatchPhase.OvertimePause:
        this.pauseLeft -= deltaTime;
        if (this.pauseLeft <= 0) {
          this.beginPlay();
        }
        return;
    }

    if (ballIn !== GoalSide.None) {
      // The home team attacks the east goal, so a ball in there is a home goal.
      const scorer = ballIn === GoalSide.East ? Team.Home : Team.Away;
      const replayDelay = this.timings.replayDelay;
      this.currentPhase = MatchPhase.Celebrating;
      this.replayPending = replayDelay !== undefined;
      this.pauseLeft = replayDelay ?? this.timings.kickoffDelay;
      this.lastScorer = scorer;
      if (this.inOvertime) {
        this.goldenGoalDecided = true;
      }
      this.score.addGoal(scorer);
      this.goalScored.emit(scorer);
      return;
    }

    if (this.inOvertime) {
      this.overtimeElapsed += deltaTime;
      return;
    }

    this.playedInHalf += deltaTime;
    if (this.playedInHalf < this.timings.halfLength) {
      return;
    }

    if (this.currentHalf === 1) {
      this.currentPhase = MatchPhase.HalfTime;
      this.pauseLeft = this.timings.halfTimePause;
      this.halfTime.emit();
    } else if (this.leader === undefined && this.timings.goldenGoal) {
      this.inOvertime = true;
      this.overtimeElapsed = 0;
      this.currentPhase = MatchPhase.OvertimePause;
      this.pauseLeft = this.timings.halfTimePause;
      this.overtimeStarted.emit();
    } else {
      this.finishMatch();
    }
  }

  /** Starts a new match from 0–0 with a kickoff (preceded by a 3-2-1 countdown when enabled). */
  restart(): void {
    this.score.reset();
    this.currentHalf = 1;
    this.playedInHalf = 0;
    this.overtimeElapsed = 0;
    this.inOvertime = false;
    this.goldenGoalDecided = false;
    this.beginPlay();
  }

  /** Ends the match without a final whistle and waits for a new one to start. */
  stop(): void {
    this.score.reset();
    this.currentHalf = 1;
    this.playedInHalf = 0;
    this.overtimeElapsed = 0;
    this.inOvertime = false;
    this.goldenGoalDecided = false;
    this.countdownBeatsLeft = 0;
    this.countdownTimer = 0;
    this.replayPending = false;
    this.currentPhase = MatchPhase.Waiting;
  }

  /**
   * Ensures the current goal celebration lasts at least `minDuration` seconds (in game time)
   * so long celebration animations can finish before the replay or next kickoff begins.
   */
  extendCelebration(minDuration: number): void {
    if (this.currentPhase === MatchPhase.Celebrating && minDuration > this.pauseLeft) {
      this.pauseLeft = minDuration;
    }
  }

  /** Ends an active goal celebration right away and moves on to the replay or next kickoff. */
  skipCelebration(): void {
    if (this.currentPhase !== MatchPhase.Celebrating) {
      return;
    }
    this.pauseLeft = 0;
    if (this.replayPending) {
      this.replayPending = false;
      this.currentPhase = MatchPhase.Replay;
      this.replayStarted.emit(this.lastScorer);
    } else if (this.goldenGoalDecided) {
      this.finishMatch();
    } else {
      this.play();
    }
  }

  /**
   * Jumps the match clock close to the end of the chosen half (for rapid testing of
   * half-time, Golden Goal overtime, or full-time transitions).
   */
  jumpToHalfEnd(half: 1 | 2, secondsLeft = 1.5, tieScore = false): void {
    if (this.currentPhase === MatchPhase.Waiting || this.currentPhase === MatchPhase.Finished) {
      this.score.reset();
    }
    this.inOvertime = false;
    this.overtimeElapsed = 0;
    this.goldenGoalDecided = false;
    this.replayPending = false;
    this.countdownBeatsLeft = 0;
    this.countdownTimer = 0;
    this.currentHalf = half;
    this.playedInHalf = Math.max(0, this.timings.halfLength - Math.max(0.1, secondsLeft));
    if (tieScore) {
      while (this.score.home < this.score.away) {
        this.score.addGoal(Team.Home);
      }
      while (this.score.away < this.score.home) {
        this.score.addGoal(Team.Away);
      }
      if (this.score.home === 0) {
        this.score.addGoal(Team.Home);
        this.score.addGoal(Team.Away);
      }
    }
    this.currentPhase = MatchPhase.Playing;
  }

  /** Ends the match immediately with the full-time whistle (for testing the stats summary). */
  triggerFullTime(): void {
    if (this.currentPhase === MatchPhase.Waiting) {
      this.score.reset();
    }
    this.replayPending = false;
    this.countdownBeatsLeft = 0;
    this.finishMatch();
  }

  /** Call when the replay of a goal is over. Continues with a kickoff, or ends the match on a Golden Goal. */
  endReplay(): void {
    if (this.currentPhase === MatchPhase.Replay) {
      if (this.goldenGoalDecided) {
        this.finishMatch();
      } else {
        this.play();
      }
    }
  }

  /**
   * Calls for a kickoff right away, without touching the score or the clock. It also skips
   * the replay of a goal. During half time it starts the second half. Does nothing when no
   * match is going on.
   */
  startKickoff(): void {
    if (this.currentPhase === MatchPhase.HalfTime) {
      this.startSecondHalf();
    } else if (
      this.currentPhase === MatchPhase.OvertimePause ||
      this.currentPhase === MatchPhase.Countdown
    ) {
      this.play();
    } else if (
      this.goldenGoalDecided &&
      (this.currentPhase === MatchPhase.Celebrating || this.currentPhase === MatchPhase.Replay)
    ) {
      this.finishMatch();
    } else if (this.isRunning || this.currentPhase === MatchPhase.Replay) {
      this.play();
    }
  }

  private finishMatch(): void {
    this.replayPending = false;
    this.countdownBeatsLeft = 0;
    this.currentPhase = MatchPhase.Finished;
    this.fullTime.emit(this.leader);
  }

  private startSecondHalf(): void {
    this.currentHalf = 2;
    this.playedInHalf = 0;
    this.beginPlay();
  }

  /** Starts a 3-2-1 countdown when configured, otherwise kicks off immediately. */
  private beginPlay(): void {
    const step = this.countdownDuration();
    if (step <= 0) {
      this.play();
      return;
    }
    this.replayPending = false;
    this.currentPhase = MatchPhase.Countdown;
    this.countdownBeatsLeft = 3;
    this.countdownTimer = step;
    this.lineupRequested.emit();
    this.countdownTick.emit(3);
  }

  private countdownDuration(): number {
    return Math.max(0, this.timings.countdownStep ?? 0);
  }

  private play(): void {
    this.replayPending = false;
    this.countdownBeatsLeft = 0;
    this.countdownTimer = 0;
    this.currentPhase = MatchPhase.Playing;
    this.kickoff.emit();
  }
}
