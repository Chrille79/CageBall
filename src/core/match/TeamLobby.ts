import { Signal } from '../Signal';
import { Team } from '../Team';

/** One person in the lobby and the team they have picked, if any. */
export interface LobbySeat {
  /** Which gamepad or keyboard the person holds. Any name works, as long as it is unique. */
  readonly device: string;
  /** Nothing while the person is still in the middle, between the teams. */
  readonly team: Team | undefined;
}

/**
 * Where people pick teams before a match. A person joins with their gamepad or keyboard,
 * starts in the middle and steps left to the home team or right to the away team.
 * Knows nothing about screens or buttons.
 */
export class TeamLobby {
  /** Raised every time somebody joins, leaves or moves. */
  readonly changed = new Signal<void>();

  private readonly maxPeople: number;
  private readonly maxPerTeam: number;
  private people: LobbySeat[] = [];

  constructor(maxPeople: number, maxPerTeam: number) {
    this.maxPeople = maxPeople;
    this.maxPerTeam = maxPerTeam;
  }

  /** Everyone in the lobby, in the order they joined. */
  get seats(): readonly LobbySeat[] {
    return this.people;
  }

  /** True when nobody is left in the middle. With nobody at all, the computer plays both teams. */
  get canStart(): boolean {
    return this.people.every((seat) => seat.team !== undefined);
  }

  /** True when nobody has joined: a match started now is the computer against itself. */
  get computerOnly(): boolean {
    return this.people.length === 0;
  }

  has(device: string): boolean {
    return this.people.some((seat) => seat.device === device);
  }

  countOf(team: Team): number {
    return this.people.filter((seat) => seat.team === team).length;
  }

  /** Puts a new person in the middle. Returns false when the lobby is full or the person is already in. */
  join(device: string): boolean {
    if (this.has(device) || this.people.length >= this.maxPeople) {
      return false;
    }

    this.people = [...this.people, { device, team: undefined }];
    this.changed.emit();
    return true;
  }

  leave(device: string): void {
    if (!this.has(device)) {
      return;
    }

    this.people = this.people.filter((seat) => seat.device !== device);
    this.changed.emit();
  }

  /**
   * Moves a person one step: -1 is left, towards the home team, and 1 is right, towards the
   * away team. From a team the step goes back to the middle. A full team lets nobody in.
   */
  move(device: string, direction: -1 | 1): void {
    const seat = this.people.find((candidate) => candidate.device === device);
    if (!seat) {
      return;
    }

    const towards = direction < 0 ? Team.Home : Team.Away;
    let team: Team | undefined;
    if (seat.team === undefined) {
      if (this.countOf(towards) >= this.maxPerTeam) {
        return;
      }
      team = towards;
    } else if (seat.team === towards) {
      return;
    }

    this.people = this.people.map((candidate) =>
      candidate === seat ? { device, team } : candidate,
    );
    this.changed.emit();
  }
}
