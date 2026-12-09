import { PlayerRole } from '../core/ai/AiTypes';
import type { FormationSlot } from '../core/match/Formation';
import type { CharacterId } from './characters';
import type { Rgb } from './palette';

/** One place in a team's lineup: where on the pitch, and which character plays there. */
export interface LineupSlot extends FormationSlot {
  readonly character: CharacterId;
}

/** A team is only data: add a new one here and it can play. */
export interface TeamDef {
  /** The name shown on the scoreboard. */
  readonly name: string;
  /** The color of the shirts and of the ring around the steered player. */
  readonly color: Rgb;
  /** How the team lines up, and who plays where. */
  readonly formation: readonly LineupSlot[];
}

/**
 * The standard lineup: one row per player. Add or remove rows to play with more or fewer players.
 * Every character keeps its place: Granny is always in goal.
 * The last one in the list is the one a person steers from the start.
 */
const standardFormation: readonly LineupSlot[] = [
  { role: PlayerRole.Goalkeeper, forward: 0.04, side: 0, character: 'granny' },
  { role: PlayerRole.Defender, forward: 0.22, side: 0, character: 'ty' },
  { role: PlayerRole.Midfielder, forward: 0.36, side: -0.5, character: 'michelle' },
  { role: PlayerRole.Forward, forward: 0.42, side: 0.45, character: 'amy' },
];

export const teams = {
  ember: { name: 'GLÖD', color: [1, 0.5, 0.1], formation: standardFormation },
  tide: { name: 'VÅG', color: [0.1, 0.85, 0.8], formation: standardFormation },
} as const satisfies Record<string, TeamDef>;

/** Which teams meet. The home team defends the goal at negative X and attacks towards positive X. */
export const fixture: { readonly home: TeamDef; readonly away: TeamDef } = {
  home: teams.ember,
  away: teams.tide,
};

/** Starting value for the computer's randomness. The same number gives the same choices every time. */
export const aiSeed = 12345;
