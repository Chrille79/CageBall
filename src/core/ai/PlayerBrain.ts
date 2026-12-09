import { SeededRandom } from '../math/SeededRandom';
import {
  ZERO,
  add,
  clamp,
  dot,
  flat,
  flatDirection,
  length,
  lengthSquared,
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
/** A shot that would pass this far outside a post still makes the goalkeeper react, in meters. */
const POST_MARGIN = 0.5;

/**
 * Simple football brain for one player nobody is steering. With the ball: shoot when close,
 * pass when pressed, otherwise run at the goal. Without it: the closest player hunts the ball
 * and the rest hold the formation. The goalkeeper guards the goal.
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

    if (!teamHasBall && indexOfChaser(snapshot, chaseTarget) === snapshot.selfIndex) {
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

    const spot = formationSpot(snapshot, tuning, self, teamHasBall);
    return { move: moveTo(self.position, spot), sprint: false, action: AiAction.None, aim: ZERO };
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

/** Where a player without a job stands: the formation spot, dragged along with the ball. */
function formationSpot(
  snapshot: AiSnapshot,
  tuning: AiTuning,
  self: AiPlayerInfo,
  teamHasBall: boolean,
): Vec3 {
  let x = self.homePosition.x + snapshot.ballPosition.x * tuning.formationBallPull;
  const z = self.homePosition.z + snapshot.ballPosition.z * tuning.formationBallPull * 0.5;
  if (teamHasBall) {
    x += snapshot.attackDirection * tuning.attackPush;
  }

  const halfLength = Math.max(0, snapshot.pitchLength * 0.5 - EDGE_MARGIN);
  const halfWidth = Math.max(0, snapshot.pitchWidth * 0.5 - EDGE_MARGIN);
  return vec3(clamp(x, -halfLength, halfLength), 0, clamp(z, -halfWidth, halfWidth));
}

/** The outfield teammate that should hunt the ball: the closest one that is on their feet. */
function indexOfChaser(snapshot: AiSnapshot, target: Vec3): number {
  let best = -1;
  let bestDistance = Infinity;
  snapshot.teammates.forEach((mate, i) => {
    if (mate.role === PlayerRole.Goalkeeper || !mate.canAct) {
      return;
    }

    const distance = lengthSquared(flat(sub(mate.position, target)));
    if (distance < bestDistance) {
      bestDistance = distance;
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
