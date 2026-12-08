import { Signal } from './Signal';
import { Team } from './Team';

/** Keeps track of the goals for both teams and tells listeners when a goal is scored. */
export class MatchScore {
  private readonly goals: [number, number] = [0, 0];

  /** Raised after a goal has been added. The value is the team that scored. */
  readonly goalScored = new Signal<Team>();

  get home(): number {
    return this.goals[Team.Home];
  }

  get away(): number {
    return this.goals[Team.Away];
  }

  goalsFor(team: Team): number {
    return this.goals[team];
  }

  addGoal(team: Team): void {
    this.goals[team]++;
    this.goalScored.emit(team);
  }

  reset(): void {
    this.goals[Team.Home] = 0;
    this.goals[Team.Away] = 0;
  }
}
