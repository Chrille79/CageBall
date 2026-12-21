import RAPIER from '@dimforge/rapier3d-compat';
import { Group } from 'three/webgpu';
import { playerBody } from '../../content/characters';
import { ballSettings } from '../../content/settings/ball';
import { highBallSettings, keeperSettings, playerSettings } from '../../content/settings/player';
import { deltaAngle } from '../../core/camera/CameraFraming';
import { PlayerRole } from '../../core/ai/AiTypes';
import type { Vec3 } from '../../core/math/Vec3';
import { loftedKick } from '../../core/ball/LoftedKick';
import { inHighBallZone } from '../../core/players/HighBall';
import { PlayerLogic } from '../../core/players/PlayerLogic';
import {
  forwardOf,
  kickVelocity,
  moveTowards,
  turnTowards,
  yawOf,
} from '../../core/players/PlayerMotion';
import { PlayerState } from '../../core/players/PlayerState';
import { Stamina, type StaminaTimings } from '../../core/players/Stamina';
import type { PlayerTimings } from '../../core/players/PlayerTimings';
import type { SettingsStore } from '../../core/settings/Settings';
import { bodySized, isPlayerSizeChange, playerSize } from './bodySize';
import { Signal } from '../../core/Signal';
import type { Team } from '../../core/Team';
import type { Ball, BallHolder } from '../ball/Ball';
import {
  PLAYER_COLLISION_GROUPS,
  PLAYER_WITH_BALL_COLLISION_GROUPS,
} from '../physics/collisionGroups';
import { FIXED_TIME_STEP, type PhysicsWorld } from '../physics/PhysicsWorld';

/** The ball can only be taken when it is lower than this above the player's feet, in meters. */
const MAX_PICKUP_HEIGHT = 1.2;

/** The ball never moves faster than this while it follows a player, in meters per second. */
const MAX_CARRY_SPEED = 40;

const DEGREES_TO_RADIANS = Math.PI / 180;

/** A side seen from the player's own body. */
export type DiveSide = 'left' | 'right';

/**
 * One player on the pitch. Moves the body, carries the ball and performs pass, shot and tackle.
 * It does not read input itself: a controller (human or computer) tells it what to do.
 * The player's position is at its feet.
 */
export class Player implements BallHolder {
  /** The player's rules and state. Subscribe to its events for sound and effects. */
  readonly logic: PlayerLogic;

  /** Raised when a shot leaves the foot. The value is how charged it was, from 0 to 1. */
  readonly shotFired = new Signal<number>();

  /** The sprint bar. Sprinting drains it, resting fills it. */
  readonly stamina: Stamina;

  readonly team: Team;

  /** The player's job in the team. Decides where the computer puts the player. */
  readonly role: PlayerRole;

  /** Where the player stands in the formation, measured from the center spot. */
  homePosition: Vec3 = { x: 0, y: 0, z: 0 };

  /** Add this to the scene. The character model goes inside it. */
  readonly root = new Group();

  private readonly feel;
  private readonly keeping;
  private readonly highBall;
  private readonly ballFeel;
  private readonly size: () => number;
  private readonly physics: PhysicsWorld;
  private readonly ball: Ball;
  private readonly everyone: readonly Player[];
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly tackleHits = new Set<Player>();

  private moveInput: Vec3 = { x: 0, y: 0, z: 0 };
  private sprint = false;
  private sprintingNow = false;
  private tackleDirection: Vec3 = { x: 0, y: 0, z: 1 };
  private lastDiveSide: DiveSide = 'left';
  private lastPassLofted = false;
  private currentYaw = 0;
  /** Optional yaw target used while celebrating a goal so the scorer dances toward the camera. */
  private forcedFacingYaw: number | undefined;
  /** The yaw at the last two physics steps. The drawn player turns smoothly between them. */
  private previousYaw = 0;
  private steppedYaw = 0;
  private currentPosition: Vec3 = { x: 0, y: 0, z: 0 };
  private previousPosition: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * `everyone` is the list of all players in the match, this one included.
   * It may grow after the player is created.
   */
  constructor(
    settings: SettingsStore,
    physics: PhysicsWorld,
    ball: Ball,
    team: Team,
    role: PlayerRole,
    everyone: readonly Player[],
  ) {
    // Lengths on the body grow and shrink with the player size.
    this.feel = bodySized(settings, playerSettings);
    this.keeping = bodySized(settings, keeperSettings);
    this.highBall = bodySized(settings, highBallSettings);
    this.size = playerSize(settings);
    this.ballFeel = settings.values(ballSettings);
    this.physics = physics;
    this.ball = ball;
    this.team = team;
    this.role = role;
    this.everyone = everyone;
    this.root.name = 'Player';

    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().lockRotations().setCanSleep(false),
    );
    const size = this.size();
    const halfHeight = (playerBody.height * size) / 2;
    const radius = playerBody.radius * size;
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight - radius, radius)
        .setTranslation(0, halfHeight, 0)
        .setMass(playerBody.mass)
        // No friction, so players slide along walls and each other instead of sticking.
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(PLAYER_COLLISION_GROUPS),
      this.body,
    );

    settings.changed.subscribe((change) => {
      if (isPlayerSizeChange(change)) {
        this.fitBodyToSize();
      }
    });

    this.logic = new PlayerLogic(this.timings());
    this.logic.ballLost.subscribe(() => this.ball.releaseFrom(this));
    this.stamina = new Stamina(this.staminaTimings());

    physics.beforeStep.subscribe((deltaTime) => this.step(deltaTime));
    physics.afterStep.subscribe(() => this.rememberPose());
  }

  /** The position of the player's feet. */
  get position(): Vec3 {
    return this.body.translation();
  }

  get velocity(): Vec3 {
    return this.body.linvel();
  }

  /** Which way the player faces, in degrees. 0 looks along +Z and 90 along +X. */
  get yaw(): number {
    return this.currentYaw;
  }

  /** True when the player keeps facing the ball while sidestepping (goalkeeper without the ball). */
  get facingBall(): boolean {
    return this.watchesBall();
  }

  /** False while tackling or knocked down. */
  get canAct(): boolean {
    return this.logic.state === PlayerState.Ready;
  }

  get hasBall(): boolean {
    return this.logic.hasBall;
  }

  /** True while the player is actively sprinting with stamina left. */
  get isSprinting(): boolean {
    return this.sprintingNow;
  }

  /** Which way, seen from the goalkeeper, the latest dive went. */
  get diveSide(): DiveSide {
    return this.lastDiveSide;
  }

  /** True when the latest pass was a lofted pass rather than along the ground. */
  get wasLoftedPass(): boolean {
    return this.lastPassLofted;
  }

  /** Height of the ball above this player's feet, in meters. */
  get ballHeight(): number {
    return this.ball.position.y - this.body.translation().y;
  }

  /** Horizontal distance from this player to the ball, in meters. */
  get distanceToBall(): number {
    const own = this.body.translation();
    const ball = this.ball.position;
    return Math.hypot(ball.x - own.x, ball.z - own.z);
  }

  /** Sets where the player wants to run, as a direction along the ground. Length 0 to 1. */
  setMove(worldDirection: Vec3): void {
    const size = Math.hypot(worldDirection.x, worldDirection.z);
    const scale = size > 1 ? 1 / size : 1;
    this.moveInput = { x: worldDirection.x * scale, y: 0, z: worldDirection.z * scale };
  }

  setSprint(sprint: boolean): void {
    this.sprint = sprint;
  }

  /**
   * Passes the ball. With a direction the player turns that way at once,
   * without one the pass goes straight ahead. Does nothing without the ball.
   */
  pass(direction?: Vec3): void {
    this.face(direction);
    this.lastPassLofted = false;
    if (this.logic.tryPass()) {
      this.ball.kick(kickVelocity(this.currentYaw, this.feel.passSpeed, this.feel.passLift));
    }
  }

  /**
   * Lifts the ball in an arc that comes down at `target` at the height set for lofted passes,
   * over anyone in the way. With `targetVelocity` it aims where a running teammate will be
   * when the ball arrives. Does nothing without the ball.
   */
  loftedPass(target: Vec3, targetVelocity: Vec3 = { x: 0, y: 0, z: 0 }): void {
    if (!this.logic.canKick) {
      return;
    }

    const flight = {
      gravity: -this.physics.world.gravity.y * this.ballFeel.gravityScale,
      drag: this.ballFeel.airDrag,
      step: FIXED_TIME_STEP,
    };
    const from = this.ball.position;
    const arrival = this.body.translation().y + this.feel.loftedPassArrival;
    const peak = this.feel.loftedPassPeak;
    const at = (time: number): Vec3 => ({
      x: target.x + targetVelocity.x * time,
      y: arrival,
      z: target.z + targetVelocity.z * time,
    });
    // Work out the flight time first, then aim where the teammate will be by then.
    const kick = loftedKick(from, at(loftedKick(from, at(0), peak, flight).time), peak, flight);

    const own = this.body.translation();
    const end = at(kick.time);
    if ((end.x - own.x) ** 2 + (end.z - own.z) ** 2 >= 0.0001) {
      this.currentYaw = yawOf({ x: end.x - own.x, y: 0, z: end.z - own.z });
    }
    this.lastPassLofted = true;
    if (this.logic.tryPass()) {
      this.ball.kick(kick.velocity);
    }
  }

  /**
   * Shoots the ball. With a direction the player turns that way at once,
   * without one the shot goes straight ahead. `power` goes from 0 (a quick tap)
   * to 1 (fully charged). Does nothing without the ball.
   */
  shoot(direction?: Vec3, power = 0): void {
    this.face(direction);
    if (this.logic.tryShoot()) {
      const charged = Math.min(1, Math.max(0, power));
      const speed = this.feel.shotSpeed + (this.feel.fullShotSpeed - this.feel.shotSpeed) * charged;
      this.ball.kick(kickVelocity(this.currentYaw, speed, this.feel.shotLift));
      this.shotFired.emit(charged);
    }
  }

  /** Lunges forward to knock down an opponent. Does nothing while holding the ball. */
  tackle(): void {
    if (!this.logic.tryStartTackle()) {
      return;
    }

    const move = this.moveInput;
    if (move.x * move.x + move.z * move.z > 0.04) {
      const size = Math.hypot(move.x, move.z);
      this.tackleDirection = { x: move.x / size, y: 0, z: move.z / size };
      this.currentYaw = yawOf(this.tackleDirection);
    } else {
      this.tackleDirection = forwardOf(this.currentYaw);
    }
    this.tackleHits.clear();
  }

  /**
   * Throws the player sideways to save a shot, the way the stick points or else straight ahead.
   * The body turns so that the dive always goes out to one side of it, the way a goalkeeper dives.
   * A ball within reach during the dive is caught. Does nothing while holding the ball.
   */
  dive(): void {
    // Decide the side before the dive starts, so that everyone who hears about it knows the side.
    if (!this.logic.canDive) {
      return;
    }

    const move = this.moveInput;
    if (move.x * move.x + move.z * move.z > 0.04) {
      const size = Math.hypot(move.x, move.z);
      this.tackleDirection = { x: move.x / size, y: 0, z: move.z / size };
    } else {
      this.tackleDirection = forwardOf(this.currentYaw);
    }

    // Facing 90 degrees to the right of the dive throws the body to its left, and the other way
    // round. Pick the one that needs the smallest turn from where the player looks now.
    const diveYaw = yawOf(this.tackleDirection);
    const facingForLeft = diveYaw - 90;
    const facingForRight = diveYaw + 90;
    const turnForLeft = Math.abs(deltaAngle(this.currentYaw, facingForLeft));
    const turnForRight = Math.abs(deltaAngle(this.currentYaw, facingForRight));
    this.lastDiveSide = turnForLeft <= turnForRight ? 'left' : 'right';
    this.currentYaw = this.lastDiveSide === 'left' ? facingForLeft : facingForRight;
    this.logic.tryStartDive();
  }

  /** True when a free ball is high and close enough to head right now. */
  get canHeadBall(): boolean {
    const look = this.highBall;
    return (
      !this.ball.holder &&
      this.logic.canPlayHighBall &&
      inHighBallZone(this.body.translation(), this.ball.position, {
        minHeight: look.headerMinHeight,
        maxHeight: look.headerMaxHeight,
        reach: look.headerReach,
      })
    );
  }

  /** True when a free ball is high and close enough for a bicycle kick right now. Never for goalkeepers. */
  get canBicycleKick(): boolean {
    const look = this.highBall;
    return (
      this.role !== PlayerRole.Goalkeeper &&
      !this.ball.holder &&
      this.logic.canPlayHighBall &&
      inHighBallZone(this.body.translation(), this.ball.position, {
        minHeight: look.bicycleMinHeight,
        maxHeight: look.bicycleMaxHeight,
        reach: look.bicycleReach,
      })
    );
  }

  /**
   * Heads a high ball in a direction: softly to a teammate, or hard as a shot.
   * Returns false, and does nothing, when the ball is out of reach.
   */
  header(direction: Vec3, toTeammate: boolean): boolean {
    if (!this.canHeadBall || !this.logic.tryHeader()) {
      return false;
    }

    if (direction.x * direction.x + direction.z * direction.z >= 0.0001) {
      this.currentYaw = yawOf(direction);
    }
    const speed = toTeammate ? this.highBall.headerPassSpeed : this.highBall.headerShotSpeed;
    this.ball.kick(kickVelocity(this.currentYaw, speed, this.highBall.headerLift));
    return true;
  }

  /**
   * Throws the player backwards and kicks a high ball over their head in a direction.
   * The player turns their back that way and lies on the ground for a moment afterwards.
   * Returns false, and does nothing, when the ball is out of reach.
   */
  bicycleKick(direction: Vec3): boolean {
    if (!this.canBicycleKick || !this.logic.tryBicycleKick()) {
      return false;
    }

    const kickYaw =
      direction.x * direction.x + direction.z * direction.z >= 0.0001
        ? yawOf(direction)
        : this.currentYaw + 180;
    this.currentYaw = kickYaw + 180;
    this.ball.kick(kickVelocity(kickYaw, this.highBall.bicycleSpeed, this.highBall.bicycleLift));
    return true;
  }

  /** Called by an opponent's tackle. Knocks this player down and sends the ball flying. */
  receiveTackle(direction: Vec3, knockSpeed: number): void {
    const hadBall = this.logic.hasBall;
    if (!this.logic.receiveTackle()) {
      return;
    }

    if (hadBall) {
      const size = Math.hypot(direction.x, 0.5, direction.z);
      this.ball.kick({
        x: (direction.x / size) * knockSpeed,
        y: (0.5 / size) * knockSpeed,
        z: (direction.z / size) * knockSpeed,
      });
    }
  }

  /** Adds an instant velocity kick to the player (for example from a goal explosion shockwave). */
  push(velocity: Vec3): void {
    const current = this.body.linvel();
    this.body.setLinvel(
      {
        x: current.x + velocity.x,
        y: Math.max(current.y, velocity.y),
        z: current.z + velocity.z,
      },
      true,
    );
  }

  /** Turns the player toward `yaw` (in degrees) while standing still during a goal celebration. */
  setCelebrationFacing(yaw: number | undefined): void {
    this.forcedFacingYaw = yaw;
  }

  /** Moves the player to a new place at once, standing still and without the ball. Used at kickoff. */
  teleport(position: Vec3, yaw: number): void {
    this.logic.dropBall();
    this.moveInput = { x: 0, y: 0, z: 0 };
    this.sprint = false;
    this.forcedFacingYaw = undefined;
    this.stamina.refill();
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setTranslation(position, true);
    this.currentYaw = yaw;
    this.previousYaw = yaw;
    this.steppedYaw = yaw;
    this.currentPosition = { ...position };
    this.previousPosition = { ...position };
    this.root.position.set(position.x, position.y, position.z);
    this.root.rotation.set(0, yaw * DEGREES_TO_RADIANS, 0);
  }

  /** From {@link BallHolder}: the ball passes through the player who has it. */
  setBallCollision(collides: boolean): void {
    this.collider.setCollisionGroups(
      collides ? PLAYER_COLLISION_GROUPS : PLAYER_WITH_BALL_COLLISION_GROUPS,
    );
  }

  /**
   * Moves the drawn player to where the physics body is. `blend` is how far between the
   * last two physics steps the picture is, from 0 to 1, which keeps the motion smooth.
   */
  updateVisual(blend: number): void {
    const from = this.previousPosition;
    const to = this.currentPosition;
    this.root.position.set(
      from.x + (to.x - from.x) * blend,
      from.y + (to.y - from.y) * blend,
      from.z + (to.z - from.z) * blend,
    );
    const yaw = this.previousYaw + deltaAngle(this.previousYaw, this.steppedYaw) * blend;
    // Set all three axes explicitly: goal replays write root.quaternion via slerp, which can
    // leave Euler x/z at ±π and flip the character backwards if only rotation.y is overwritten.
    this.root.rotation.set(0, yaw * DEGREES_TO_RADIANS, 0);
  }

  private timings(): PlayerTimings {
    return {
      tackleDuration: this.feel.tackleDuration,
      tackleCooldown: this.feel.tackleCooldown,
      diveDuration: this.keeping.diveDuration,
      diveCooldown: this.keeping.diveCooldown,
      stunDuration: this.feel.stunDuration,
      bicycleKickDuration: this.highBall.bicycleDuration,
      ballPickupCooldown: this.feel.ballPickupCooldown,
    };
  }

  private staminaTimings(): StaminaTimings {
    return {
      sprintTime: this.feel.sprintTime,
      refillTime: this.feel.sprintRefillTime,
      refillDelay: this.feel.sprintRefillDelay,
      restartLevel: this.feel.sprintRestartLevel,
    };
  }

  private step(deltaTime: number): void {
    const feel = this.feel;
    this.logic.timings = this.timings();
    this.logic.tick(deltaTime);

    // Only running with sprint held uses up the bar: standing still or tackling rests.
    const move = this.moveInput;
    const running = move.x * move.x + move.z * move.z > 0.01;
    this.stamina.timings = this.staminaTimings();
    const sprinting = this.stamina.tick(
      deltaTime,
      this.sprint && running && this.logic.state === PlayerState.Ready,
    );
    this.sprintingNow = sprinting;

    const velocity = this.body.linvel();
    let flat: Vec3 = { x: velocity.x, y: 0, z: velocity.z };

    switch (this.logic.state) {
      case PlayerState.Tackling: {
        const speed = feel.tackleDistance / feel.tackleDuration;
        flat = { x: this.tackleDirection.x * speed, y: 0, z: this.tackleDirection.z * speed };
        this.hitOpponentsInReach();
        break;
      }

      case PlayerState.Diving: {
        const speed = this.keeping.diveDistance / this.keeping.diveDuration;
        flat = { x: this.tackleDirection.x * speed, y: 0, z: this.tackleDirection.z * speed };
        break;
      }

      case PlayerState.Stunned:
      case PlayerState.BicycleKick:
        flat = moveTowards(flat, { x: 0, y: 0, z: 0 }, feel.acceleration * deltaTime);
        break;

      default: {
        let speed = sprinting ? feel.sprintSpeed : feel.walkSpeed;
        if (this.logic.hasBall) {
          speed *= feel.ballCarrySpeedFactor;
        }

        const wanted = { x: this.moveInput.x * speed, y: 0, z: this.moveInput.z * speed };
        flat = moveTowards(flat, wanted, feel.acceleration * deltaTime);
        if (this.forcedFacingYaw !== undefined) {
          this.currentYaw = turnTowards(
            this.currentYaw,
            this.forcedFacingYaw,
            feel.turnSpeed * deltaTime,
          );
        } else if (this.watchesBall()) {
          this.turnTowardsBall(deltaTime);
        } else {
          this.turnTowardsMove(deltaTime, flat);
        }
        break;
      }
    }

    this.body.setLinvel({ x: flat.x, y: velocity.y, z: flat.z }, true);

    this.tryPickUpBall();
    this.carryBall(deltaTime);
  }

  private rememberPose(): void {
    const position = this.body.translation();
    this.previousPosition = this.currentPosition;
    this.currentPosition = { x: position.x, y: position.y, z: position.z };
    this.previousYaw = this.steppedYaw;
    this.steppedYaw = this.currentYaw;
  }

  private face(direction: Vec3 | undefined): void {
    if (!direction || !this.logic.canKick) {
      return;
    }

    if (direction.x * direction.x + direction.z * direction.z >= 0.0001) {
      this.currentYaw = yawOf(direction);
    }
  }

  private turnTowardsMove(deltaTime: number, velocity: Vec3): void {
    const move = this.moveInput;
    const hasMove = move.x * move.x + move.z * move.z >= 0.01;
    const speed = Math.hypot(velocity.x, velocity.z);

    // While braking from a fast run in the opposite direction without the ball, keep facing
    // the actual movement until the body slows down instead of spinning backwards mid-slide.
    if (!this.logic.hasBall && hasMove && speed > 2) {
      const opposing = velocity.x * move.x + velocity.z * move.z < -0.1 * speed;
      if (opposing) {
        this.currentYaw = turnTowards(this.currentYaw, yawOf(velocity), this.feel.turnSpeed * deltaTime);
        return;
      }
    }

    if (!hasMove) {
      return;
    }

    this.currentYaw = turnTowards(this.currentYaw, yawOf(move), this.feel.turnSpeed * deltaTime);
  }

  /** A goalkeeper without the ball keeps their eyes on it and steps sideways instead of turning. */
  private watchesBall(): boolean {
    return (
      this.role === PlayerRole.Goalkeeper && !this.logic.hasBall && this.keeping.faceBall >= 0.5
    );
  }

  private turnTowardsBall(deltaTime: number): void {
    const own = this.body.translation();
    const ball = this.ball.position;
    const toBall = { x: ball.x - own.x, y: 0, z: ball.z - own.z };
    if (toBall.x * toBall.x + toBall.z * toBall.z < 0.01) {
      return;
    }

    this.currentYaw = turnTowards(this.currentYaw, yawOf(toBall), this.feel.turnSpeed * deltaTime);
  }

  /** Gives the invisible body the current player size. The feet stay on the ground. */
  private fitBodyToSize(): void {
    const size = this.size();
    const halfHeight = (playerBody.height * size) / 2;
    const radius = playerBody.radius * size;
    this.collider.setShape(new RAPIER.Capsule(halfHeight - radius, radius));
    this.collider.setTranslationWrtParent({ x: 0, y: halfHeight, z: 0 });
    // The same weight at any size, so a big player is not harder to push around.
    this.collider.setMass(playerBody.mass);
  }

  private tryPickUpBall(): void {
    if (this.ball.holder || !this.logic.canTakeBall) {
      return;
    }

    const own = this.body.translation();
    const ball = this.ball.position;
    const height = ball.y - own.y;
    const diving = this.logic.state === PlayerState.Diving;
    const reach = diving ? this.keeping.saveReach : this.feel.controlRadius;
    const maxHeight = diving ? this.keeping.saveHeight : MAX_PICKUP_HEIGHT * this.size();
    const x = ball.x - own.x;
    const z = ball.z - own.z;
    if (height > maxHeight || x * x + z * z > reach * reach) {
      return;
    }

    // A goalkeeper who stops a ball that comes flying has made a save.
    const speed = Math.hypot(this.ball.velocity.x, this.ball.velocity.y, this.ball.velocity.z);
    const fastBall = this.role === PlayerRole.Goalkeeper && speed >= this.keeping.saveBallSpeed;
    if (this.logic.tryTakeBall(fastBall)) {
      this.ball.setHolder(this);
    }
  }

  private carryBall(deltaTime: number): void {
    if (!this.logic.hasBall) {
      return;
    }

    const own = this.body.translation();
    const forward = forwardOf(this.currentYaw);
    const ball = this.ball.position;
    const toTarget = {
      x: own.x + forward.x * this.feel.holdDistance - ball.x,
      y: own.y + this.ball.radius - ball.y,
      z: own.z + forward.z * this.feel.holdDistance - ball.z,
    };

    // If something is in the way and the ball falls far behind, let go of it.
    const distance = Math.hypot(toTarget.x, toTarget.y, toTarget.z);
    const leash = 2 * Math.max(this.feel.controlRadius, this.keeping.saveReach);
    if (distance > leash && this.logic.state !== PlayerState.Diving) {
      this.logic.dropBall();
      return;
    }

    const speed = distance / deltaTime;
    const scale = speed > MAX_CARRY_SPEED ? MAX_CARRY_SPEED / speed : 1;
    this.ball.carry({
      x: (toTarget.x / deltaTime) * scale,
      y: (toTarget.y / deltaTime) * scale,
      z: (toTarget.z / deltaTime) * scale,
    });
  }

  private hitOpponentsInReach(): void {
    const own = this.body.translation();
    for (const other of this.everyone) {
      if (other === this || other.team === this.team || this.tackleHits.has(other)) {
        continue;
      }

      const theirs = other.position;
      const reach = this.feel.tackleHitRadius + playerBody.radius * this.size();
      const x = theirs.x - own.x;
      const z = theirs.z - own.z;
      if (x * x + z * z > reach * reach || Math.abs(theirs.y - own.y) > playerBody.height * this.size()) {
        continue;
      }

      this.tackleHits.add(other);
      other.receiveTackle(this.tackleDirection, this.feel.tackleKnockSpeed);
    }
  }
}
