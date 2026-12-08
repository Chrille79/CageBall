import RAPIER from '@dimforge/rapier3d-compat';
import { Group } from 'three/webgpu';
import { playerBody } from '../../content/characters';
import { playerSettings } from '../../content/settings/player';
import { deltaAngle } from '../../core/camera/CameraFraming';
import type { PlayerRole } from '../../core/ai/AiTypes';
import type { Vec3 } from '../../core/math/Vec3';
import { PlayerLogic } from '../../core/players/PlayerLogic';
import {
  forwardOf,
  kickVelocity,
  moveTowards,
  turnTowards,
  yawOf,
} from '../../core/players/PlayerMotion';
import { PlayerState } from '../../core/players/PlayerState';
import type { PlayerTimings } from '../../core/players/PlayerTimings';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Team } from '../../core/Team';
import type { Ball, BallHolder } from '../ball/Ball';
import {
  PLAYER_COLLISION_GROUPS,
  PLAYER_WITH_BALL_COLLISION_GROUPS,
} from '../physics/collisionGroups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/** The ball can only be taken when it is lower than this above the player's feet, in meters. */
const MAX_PICKUP_HEIGHT = 1.2;

/** The ball never moves faster than this while it follows a player, in meters per second. */
const MAX_CARRY_SPEED = 40;

const DEGREES_TO_RADIANS = Math.PI / 180;

/**
 * One player on the pitch. Moves the body, carries the ball and performs pass, shot and tackle.
 * It does not read input itself: a controller (human or computer) tells it what to do.
 * The player's position is at its feet.
 */
export class Player implements BallHolder {
  /** The player's rules and state. Subscribe to its events for sound and effects. */
  readonly logic: PlayerLogic;

  readonly team: Team;

  /** The player's job in the team. Decides where the computer puts the player. */
  readonly role: PlayerRole;

  /** Where the player stands in the formation, measured from the center spot. */
  homePosition: Vec3 = { x: 0, y: 0, z: 0 };

  /** Add this to the scene. The character model goes inside it. */
  readonly root = new Group();

  private readonly feel;
  private readonly ball: Ball;
  private readonly everyone: readonly Player[];
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly tackleHits = new Set<Player>();

  private moveInput: Vec3 = { x: 0, y: 0, z: 0 };
  private sprint = false;
  private tackleDirection: Vec3 = { x: 0, y: 0, z: 1 };
  private currentYaw = 0;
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
    this.feel = settings.values(playerSettings);
    this.ball = ball;
    this.team = team;
    this.role = role;
    this.everyone = everyone;
    this.root.name = 'Player';

    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().lockRotations().setCanSleep(false),
    );
    const halfHeight = playerBody.height / 2;
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight - playerBody.radius, playerBody.radius)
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

    this.logic = new PlayerLogic(this.timings());
    this.logic.ballLost.subscribe(() => this.ball.releaseFrom(this));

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

  /** False while tackling or knocked down. */
  get canAct(): boolean {
    return this.logic.state === PlayerState.Ready;
  }

  get hasBall(): boolean {
    return this.logic.hasBall;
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
    if (this.logic.tryPass()) {
      this.ball.kick(kickVelocity(this.currentYaw, this.feel.passSpeed, this.feel.passLift));
    }
  }

  /**
   * Shoots the ball. With a direction the player turns that way at once,
   * without one the shot goes straight ahead. Does nothing without the ball.
   */
  shoot(direction?: Vec3): void {
    this.face(direction);
    if (this.logic.tryShoot()) {
      this.ball.kick(kickVelocity(this.currentYaw, this.feel.shotSpeed, this.feel.shotLift));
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

  /** Moves the player to a new place at once, standing still and without the ball. Used at kickoff. */
  teleport(position: Vec3, yaw: number): void {
    this.logic.dropBall();
    this.moveInput = { x: 0, y: 0, z: 0 };
    this.sprint = false;
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setTranslation(position, true);
    this.currentYaw = yaw;
    this.previousYaw = yaw;
    this.steppedYaw = yaw;
    this.currentPosition = { ...position };
    this.previousPosition = { ...position };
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
    this.root.rotation.y = yaw * DEGREES_TO_RADIANS;
  }

  private timings(): PlayerTimings {
    return {
      tackleDuration: this.feel.tackleDuration,
      tackleCooldown: this.feel.tackleCooldown,
      stunDuration: this.feel.stunDuration,
      ballPickupCooldown: this.feel.ballPickupCooldown,
    };
  }

  private step(deltaTime: number): void {
    const feel = this.feel;
    this.logic.timings = this.timings();
    this.logic.tick(deltaTime);

    const velocity = this.body.linvel();
    let flat: Vec3 = { x: velocity.x, y: 0, z: velocity.z };

    switch (this.logic.state) {
      case PlayerState.Tackling: {
        const speed = feel.tackleDistance / feel.tackleDuration;
        flat = { x: this.tackleDirection.x * speed, y: 0, z: this.tackleDirection.z * speed };
        this.hitOpponentsInReach();
        break;
      }

      case PlayerState.Stunned:
        flat = moveTowards(flat, { x: 0, y: 0, z: 0 }, feel.acceleration * deltaTime);
        break;

      default: {
        let speed = this.sprint ? feel.sprintSpeed : feel.walkSpeed;
        if (this.logic.hasBall) {
          speed *= feel.ballCarrySpeedFactor;
        }

        const wanted = { x: this.moveInput.x * speed, y: 0, z: this.moveInput.z * speed };
        flat = moveTowards(flat, wanted, feel.acceleration * deltaTime);
        this.turnTowardsMove(deltaTime);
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

  private turnTowardsMove(deltaTime: number): void {
    const move = this.moveInput;
    if (move.x * move.x + move.z * move.z < 0.01) {
      return;
    }

    this.currentYaw = turnTowards(this.currentYaw, yawOf(move), this.feel.turnSpeed * deltaTime);
  }

  private tryPickUpBall(): void {
    if (this.ball.holder || !this.logic.canTakeBall) {
      return;
    }

    const own = this.body.translation();
    const ball = this.ball.position;
    const height = ball.y - own.y;
    const reach = this.feel.controlRadius;
    const x = ball.x - own.x;
    const z = ball.z - own.z;
    if (height > MAX_PICKUP_HEIGHT || x * x + z * z > reach * reach) {
      return;
    }

    if (this.logic.tryTakeBall()) {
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
    if (distance > 2 * this.feel.controlRadius) {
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
      const reach = this.feel.tackleHitRadius + playerBody.radius;
      const x = theirs.x - own.x;
      const z = theirs.z - own.z;
      if (x * x + z * z > reach * reach || Math.abs(theirs.y - own.y) > playerBody.height) {
        continue;
      }

      this.tackleHits.add(other);
      other.receiveTackle(this.tackleDirection, this.feel.tackleKnockSpeed);
    }
  }
}
