import { Team } from '../Team';

/** Aggregated counters for one team during a match. */
export interface TeamStats {
  readonly goals: number;
  readonly shots: number;
  readonly saves: number;
  readonly tackles: number;
  readonly passes: number;
  readonly wallBounces: number;
}

/** Individual counters for one player so we can name the match MVP. */
export interface PlayerStats {
  readonly id: string;
  readonly name: string;
  readonly team: Team;
  readonly goals: number;
  readonly shots: number;
  readonly saves: number;
  readonly tackles: number;
  readonly passes: number;
}

interface MutableTeamStats {
  goals: number;
  shots: number;
  saves: number;
  tackles: number;
  passes: number;
  wallBounces: number;
}

interface MutablePlayerStats {
  readonly id: string;
  readonly name: string;
  readonly team: Team;
  goals: number;
  shots: number;
  saves: number;
  tackles: number;
  passes: number;
}

function emptyTeamStats(): MutableTeamStats {
  return { goals: 0, shots: 0, saves: 0, tackles: 0, passes: 0, wallBounces: 0 };
}

/**
 * Pure Core match statistics tracker. Listens to match events recorded by Runtime and
 * summarizes team totals plus the Player of the Match (MVP) at the final whistle.
 */
export class MatchStats {
  private readonly teamStats: Record<Team, MutableTeamStats> = {
    [Team.Home]: emptyTeamStats(),
    [Team.Away]: emptyTeamStats(),
  };
  private readonly players = new Map<string, MutablePlayerStats>();
  private lastTouchByTeam: Partial<Record<Team, string>> = {};
  private lastTouchTeam: Team | undefined;
  private lastScorerPlayerId: string | undefined;

  /** Registers a player participating in the match so their individual stats can be tracked. */
  registerPlayer(id: string, name: string, team: Team): void {
    this.players.set(id, { id, name, team, goals: 0, shots: 0, saves: 0, tackles: 0, passes: 0 });
  }

  /** Clears every counter for a new match while keeping registered players. */
  reset(): void {
    this.teamStats[Team.Home] = emptyTeamStats();
    this.teamStats[Team.Away] = emptyTeamStats();
    for (const player of this.players.values()) {
      player.goals = 0;
      player.shots = 0;
      player.saves = 0;
      player.tackles = 0;
      player.passes = 0;
    }
    this.lastTouchByTeam = {};
    this.lastTouchTeam = undefined;
    this.lastScorerPlayerId = undefined;
  }

  recordTouch(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) {
      return;
    }
    this.lastTouchByTeam[player.team] = player.id;
    this.lastTouchTeam = player.team;
  }

  recordShot(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) {
      return;
    }
    player.shots++;
    this.teamStats[player.team].shots++;
    this.recordTouch(playerId);
  }

  recordPass(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) {
      return;
    }
    player.passes++;
    this.teamStats[player.team].passes++;
    this.recordTouch(playerId);
  }

  recordSave(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) {
      return;
    }
    player.saves++;
    this.teamStats[player.team].saves++;
    this.recordTouch(playerId);
  }

  /** Records a successful tackle by `tacklerTeam`, optionally crediting a specific player. */
  recordTackle(tacklerTeam: Team, tacklerId?: string): void {
    this.teamStats[tacklerTeam].tackles++;
    if (tacklerId) {
      const player = this.players.get(tacklerId);
      if (player) {
        player.tackles++;
      }
    }
  }

  recordWallBounce(): void {
    if (this.lastTouchTeam !== undefined) {
      this.teamStats[this.lastTouchTeam].wallBounces++;
    }
  }

  /** Player ID credited with the latest goal, if known. */
  get lastGoalScorerId(): string | undefined {
    return this.lastScorerPlayerId;
  }

  /**
   * Records a goal for `team` and credits the last player on that team who touched the ball,
   * returning that player's name if known.
   */
  recordGoal(team: Team): string | undefined {
    this.teamStats[team].goals++;
    const scorerId = this.lastTouchByTeam[team];
    const scorer = scorerId ? this.players.get(scorerId) : undefined;
    if (scorer) {
      scorer.goals++;
    }
    this.lastScorerPlayerId = scorer?.id;
    this.lastTouchByTeam = {};
    this.lastTouchTeam = undefined;
    return scorer?.name;
  }

  of(team: Team): TeamStats {
    return { ...this.teamStats[team] };
  }

  /**
   * Picks the standout player of the match. Gives a slight edge to the winning team when
   * tied, and returns undefined if nobody recorded any stats at all.
   */
  mvp(winner?: Team): PlayerStats | undefined {
    let best: MutablePlayerStats | undefined;
    let bestScore = 0;

    for (const player of this.players.values()) {
      const raw =
        player.goals * 4 +
        player.saves * 2.5 +
        player.tackles * 1.2 +
        player.shots * 0.6 +
        player.passes * 0.35;
      if (raw <= 0) {
        continue;
      }
      const score = raw + (winner !== undefined && player.team === winner ? 0.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = player;
      }
    }

    return best ? { ...best } : undefined;
  }
}
