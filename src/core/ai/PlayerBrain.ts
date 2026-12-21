import { SeededRandom } from '../math/SeededRandom';
import {
  ZERO,
  add,
  clamp,
  dot,
  flat,
  flatDirection,
  length,
  scale,
  sub,
  vec3,
  type Vec3,
} from '../math/Vec3';
import {
  AiAction,
  NO_DECISION,
  PlayerRole,
  type AiDecision,
  type AiPlayerInfo,
  type AiSnapshot,
  type AiTuning,
} from './AiTypes';
import { predictCrossing } from './ShotPrediction';

const ARRIVE_DISTANCE = 0.6;
const SLOW_DOWN_DISTANCE = 2;
const PASS_LANE_WIDTH = 1.4;
const EDGE_MARGIN = 1.5;
/** Off-ball players sprint to catch up when farther than this from their target spot, in meters. */
const OFF_BALL_SPRINT_DISTANCE = 9;
/** A shot that would pass this far outside a post still makes the goalkeeper react, in meters. */
const POST_MARGIN = 0.5;

/**
 * Balanced 3v3 football brain for one player nobody is steering. With the ball: shoot when close,
 * cross or pass when open/pressed, otherwise drive at the goal. Without it: in attack, teammates
 * spread into a wide passing triangle (far-post striker + deep balance support); in defense, only
 * one player presses the ball while the deepest guards goal-side well behind the play and the third
 * covers the opposite flank or marks a free opponent away from the ball. Roles bend when a player
 * breaks far out of position, controlled by `roleDiscipline` and `teammateSpacing`.
 * The same seed and the same snapshots always give the same decisions.
 */
export class PlayerBrain {
  private readonly random: SeededRandom;
  /** Whether the goalkeeper fails to react to the shot that is on its way. Decided once per shot. */
  private missesShot: boolean | undefined;
  /** Whether the player looks for a lofted pass this time they have the ball. */
  private loftsThisTime: boolean | undefined;

  constructor(seed: number) {
    this.random = new SeededRandom(seed);
  }

  decide(snapshot: AiSnapshot, tuning: AiTuning): AiDecision {
    const self = selfOf(snapshot);
    if (!self.canAct) {
      return NO_DECISION;
    }

    if (!self.hasBall) {
      this.loftsThisTime = undefined;
    }

    if (self.hasBall) {
      return self.role === PlayerRole.Goalkeeper
        ? this.decideKeeperWithBall(snapshot, tuning, self)
        : this.decideWithBall(snapshot, tuning, self);
    }

    const teamHasBall = snapshot.teammates.some((player) => player.hasBall);
    const opponentHolder = snapshot.opponents.find((player) => player.hasBall);
    const chaseTarget = opponentHolder
      ? opponentHolder.position
      : flat(add(snapshot.ballPosition, scale(snapshot.ballVelocity, tuning.ballLeadTime)));

    if (self.role === PlayerRole.Goalkeeper) {
      const ballIsLoose = !teamHasBall && !opponentHolder;
      const save = ballIsLoose ? this.decideSave(snapshot, tuning, self) : undefined;
      if (!ballIsLoose) {
        this.missesShot = undefined;
      }
      return save ?? decideKeeper(snapshot, tuning, self, ballIsLoose, chaseTarget);
    }

    const chaserIndex = teamHasBall ? -1 : indexOfChaser(snapshot, chaseTarget, tuning);
    if (!teamHasBall && chaserIndex === snapshot.selfIndex) {
      const toTarget = flat(sub(chaseTarget, self.position));
      const inReach = opponentHolder !== undefined && length(toTarget) <= tuning.tackleRange;
      const direction = flatDirection(toTarget);
      return {
        move: direction,
        sprint: true,
        action: inReach ? AiAction.Tackle : AiAction.None,
        aim: direction,
      };
    }

    const spot = teamHasBall
      ? attackSpot(snapshot, tuning, self)
      : defendSpot(snapshot, tuning, self, chaserIndex);
    const distance = length(flat(sub(spot, self.position)));
    return {
      move: moveTo(self.position, spot),
      sprint: distance > OFF_BALL_SPRINT_DISTANCE,
      action: AiAction.None,
      aim: ZERO,
    };
  }

  private decideWithBall(snapshot: AiSnapshot, tuning: AiTuning, self: AiPlayerInfo): AiDecision {
    const goal = goalCenter(snapshot, snapshot.attackDirection);
    const toGoal = flat(sub(goal, self.position));

    if (length(toGoal) <= tuning.shootDistance) {
      const offset = (this.random.next() * 2 - 1) * snapshot.goalWidth * 0.5 * tuning.shotSpread;
      const aim = flatDirection(sub(add(goal, vec3(0, 0, offset)), self.position));
      // Close in, a quick shot is enough. From farther out a charged one has a better chance.
      const charged =
        tuning.shotChargeChance > 0 && this.random.next() < tuning.shotChargeChance;
      const power = charged
        ? Math.min(1, length(toGoal) / Math.max(tuning.shootDistance, 0.001))
        : 0;
      return { move: flatDirection(toGoal), sprint: true, action: AiAction.Shoot, aim, power };
    }

    this.loftsThisTime ??=
      tuning.crossChance > 0 && this.random.next() < tuning.crossChance;
    if (this.loftsThisTime) {
      const cross = bestCrossTarget(snapshot, tuning, self);
      if (cross) {
        return loftedPass(self, cross, toGoal);
      }
    }

    const nearest = nearestOf(snapshot.opponents, self.position);
    if (nearest.player && nearest.distance < tuning.pressureDistance) {
      const target = bestPassTarget(snapshot, tuning, self, -3);
      if (target) {
        const aim = flatDirection(sub(target.position, self.position));
        return { move: flatDirection(toGoal), sprint: true, action: AiAction.Pass, aim };
      }

      // Every lane along the ground is blocked: lift it over them.
      const over = this.loftsThisTime ? bestPassTarget(snapshot, tuning, self, -3, true) : undefined;
      if (over) {
        return loftedPass(self, over, toGoal);
      }
    }

    // Run at the goal, and bend away from an opponent that is in the way.
    let run = flatDirection(toGoal);
    if (nearest.player && nearest.distance < tuning.pressureDistance * 1.5) {
      const toOpponent = flat(sub(nearest.player.position, self.position));
      if (dot(toOpponent, run) > 0) {
        const side = vec3(-run.z, 0, run.x);
        const away = dot(toOpponent, side) > 0 ? -1 : 1;
        run = flatDirection(add(run, scale(side, away * 0.8)));
      }
    }

    return {
      move: keepInside(snapshot, self.position, run),
      sprint: true,
      action: AiAction.None,
      aim: ZERO,
    };
  }

  /**
   * Stops a shot: steps into its path when that is enough, and dives when it is not.
   * Gives nothing when no shot is on its way, or when this is one the goalkeeper misses.
   */
  private decideSave(
    snapshot: AiSnapshot,
    tuning: AiTuning,
    self: AiPlayerInfo,
  ): AiDecision | undefined {
    const side = -snapshot.attackDirection;
    const goalLine = side * snapshot.pitchLength * 0.5;
    const atGoal = predictCrossing(snapshot.ballPosition, snapshot.ballVelocity, goalLine);
    const isShot =
      atGoal !== undefined &&
      snapshot.ballVelocity.x * side >= tuning.keeperShotSpeed &&
      Math.abs(atGoal.z) <= snapshot.goalWidth * 0.5 + POST_MARGIN;
    if (!isShot) {
      this.missesShot = undefined;
      return undefined;
    }

    this.missesShot ??= this.random.next() < tuning.keeperMissChance;
    if (this.missesShot) {
      return undefined;
    }

    // Meet the ball where it passes the goalkeeper, or on the goal line if it is already past.
    const crossing =
      predictCrossing(snapshot.ballPosition, snapshot.ballVelocity, self.position.x) ?? atGoal;
    const sideways = crossing.z - self.position.z;
    const direction = vec3(0, 0, Math.sign(sideways));
    if (Math.abs(sideways) <= tuning.keeperStandReach) {
      return { move: ZERO, sprint: false, action: AiAction.None, aim: ZERO };
    }

    const dives = crossing.time <= tuning.keeperDiveTime && Math.abs(sideways) <= tuning.keeperDiveReach;
    return {
      move: direction,
      sprint: true,
      action: dives ? AiAction.Dive : AiAction.None,
      aim: direction,
    };
  }

  /**
   * What to do with a high ball that is within reach right now. Close to the goal: a header
   * at it, or now and then a bicycle kick when one can be done. Farther out: a header to the
   * best teammate, or away up the pitch when nobody is free.
   */
  decideHighBall(snapshot: AiSnapshot, tuning: AiTuning, canBicycleKick: boolean): AiDecision {
    const self = selfOf(snapshot);
    const goal = goalCenter(snapshot, snapshot.attackDirection);
    const toGoal = flat(sub(goal, self.position));

    if (length(toGoal) <= tuning.shootDistance) {
      const offset = (this.random.next() * 2 - 1) * snapshot.goalWidth * 0.5 * tuning.shotSpread;
      const aim = flatDirection(sub(add(goal, vec3(0, 0, offset)), self.position));
      const kick =
        canBicycleKick &&
        tuning.bicycleKickChance > 0 &&
        this.random.next() < tuning.bicycleKickChance;
      return {
        move: ZERO,
        sprint: false,
        action: kick ? AiAction.BicycleKick : AiAction.HeadShot,
        aim,
      };
    }

    const target = bestPassTarget(snapshot, tuning, self, -3);
    const aim = target
      ? flatDirection(sub(target.position, self.position))
      : vec3(snapshot.attackDirection, 0, 0);
    return { move: ZERO, sprint: false, action: AiAction.HeadPass, aim };
  }

  private decideKeeperWithBall(snapshot: AiSnapshot, tuning: AiTuning, self: AiPlayerInfo): AiDecision {
    const target = bestPassTarget(snapshot, tuning, self, -Infinity);
    if (target) {
      const aim = flatDirection(sub(target.position, self.position));
      return { move: ZERO, sprint: false, action: AiAction.Pass, aim };
    }

    // Nobody to pass to: kick it up the pitch.
    const side = this.random.next() - 0.5;
    return {
      move: ZERO,
      sprint: false,
      action: AiAction.Shoot,
      aim: flatDirection(vec3(snapshot.attackDirection, 0, side)),
    };
  }
}

function selfOf(snapshot: AiSnapshot): AiPlayerInfo {
  const self = snapshot.teammates[snapshot.selfIndex];
  if (!self) {
    throw new Error(`AiSnapshot.selfIndex ${snapshot.selfIndex} is not a teammate.`);
  }
  return self;
}

function decideKeeper(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  self: AiPlayerInfo,
  ballIsLoose: boolean,
  chaseTarget: Vec3,
): AiDecision {
  const ownGoal = goalCenter(snapshot, -snapshot.attackDirection);
  const ball = flat(snapshot.ballPosition);

  if (ballIsLoose && length(flat(sub(chaseTarget, ownGoal))) <= tuning.keeperRushDistance) {
    return {
      move: flatDirection(sub(chaseTarget, self.position)),
      sprint: true,
      action: AiAction.None,
      aim: ZERO,
    };
  }

  // Stand between the ball and the middle of the goal, a bit out from the line.
  const between = add(ownGoal, scale(flatDirection(sub(ball, ownGoal)), tuning.keeperDistance));
  const halfGoal = snapshot.goalWidth * 0.5;
  const minOut = Math.min(0.8, tuning.keeperDistance);
  const outFromLine = Math.max(minOut, (between.x - ownGoal.x) * snapshot.attackDirection);
  const spot = vec3(
    ownGoal.x + outFromLine * snapshot.attackDirection,
    0,
    clamp(between.z, -halfGoal, halfGoal),
  );
  return { move: moveTo(self.position, spot), sprint: false, action: AiAction.None, aim: ZERO };
}

/** Natural order along the attack axis: forwards prefer the spearhead, defenders the anchor. */
function roleForwardBias(role: PlayerRole): number {
  switch (role) {
    case PlayerRole.Forward:
      return 1;
    case PlayerRole.Midfielder:
      return 0;
    case PlayerRole.Defender:
      return -1;
    default:
      return -2;
  }
}

/**
 * Ranks a teammate along the attack axis, blending live position with home zone and role
 * according to `roleDiscipline`. Allows smooth rotations when a player breaks far out of
 * position, while keeping natural roles intact during normal play.
 */
function roleAnchorScore(
  player: AiPlayerInfo,
  dir: 1 | -1,
  halfLength: number,
  discipline: number,
): number {
  const posProgress = player.position.x * dir;
  const homeProgress = player.homePosition.x * dir;
  const roleShift = roleForwardBias(player.role) * halfLength * 0.16 * discipline;
  return posProgress + (homeProgress - posProgress) * (discipline * 0.25) + roleShift;
}

/**
 * Balanced attacking position when our team has the ball. Off-ball teammates form a wide
 * passing triangle: the highest-ranked runner attacks the far post/flank ahead of the ball,
 * while the balance player holds depth behind the ball to recycle play and guard against counters.
 */
function attackSpot(snapshot: AiSnapshot, tuning: AiTuning, self: AiPlayerInfo): Vec3 {
  const dir = snapshot.attackDirection;
  const halfLength = Math.max(0, snapshot.pitchLength * 0.5 - EDGE_MARGIN);
  const halfWidth = Math.max(0, snapshot.pitchWidth * 0.5 - EDGE_MARGIN);
  const discipline = clamp(tuning.roleDiscipline, 0, 1);
  const holder = snapshot.teammates.find((mate) => mate.hasBall);
  const ballPos = holder ? holder.position : snapshot.ballPosition;
  const holderProgress = ballPos.x * dir;

  const runners = snapshot.teammates
    .map((player, index) => ({
      player,
      index,
      score: roleAnchorScore(player, dir, halfLength, discipline),
    }))
    .filter(({ player }) => player.role !== PlayerRole.Goalkeeper && !player.hasBall)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const rank = runners.findIndex((entry) => entry.index === snapshot.selfIndex);
  const farSide =
    Math.abs(ballPos.z) > 2
      ? -Math.sign(ballPos.z)
      : (runners[0]?.player.homePosition.z ?? self.position.z) >=
          (runners[1]?.player.homePosition.z ?? 0)
        ? 1
        : -1;
  const width = Math.min(halfWidth * 0.82, tuning.attackWidth);
  const maxForward = Math.max(0, halfLength - 2.2);

  let targetProgress: number;
  let targetZ: number;

  if (rank <= 0) {
    // Striker / far-post runner: stretch the pitch ahead of the ball on the far flank.
    targetProgress = clamp(
      Math.max(holderProgress + tuning.attackPush, halfLength * 0.2),
      -halfLength * 0.15,
      maxForward,
    );
    const boxWidth =
      targetProgress > halfLength * 0.65
        ? Math.min(width, snapshot.goalWidth * 0.85 + 1.2)
        : width;
    targetZ = farSide * boxWidth;
  } else if (rank === 1) {
    // Balance / support player: move up with the attack, but hold clear depth behind the ball
    // so the team stays spread in a triangle and keeps cover against turnovers.
    const ballFollow = holderProgress * tuning.formationBallPull;
    const homeAnchor = self.homePosition.x * dir + halfLength * 0.35;
    const blended = ballFollow * (1 - discipline * 0.45) + homeAnchor * (discipline * 0.45);
    const trailGap = Math.max(tuning.teammateSpacing * 0.8, 5);
    const maxBalance = halfLength * (0.48 - discipline * 0.2);
    targetProgress = clamp(
      Math.min(blended, holderProgress - trailGap, maxBalance),
      -halfLength * 0.65,
      maxForward - 5,
    );
    // Stay on the opposite flank when the ball is central, or central-opposite when wide.
    const wideBlend = clamp(Math.abs(ballPos.z) / 5, 0, 1);
    const oppositeWing = -farSide * width * 0.8;
    const centralSupport = farSide * width * 0.28;
    targetZ = oppositeWing * (1 - wideBlend) + centralSupport * wideBlend;
  } else {
    targetProgress = clamp(
      holderProgress * tuning.formationBallPull - Math.max(tuning.teammateSpacing, 6),
      -halfLength * 0.65,
      maxForward - 6,
    );
    targetZ = clamp(self.homePosition.z, -halfWidth, halfWidth);
  }

  const base = vec3(
    clamp(targetProgress * dir, -halfLength, halfLength),
    0,
    clamp(targetZ, -halfWidth, halfWidth),
  );
  const spaced = keepSpacing(snapshot, tuning, base, ballPos, halfLength, halfWidth, true);
  return nudgeIntoOpenSpace(snapshot, tuning, self.position, ballPos, spaced, halfWidth);
}

/**
 * Balanced defensive position when the other team has the ball or it is loose.
 * Only one player chases the ball; the deepest remaining teammate guards goal-side well behind
 * the play, and the third holds opposite-side zone cover or marks a free opponent away from the ball.
 */
function defendSpot(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  self: AiPlayerInfo,
  chaserIndex: number,
): Vec3 {
  const dir = snapshot.attackDirection;
  const halfLength = Math.max(0, snapshot.pitchLength * 0.5 - EDGE_MARGIN);
  const halfWidth = Math.max(0, snapshot.pitchWidth * 0.5 - EDGE_MARGIN);
  const discipline = clamp(tuning.roleDiscipline, 0, 1);
  const ballPos = flat(snapshot.ballPosition);
  const ballProgress = ballPos.x * dir;
  const minDefenseProgress = -halfLength + tuning.keeperDistance + 3.2;

  const defenders = snapshot.teammates
    .map((player, index) => ({
      player,
      index,
      score: roleAnchorScore(player, dir, halfLength, discipline),
    }))
    .filter(({ player, index }) => player.role !== PlayerRole.Goalkeeper && index !== chaserIndex)
    .sort((a, b) => a.score - b.score || a.index - b.index);

  const rank = defenders.findIndex((entry) => entry.index === snapshot.selfIndex);

  let spot: Vec3;
  if (rank <= 0) {
    // Sweeper: stay goal-side well behind the ball, never crowding the chaser.
    const safetyDepth = Math.max(tuning.teammateSpacing, 6.5);
    const ballFollow = ballProgress * tuning.formationBallPull - safetyDepth;
    const homeAnchor = self.homePosition.x * dir;
    const blended = ballFollow * (1 - discipline * 0.3) + homeAnchor * (discipline * 0.3);
    const maxSweeper = Math.min(
      ballProgress - Math.max(5, tuning.teammateSpacing * 0.8),
      halfLength * (0.2 - discipline * 0.15),
    );
    const desired = clamp(blended, minDefenseProgress, Math.max(minDefenseProgress, maxSweeper));
    const z = clamp(ballPos.z * 0.38, -halfWidth * 0.5, halfWidth * 0.5);
    spot = vec3(clamp(desired * dir, -halfLength, halfLength), 0, z);
  } else {
    // Second defender: mark a dangerous free opponent only if they are outside the ball scrum;
    // otherwise hold opposite-flank midfield cover ready for switches or a quick counter.
    const threat = mostDangerousFreeOpponent(
      snapshot,
      dir,
      halfLength * 0.25,
      tuning.teammateSpacing * 0.75,
    );
    if (threat) {
      const markProgress = clamp(
        threat.position.x * dir - 2.2,
        minDefenseProgress,
        halfLength * 0.4,
      );
      const markZ = clamp(threat.position.z * 0.85, -halfWidth, halfWidth);
      spot = vec3(clamp(markProgress * dir, -halfLength, halfLength), 0, markZ);
    } else {
      const ballFollow = ballProgress * tuning.formationBallPull - 1.5;
      const homeAnchor = self.homePosition.x * dir + halfLength * 0.15;
      const blended = ballFollow * (1 - discipline * 0.3) + homeAnchor * (discipline * 0.3);
      const screenProgress = clamp(blended, -halfLength * 0.4, halfLength * 0.35);
      const oppositeSide =
        Math.abs(ballPos.z) > 1.5
          ? -Math.sign(ballPos.z)
          : self.homePosition.z >= 0
            ? 1
            : -1;
      const coverWidth = Math.min(halfWidth * 0.65, Math.max(tuning.attackWidth * 0.7, 5));
      const screenZ = clamp(oppositeSide * coverWidth, -halfWidth, halfWidth);
      spot = vec3(clamp(screenProgress * dir, -halfLength, halfLength), 0, screenZ);
    }
  }

  return keepSpacing(snapshot, tuning, spot, ballPos, halfLength, halfWidth, false);
}

/**
 * Pushes an off-ball target spot away from the ball and other teammates so the team never
 * collapses into a cluster around the ball.
 */
function keepSpacing(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  spot: Vec3,
  ballPos: Vec3,
  halfLength: number,
  halfWidth: number,
  attacking: boolean,
): Vec3 {
  let x = spot.x;
  let z = spot.z;
  const dir = snapshot.attackDirection;

  const minBallGap = tuning.teammateSpacing * 0.8;
  const fromBallX = x - ballPos.x;
  const fromBallZ = z - ballPos.z;
  const ballDist = Math.hypot(fromBallX, fromBallZ);
  if (ballDist < minBallGap) {
    if (ballDist > 0.01) {
      const push = minBallGap / ballDist;
      x = ballPos.x + fromBallX * push;
      z = ballPos.z + fromBallZ * push;
    } else if (attacking) {
      const side = ballPos.z >= 0 ? -1 : 1;
      z = ballPos.z + side * minBallGap;
    } else {
      x = ballPos.x - dir * minBallGap;
    }
  }

  const minMateGap = tuning.teammateSpacing * 0.75;
  snapshot.teammates.forEach((mate, index) => {
    if (index === snapshot.selfIndex || mate.role === PlayerRole.Goalkeeper) {
      return;
    }
    const dx = x - mate.position.x;
    const dz = z - mate.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < minMateGap) {
      if (dist > 0.01) {
        const push = (minMateGap - dist) / dist;
        x += dx * push;
        z += dz * push;
      } else {
        const side = z >= 0 ? -1 : 1;
        z += side * minMateGap;
      }
    }
  });

  return vec3(clamp(x, -halfLength, halfLength), 0, clamp(z, -halfWidth, halfWidth));
}

/** Shifts an attacking spot sideways if an opponent blocks the pass lane or crowds it. */
function nudgeIntoOpenSpace(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  selfPos: Vec3,
  ballPos: Vec3,
  spot: Vec3,
  halfWidth: number,
): Vec3 {
  const crowded = nearestOf(snapshot.opponents, spot).distance < 2.6;
  const blocked = laneIsBlocked(snapshot, ballPos, spot);
  if (!crowded && !blocked) {
    return spot;
  }

  const otherMates = snapshot.teammates.filter(
    (mate, index) => index !== snapshot.selfIndex && mate.role !== PlayerRole.Goalkeeper,
  );
  const candidates = [
    spot,
    vec3(spot.x, 0, clamp(spot.z + 2.8, -halfWidth, halfWidth)),
    vec3(spot.x, 0, clamp(spot.z - 2.8, -halfWidth, halfWidth)),
  ];
  let best = spot;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const space = Math.min(nearestOf(snapshot.opponents, candidate).distance, 6);
    const mateSpace = Math.min(nearestOf(otherMates, candidate).distance, tuning.teammateSpacing);
    const clear = laneIsBlocked(snapshot, ballPos, candidate) ? 0 : 4;
    // Slight preference for the closer lateral side to avoid flip-flopping between +Z and -Z.
    const closeness = -Math.abs(candidate.z - selfPos.z) * 0.08;
    const score = space + mateSpace * 0.5 + clear + closeness;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/**
 * The opponent without the ball closest to our own goal, up to `maxProgress` along our attack axis,
 * ignoring opponents already bunched right next to the ball.
 */
function mostDangerousFreeOpponent(
  snapshot: AiSnapshot,
  dir: 1 | -1,
  maxProgress: number,
  minDistanceFromBall: number,
): AiPlayerInfo | undefined {
  let best: AiPlayerInfo | undefined;
  let lowestProgress = maxProgress;
  for (const opponent of snapshot.opponents) {
    if (opponent.hasBall || opponent.role === PlayerRole.Goalkeeper) {
      continue;
    }
    if (length(flat(sub(opponent.position, snapshot.ballPosition))) < minDistanceFromBall) {
      continue;
    }
    const progress = opponent.position.x * dir;
    if (progress < lowestProgress) {
      lowestProgress = progress;
      best = opponent;
    }
  }
  return best;
}

/**
 * The outfield teammate that should hunt the ball: generally the closest one on their feet,
 * with a gentle preference against pulling a disciplined Defender far upfield when another
 * teammate is nearly as close.
 */
function indexOfChaser(snapshot: AiSnapshot, target: Vec3, tuning: AiTuning): number {
  const dir = snapshot.attackDirection;
  const halfLength = Math.max(1, snapshot.pitchLength * 0.5 - EDGE_MARGIN);
  const discipline = clamp(tuning.roleDiscipline, 0, 1);
  let best = -1;
  let bestCost = Infinity;
  snapshot.teammates.forEach((mate, i) => {
    if (mate.role === PlayerRole.Goalkeeper || !mate.canAct) {
      return;
    }

    let cost = length(flat(sub(mate.position, target)));
    if (mate.role === PlayerRole.Defender && discipline > 0) {
      const farUpfield = (target.x - mate.homePosition.x) * dir > halfLength * 0.45;
      if (farUpfield) {
        cost += discipline * 3;
      }
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  });

  return best;
}

/** A lofted pass that comes down where the teammate stands. */
function loftedPass(self: AiPlayerInfo, mate: AiPlayerInfo, toGoal: Vec3): AiDecision {
  return {
    move: flatDirection(toGoal),
    sprint: true,
    action: AiAction.Pass,
    aim: flatDirection(sub(mate.position, self.position)),
    loftTo: flat(mate.position),
  };
}

/**
 * The teammate to cross to: one close enough to the goal to head it in, a good bit away
 * from the player with the ball. The closer to the goal and the more space, the better.
 * Opponents in between do not matter, the ball goes over them.
 */
function bestCrossTarget(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  self: AiPlayerInfo,
): AiPlayerInfo | undefined {
  const goal = goalCenter(snapshot, snapshot.attackDirection);
  let best: AiPlayerInfo | undefined;
  let bestScore = -Infinity;
  snapshot.teammates.forEach((mate, i) => {
    if (i === snapshot.selfIndex || mate.role === PlayerRole.Goalkeeper || !mate.canAct) {
      return;
    }

    const toGoal = length(flat(sub(goal, mate.position)));
    const away = length(flat(sub(mate.position, self.position)));
    if (toGoal > tuning.shootDistance || away < tuning.passMinDistance * 2) {
      return;
    }

    const space = nearestOf(snapshot.opponents, mate.position).distance;
    const score = Math.min(space, 6) - toGoal;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  });

  return best;
}

/**
 * The best teammate to pass to. Along the ground a pass needs a free lane,
 * `overTheTop` is for a lofted pass that goes over anyone in the way.
 */
function bestPassTarget(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  self: AiPlayerInfo,
  minScore: number,
  overTheTop = false,
): AiPlayerInfo | undefined {
  let best: AiPlayerInfo | undefined;
  let bestScore = minScore;
  snapshot.teammates.forEach((mate, i) => {
    if (i === snapshot.selfIndex || mate.role === PlayerRole.Goalkeeper || !mate.canAct) {
      return;
    }

    const toMate = flat(sub(mate.position, self.position));
    if (
      length(toMate) < tuning.passMinDistance ||
      (!overTheTop && laneIsBlocked(snapshot, self.position, mate.position))
    ) {
      return;
    }

    const space = nearestOf(snapshot.opponents, mate.position).distance;
    const forward = toMate.x * snapshot.attackDirection;
    const score = forward + Math.min(space, 6);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  });

  return best;
}

function laneIsBlocked(snapshot: AiSnapshot, from: Vec3, to: Vec3): boolean {
  const lane = flat(sub(to, from));
  const laneLength = length(lane);
  if (laneLength < 0.001) {
    return false;
  }

  const direction = scale(lane, 1 / laneLength);
  return snapshot.opponents.some((opponent) => {
    const toOpponent = flat(sub(opponent.position, from));
    const along = dot(toOpponent, direction);
    if (along <= 0.5 || along >= laneLength) {
      return false;
    }

    return length(sub(toOpponent, scale(direction, along))) < PASS_LANE_WIDTH;
  });
}

/** Stops a dribbling player from running straight into the boards. */
function keepInside(snapshot: AiSnapshot, position: Vec3, run: Vec3): Vec3 {
  const halfWidth = snapshot.pitchWidth * 0.5 - EDGE_MARGIN;
  if ((position.z > halfWidth && run.z > 0) || (position.z < -halfWidth && run.z < 0)) {
    return flatDirection(vec3(run.x, 0, 0));
  }

  return run;
}

/** The player closest to a point. No player and an endless distance when the list is empty. */
function nearestOf(
  players: readonly AiPlayerInfo[],
  point: Vec3,
): { player: AiPlayerInfo | undefined; distance: number } {
  let nearest: AiPlayerInfo | undefined;
  let distance = Infinity;
  for (const player of players) {
    const d = length(flat(sub(player.position, point)));
    if (d < distance) {
      distance = d;
      nearest = player;
    }
  }

  return { player: nearest, distance };
}

function goalCenter(snapshot: AiSnapshot, side: number): Vec3 {
  return vec3(side * snapshot.pitchLength * 0.5, 0, 0);
}

function moveTo(from: Vec3, to: Vec3): Vec3 {
  const delta = flat(sub(to, from));
  const distance = length(delta);
  if (distance < ARRIVE_DISTANCE) {
    return ZERO;
  }

  return scale(delta, Math.min(1, distance / SLOW_DOWN_DISTANCE) / distance);
}
