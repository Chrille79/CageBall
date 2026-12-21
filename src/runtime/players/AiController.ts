import { aiSettings } from '../../content/settings/match';
import { keeperSettings, playerSettings } from '../../content/settings/player';
import {
  AiAction,
  PlayerRole,
  type AiDecision,
  type AiPlayerInfo,
  type AiSnapshot,
} from '../../core/ai/AiTypes';
import { PlayerBrain } from '../../core/ai/PlayerBrain';
import { attackDirectionOf } from '../../core/match/MatchFlow';
import { ZERO, type Vec3 } from '../../core/math/Vec3';
import { ShotCharge } from '../../core/players/ShotCharge';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Ball } from '../ball/Ball';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { bodySized } from './bodySize';
import type { Player } from './Player';

/** What the computer needs to know about the match to steer a player. */
export interface AiMatchView {
  readonly ball: Ball;
  /** False while the match stands still. */
  readonly inPlay: boolean;
  /** True while players are celebrating a goal instead of chasing the ball. */
  readonly isCelebrating?: boolean;
  readonly pitchLength: number;
  readonly pitchWidth: number;
  readonly goalWidth: number;
  playersOf(team: Player['team']): readonly Player[];
  opponentsOf(team: Player['team']): readonly Player[];
}

/**
 * Steers one player with the computer brain from Core.
 * It rests while a person is steering the player.
 */
export class AiController {
  private readonly tuning;
  private readonly keeping;
  private readonly feel;
  private readonly match: AiMatchView;
  private readonly player: Player;
  private readonly brain: PlayerBrain;
  private timeToNextDecision = 0;
  private isPaused = false;

  /** A shot the computer is charging, by the same rules as a person holding the button. */
  private readonly charge: ShotCharge;
  private chargeStarts = false;
  private chargeTarget = 0;
  private chargeAim: Vec3 = ZERO;

  /** What the computer has chosen to do with the high ball that is near it right now. */
  private highBallPlan: AiDecision | undefined;
  private highBallDistance = Infinity;

  constructor(
    settings: SettingsStore,
    physics: PhysicsWorld,
    match: AiMatchView,
    player: Player,
    seed: number,
  ) {
    this.tuning = bodySized(settings, aiSettings);
    this.keeping = bodySized(settings, keeperSettings);
    this.feel = bodySized(settings, playerSettings);
    this.match = match;
    this.player = player;
    this.brain = new PlayerBrain(seed);
    this.charge = new ShotCharge(this.feel.shotChargeTime);
    physics.beforeStep.subscribe((deltaTime) => this.step(deltaTime));
  }

  /** True while a person steers this player. The computer then keeps its hands off. */
  get paused(): boolean {
    return this.isPaused;
  }

  set paused(value: boolean) {
    this.isPaused = value;
    this.timeToNextDecision = 0;
    this.cancelCharge();
  }

  private step(deltaTime: number): void {
    if (this.isPaused) {
      return;
    }

    if (!this.match.inPlay || this.match.isCelebrating) {
      this.player.setMove({ x: 0, y: 0, z: 0 });
      this.player.setSprint(false);
      this.timeToNextDecision = 0;
      this.cancelCharge();
      return;
    }

    this.updateCharge(deltaTime);
    if (this.playHighBall()) {
      return;
    }

    this.timeToNextDecision -= deltaTime;
    if (this.timeToNextDecision > 0) {
      return;
    }

    this.timeToNextDecision = this.tuning.reactionTime;
    this.apply(this.brain.decide(this.snapshot(), this.fullTuning()));
  }

  /**
   * Heads or bicycle kicks a high ball that comes within reach. It is a reflex, so it does
   * not wait for the next decision. The choice is made once per ball. A bicycle kick waits
   * for the ball to be in the right place, and becomes a header if the ball starts to get
   * away. Goalkeepers leave high balls to their hands. Returns true when the ball was played.
   */
  private playHighBall(): boolean {
    const player = this.player;
    const canHead = player.canHeadBall;
    const canKick = player.canBicycleKick;
    if (player.role === PlayerRole.Goalkeeper || (!canHead && !canKick)) {
      this.highBallPlan = undefined;
      this.highBallDistance = Infinity;
      return false;
    }

    this.highBallPlan ??= this.brain.decideHighBall(this.snapshot(), this.fullTuning(), true);
    const plan = this.highBallPlan;
    const ball = this.match.ball.position;
    const own = player.position;
    const distance = Math.hypot(ball.x - own.x, ball.z - own.z);
    const getsAway = distance > this.highBallDistance;
    this.highBallDistance = distance;

    let played = false;
    if (plan.action === AiAction.BicycleKick) {
      played = canKick
        ? player.bicycleKick(plan.aim)
        : getsAway && player.header(plan.aim, false);
    } else {
      played = player.header(plan.aim, plan.action === AiAction.HeadPass);
    }

    if (played) {
      this.highBallPlan = undefined;
      this.highBallDistance = Infinity;
    }
    return played;
  }

  /** Holds the shot button until the charge has reached what the brain asked for, then lets go. */
  private updateCharge(deltaTime: number): void {
    if (!this.chargeStarts && !this.charge.charging) {
      return;
    }

    this.charge.chargeTime = this.feel.shotChargeTime;
    const power = this.charge.update(
      deltaTime,
      this.chargeStarts,
      this.charge.level < this.chargeTarget,
      this.player.hasBall && this.player.canAct,
    );
    this.chargeStarts = false;
    if (power !== undefined) {
      this.player.shoot(this.chargeAim, power);
    }
  }

  private cancelCharge(): void {
    this.charge.cancel();
    this.chargeStarts = false;
  }

  /** The AI settings, plus the reach that follows from how the dive itself is set up. */
  private fullTuning() {
    return {
      ...this.tuning,
      keeperDiveReach: this.keeping.diveDistance + this.keeping.saveReach,
      keeperStandReach: this.feel.controlRadius * 0.8,
    };
  }

  private snapshot(): AiSnapshot {
    const match = this.match;
    const team = match.playersOf(this.player.team);
    return {
      ballPosition: match.ball.position,
      ballVelocity: match.ball.velocity,
      pitchLength: match.pitchLength,
      pitchWidth: match.pitchWidth,
      goalWidth: match.goalWidth,
      attackDirection: attackDirectionOf(this.player.team),
      teammates: team.map(describe),
      selfIndex: Math.max(0, team.indexOf(this.player)),
      opponents: match.opponentsOf(this.player.team).map(describe),
    };
  }

  private apply(decision: AiDecision): void {
    this.player.setMove(decision.move);
    this.player.setSprint(decision.sprint);

    switch (decision.action) {
      case AiAction.Pass:
        this.cancelCharge();
        if (decision.loftTo) {
          this.player.loftedPass(decision.loftTo);
        } else {
          this.player.pass(decision.aim);
        }
        break;
      case AiAction.Shoot: {
        const power = decision.power ?? 0;
        if (this.charge.charging || this.chargeStarts) {
          // Already charging: keep going, but aim where the brain wants now.
          this.chargeAim = decision.aim;
        } else if (power > 0) {
          this.chargeStarts = true;
          this.chargeTarget = power;
          this.chargeAim = decision.aim;
        } else {
          this.player.shoot(decision.aim);
        }
        break;
      }
      case AiAction.Tackle:
        this.player.setMove(decision.aim);
        this.player.tackle();
        break;
      case AiAction.Dive:
        this.player.setMove(decision.aim);
        this.player.dive();
        break;
    }

    // A charging player plants their feet, so the shot goes off from where the brain chose it.
    if (this.chargeStarts || this.charge.charging) {
      this.player.setMove(ZERO);
      this.player.setSprint(false);
    }
  }
}

function describe(player: Player): AiPlayerInfo {
  return {
    position: player.position,
    homePosition: player.homePosition,
    role: player.role,
    hasBall: player.hasBall,
    canAct: player.canAct,
  };
}
