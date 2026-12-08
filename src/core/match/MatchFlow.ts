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

/**
 * The flow of a match: notices goals, keeps the score, and after a pause for cheering
 * calls for a new kickoff. Knows nothing about players or physics.
 */
export class MatchFlow {
  /** The goals so far. */
  readonly score = new MatchScore();

  /** Raised when a team scores. The value is the team that scored. */
  readonly goalScored = new Signal<Team>();

  /** Raised when everyone should line up and the ball go to the center spot. */
  readonly kickoff = new Signal<void>();

  /** Seconds from a goal until the next kickoff. Can be changed while the game runs. */
  kickoffDelay: number;

  private timeToKickoff = 0;
  private celebrating = false;

  constructor(kickoffDelay: number) {
    this.kickoffDelay = kickoffDelay;
  }

  /** True from a goal until the next kickoff. */
  get isCelebrating(): boolean {
    return this.celebrating;
  }

  /**
   * Moves the match forward. Call once per physics step and tell which goal the ball is in, if any.
   */
  step(deltaTime: number, ballIn: GoalSide): void {
    if (this.celebrating) {
      this.timeToKickoff -= deltaTime;
      if (this.timeToKickoff <= 0) {
        this.startKickoff();
      }
      return;
    }

    if (ballIn === GoalSide.None) {
      return;
    }

    // The home team attacks the east goal, so a ball in there is a home goal.
    const scorer = ballIn === GoalSide.East ? Team.Home : Team.Away;
    this.celebrating = true;
    this.timeToKickoff = this.kickoffDelay;
    this.score.addGoal(scorer);
    this.goalScored.emit(scorer);
  }

  /** Calls for a kickoff right away, for example when the match begins. */
  startKickoff(): void {
    this.celebrating = false;
    this.kickoff.emit();
  }
}
