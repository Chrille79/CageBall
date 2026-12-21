import { ZERO, type Vec3 } from '../math/Vec3';

/** What a player is mainly there to do. Decides how the AI positions them. */
export const PlayerRole = {
  Goalkeeper: 'goalkeeper',
  Defender: 'defender',
  Midfielder: 'midfielder',
  Forward: 'forward',
} as const;

export type PlayerRole = (typeof PlayerRole)[keyof typeof PlayerRole];

/** The one thing the AI wants to do with a button this step, if anything. */
export const AiAction = {
  None: 'none',
  Pass: 'pass',
  Shoot: 'shoot',
  Tackle: 'tackle',
  /** A goalkeeper throws themselves sideways. */
  Dive: 'dive',
  /** Heads a high ball at the goal. */
  HeadShot: 'headShot',
  /** Heads a high ball to a teammate, or away up the pitch. */
  HeadPass: 'headPass',
  /** Kicks a high ball over the head at the goal, landing on the ground. */
  BicycleKick: 'bicycleKick',
} as const;

export type AiAction = (typeof AiAction)[keyof typeof AiAction];

/** What the AI needs to know about one player. */
export interface AiPlayerInfo {
  readonly position: Vec3;
  /** Where the player stands in the formation when nothing else is going on. */
  readonly homePosition: Vec3;
  readonly role: PlayerRole;
  readonly hasBall: boolean;
  /** False while tackling or knocked down. */
  readonly canAct: boolean;
}

/**
 * Everything one AI player can see at one moment. The pitch is centered on the origin,
 * X runs goal to goal and Z sideline to sideline, the same as in ArenaLayout.
 */
export interface AiSnapshot {
  readonly ballPosition: Vec3;
  readonly ballVelocity: Vec3;
  readonly pitchLength: number;
  readonly pitchWidth: number;
  readonly goalWidth: number;
  /** +1 when this player's team attacks towards positive X, otherwise -1. */
  readonly attackDirection: 1 | -1;
  /** The whole team, including the player that is deciding. */
  readonly teammates: readonly AiPlayerInfo[];
  /** Which of `teammates` is the player that is deciding. */
  readonly selfIndex: number;
  readonly opponents: readonly AiPlayerInfo[];
}

/** What the AI wants its player to do during the next step. */
export interface AiDecision {
  /** Direction to run along the ground, length 0 to 1. */
  readonly move: Vec3;
  readonly sprint: boolean;
  readonly action: AiAction;
  /** Direction along the ground for a pass, shot, tackle, dive, header or bicycle kick. */
  readonly aim: Vec3;
  /**
   * How hard a shot is, from 0 (a quick tap) to 1 (fully charged). Anything above 0 means the
   * player holds the ball while the shot charges, just like a person holding the button.
   */
  readonly power?: number;
  /**
   * Set for a lofted pass: the point on the pitch where the ball should come down. The ball
   * goes over everyone on the way and arrives at a teammate's head.
   */
  readonly loftTo?: Vec3;
}

/** The decision to stand still and do nothing. */
export const NO_DECISION: AiDecision = Object.freeze({
  move: ZERO,
  sprint: false,
  action: AiAction.None,
  aim: ZERO,
});

/** The numbers that shape how the AI plays. All distances are in meters. */
export interface AiTuning {
  /** Shoots when closer to the goal than this. */
  readonly shootDistance: number;
  /**
   * How often a shot is charged, 0 (never) to 1 (always). A charged shot gets harder
   * the farther from the goal it is taken, up to full power at the shooting distance.
   */
  readonly shotChargeChance: number;
  /**
   * How often a player with the ball looks for a lofted pass, 0 (never) to 1 (always):
   * a cross to a teammate near the goal, or over the opponents when no pass along the
   * ground is free. Decided once each time the player gets the ball.
   */
  readonly crossChance: number;
  /** How often a high ball near the goal is taken with a bicycle kick, 0 (never) to 1 (always). */
  readonly bicycleKickChance: number;
  /** How much of the goal's width shots are spread over, 0 to 1. */
  readonly shotSpread: number;
  /** Looks for a pass when an opponent is closer than this. */
  readonly pressureDistance: number;
  /** Never passes to a teammate closer than this. */
  readonly passMinDistance: number;
  /** Tackles when the opponent with the ball is closer than this. */
  readonly tackleRange: number;
  /** How far ahead in time, in seconds, a chasing player aims in front of a rolling ball. */
  readonly ballLeadTime: number;
  /** How much the team shifts up and down the pitch with the ball, 0 to 1. */
  readonly formationBallPull: number;
  /** How strongly players stick to their natural role and home zone, 0 (free) to 1 (strict). */
  readonly roleDiscipline: number;
  /** Minimum distance off-ball teammates try to keep from the ball and each other, in meters. */
  readonly teammateSpacing: number;
  /** How far ahead of the ball the attacking runner pushes when the team has the ball. */
  readonly attackPush: number;
  /** How wide off-ball teammates spread towards the flanks in attack, in meters. */
  readonly attackWidth: number;
  /** How far in front of the goal line the goalkeeper stands. */
  readonly keeperDistance: number;
  /** The goalkeeper runs out for a loose ball closer to the goal than this. */
  readonly keeperRushDistance: number;
  /** A loose ball that comes at the goal faster than this, in meters per second, is a shot. */
  readonly keeperShotSpeed: number;
  /** The goalkeeper dives when the shot is this many seconds away or closer. */
  readonly keeperDiveTime: number;
  /** How far to the side a dive can stop a ball, in meters. */
  readonly keeperDiveReach: number;
  /** How far to the side the goalkeeper can stop a ball without diving, in meters. */
  readonly keeperStandReach: number;
  /** How often the goalkeeper fails to dive for a shot, 0 (never) to 1 (always). */
  readonly keeperMissChance: number;
}
