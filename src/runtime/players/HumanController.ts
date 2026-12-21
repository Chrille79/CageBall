import { Vector3, type Camera } from 'three/webgpu';
import { controlSettings, highBallSettings, playerSettings } from '../../content/settings/player';
import { PlayerRole } from '../../core/ai/AiTypes';
import { attackDirectionOf } from '../../core/match/MatchFlow';
import type { Vec3 } from '../../core/math/Vec3';
import { BufferedPress } from '../../core/players/HighBall';
import { leadGroundPass, PassHold, type PassKind } from '../../core/players/PassAim';
import { forwardOf, stickToWorld } from '../../core/players/PlayerMotion';
import { resolveShotAim, type ShotAimResult } from '../../core/players/ShotAim';
import { ShotCharge } from '../../core/players/ShotCharge';
import { pickClosest, pickInDirection } from '../../core/players/TargetPicking';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import type { Team } from '../../core/Team';
import type { PlayerInput } from '../input/PlayerInput';
import type { Match } from '../match/Match';
import type { Player } from './Player';

/** How long a pass counts as on its way, in seconds. Until then the receiver is not switched away from. */
const PASS_WAIT_TIME = 3;

/** Live preview of a pass while the person holds the pass button to aim. */
export interface PassAimPreview {
  readonly kind: PassKind;
  readonly from: Vec3;
  /** Where the pass is aimed on the grass (ahead of a running teammate, or open space). */
  readonly aimPoint: Vec3;
  /** The teammate locked on as the receiver, if any lies inside the aim cone. */
  readonly target: Player | undefined;
}

/** Live preview of a shot while the person holds the shot button to charge and aim. */
export interface ShotAimPreview {
  /** Where the shot line ends on the grass (right on the goal line when aimed on goal). */
  readonly aimPoint: Vec3;
  /** True when the shot is aimed inside the opponent's goal frame. */
  readonly onGoal: boolean;
  /** How charged the shot is right now, from 0 to 1. */
  readonly charge: number;
}

/**
 * Steers one player with one person's gamepad or keyboard. Movement follows the camera's view:
 * up on the stick is away from the camera. The person can switch between the players
 * of their team, and the computer steers the rest.
 */
export class HumanController {
  /** Raised when this person starts steering another player. */
  readonly playerChanged = new Signal<Player>();

  readonly team: Team;

  /** The shot being charged while the shot button is held. */
  readonly shotCharge: ShotCharge;

  private readonly input: PlayerInput;
  private readonly camera: Camera;
  private readonly match: Match;
  private readonly controls;
  private readonly feel;
  private readonly highBall;
  private readonly forward = new Vector3();

  /** Holding A/J aims a ground pass; holding RB/I aims a lofted pass. Letting go kicks it. */
  private readonly passHold = new PassHold();
  private currentPassAim: PassAimPreview | undefined;
  private currentShotAim: ShotAimPreview | undefined;

  /** A press of the shot button without the ball, waiting a moment for a high ball to head. */
  private readonly headerPress: BufferedPress;
  private current: Player;

  /** The teammate a pass is on its way to, and how long to keep waiting for it to arrive. */
  private passReceiver: Player | undefined;
  private passWaitLeft = 0;

  constructor(
    settings: SettingsStore,
    input: PlayerInput,
    camera: Camera,
    match: Match,
    team: Team,
  ) {
    this.input = input;
    this.camera = camera;
    this.match = match;
    this.team = team;
    this.controls = settings.values(controlSettings);
    this.feel = settings.values(playerSettings);
    this.shotCharge = new ShotCharge(this.feel.shotChargeTime);
    this.highBall = settings.values(highBallSettings);
    this.headerPress = new BufferedPress(this.highBall.headerBufferTime);

    // The last free one in the formation is the one a person steers from the start.
    const first = [...match.playersOf(team)].reverse().find((mate) => !match.isSteered(mate));
    if (!first) {
      throw new Error('The team has no player left to steer.');
    }
    this.current = first;
    match.setComputerPaused(first, true);
  }

  /** The player this person steers right now. */
  get player(): Player {
    return this.current;
  }

  /** Where the pass is currently aimed while the pass button is held, or undefined when not aiming. */
  get passAim(): PassAimPreview | undefined {
    return this.currentPassAim;
  }

  /** Where the shot is currently aimed while the shot button is held, or undefined when not charging. */
  get shotAim(): ShotAimPreview | undefined {
    return this.currentShotAim;
  }

  /** Call once per drawn frame, before the physics. `deltaTime` is the frame's length in seconds. */
  update(deltaTime: number): void {
    const commands = this.input.read();
    if (!this.match.inPlay || this.match.isCelebrating) {
      this.current.setMove({ x: 0, y: 0, z: 0 });
      this.current.setSprint(false);
      this.shotCharge.cancel();
      this.passHold.cancel();
      this.currentPassAim = undefined;
      this.currentShotAim = undefined;
      this.headerPress.clear();
      return;
    }

    this.passWaitLeft -= deltaTime;
    if (this.passWaitLeft <= 0 || this.match.ball.holder) {
      this.passReceiver = undefined;
    }

    if (this.controls.followTheBall >= 0.5) {
      this.followTheBall();
    }
    // Without the ball the pass button heads a high ball to a teammate. With nothing to head,
    // it has nothing to pass, so it switches player instead.
    const passHeads =
      (commands.pass || commands.loftedPass) && !this.current.hasBall && this.current.canHeadBall;
    const passSwitches = commands.pass && !this.current.hasBall && !passHeads;
    if (commands.switchPlayer || passSwitches) {
      this.passReceiver = undefined;
      this.switchTo(this.closestToBall());
    }

    this.camera.getWorldDirection(this.forward);
    const direction = stickToWorld(commands.moveX, commands.moveY, this.forward);
    const hasTouchAim =
      commands.aimX !== undefined &&
      commands.aimY !== undefined &&
      commands.aimX * commands.aimX + commands.aimY * commands.aimY > 0.04;
    const aimDirection = hasTouchAim
      ? stickToWorld(commands.aimX!, commands.aimY!, this.forward)
      : direction;
    const player = this.current;
    player.setMove(direction);
    player.setSprint(commands.sprint);

    if (passHeads) {
      this.pass(aimDirection, 'header');
    }
    if (commands.shoot) {
      this.passHold.cancel();
    }
    const passKind = this.passHold.update(
      commands.pass,
      commands.passHeld,
      commands.loftedPass,
      commands.loftedPassHeld,
      player.hasBall && player.canAct,
    );
    if (passKind) {
      this.currentPassAim = undefined;
      this.pass(aimDirection, passKind);
    } else if (this.passHold.aiming) {
      const resolved = this.resolvePass(aimDirection, this.passHold.aiming);
      this.currentPassAim = {
        kind: this.passHold.aiming,
        from: player.position,
        aimPoint: resolved.aimPoint,
        target: resolved.target,
      };
    } else {
      this.currentPassAim = undefined;
    }
    this.shotCharge.chargeTime = this.feel.shotChargeTime;
    const power = this.shotCharge.update(
      deltaTime,
      commands.shoot,
      commands.shootHeld,
      player.hasBall && player.canAct,
    );
    if (power !== undefined) {
      this.currentShotAim = undefined;
      player.shoot(this.resolveShot(aimDirection).direction, power);
    } else if (this.shotCharge.charging) {
      const shot = this.resolveShot(aimDirection);
      this.currentShotAim = {
        aimPoint: shot.aimPoint,
        onGoal: shot.onGoal,
        charge: this.shotCharge.level,
      };
    } else {
      this.currentShotAim = undefined;
    }

    // The shot button without the ball heads the next high ball that comes within reach.
    this.headerPress.window = this.highBall.headerBufferTime;
    if (commands.shoot && !player.hasBall) {
      this.headerPress.press();
    }
    const headedNow =
      this.headerPress.waiting && player.header(this.aimAtGoal(aimDirection), false);
    if (headedNow) {
      this.headerPress.clear();
    }
    this.headerPress.tick(deltaTime);

    if (commands.tackle && !headedNow && !player.hasBall) {
      // The goalkeeper throws themselves instead of tackling. A high ball close by is taken
      // with a bicycle kick, if the timing is right. Otherwise it is an ordinary tackle.
      if (player.role === PlayerRole.Goalkeeper) {
        player.dive();
      } else if (!player.bicycleKick(this.aimAtGoal(aimDirection))) {
        player.tackle();
      }
    }
  }

  /** Computes the final shot direction and goal-line aim point with corner assist. */
  private resolveShot(stickDirection: Vec3): ShotAimResult {
    const player = this.current;
    const pointing = stickDirection.x * stickDirection.x + stickDirection.z * stickDirection.z > 0.04;
    const wanted = pointing ? stickDirection : forwardOf(player.yaw);
    const goalX = (attackDirectionOf(this.team) * this.match.pitchLength) / 2;
    return resolveShotAim(player.position, wanted, goalX, this.match.goalWidth / 2, {
      assistAngle: this.feel.shotAimAngle,
      assistStrength: this.feel.shotAimStrength,
    });
  }

  /** Where the stick points, or at the middle of the goal the team attacks when it is let go. */
  private aimAtGoal(stickDirection: Vec3): Vec3 {
    if (stickDirection.x * stickDirection.x + stickDirection.z * stickDirection.z > 0.04) {
      return stickDirection;
    }

    const own = this.current.position;
    const goalX = (attackDirectionOf(this.team) * this.match.pitchLength) / 2;
    return { x: goalX - own.x, y: 0, z: -own.z };
  }

  /** Gives the player back to the computer. Call when the person no longer plays. */
  dispose(): void {
    this.current.setMove({ x: 0, y: 0, z: 0 });
    this.current.setSprint(false);
    this.match.setComputerPaused(this.current, false);
  }

  /**
   * Starts steering another player. The computer takes back the one that was steered before.
   * A player that another person steers cannot be taken.
   */
  switchTo(next: Player | undefined): void {
    if (!next || next === this.current || this.match.isSteered(next)) {
      return;
    }

    this.current.setMove({ x: 0, y: 0, z: 0 });
    this.current.setSprint(false);
    this.match.setComputerPaused(this.current, false);

    this.current = next;
    this.shotCharge.cancel();
    this.passHold.cancel();
    this.currentPassAim = undefined;
    this.currentShotAim = undefined;
    this.match.setComputerPaused(next, true);
    this.playerChanged.emit(next);
  }

  private followTheBall(): void {
    if (this.current.hasBall) {
      return;
    }

    const holder = this.match.playersOf(this.team).find((mate) => mate.hasBall);
    if (holder) {
      this.switchTo(holder);
      return;
    }

    // Nobody wants to be left steering the goalkeeper once the ball is gone,
    // unless a pass is on its way there.
    if (this.current.role === PlayerRole.Goalkeeper && this.current !== this.passReceiver) {
      this.switchTo(this.closestToBall());
    }
  }

  /** The outfield teammate closest to the ball that nobody steers. */
  private closestToBall(): Player | undefined {
    const mates = this.match
      .playersOf(this.team)
      .filter((mate) => !this.match.isSteered(mate) && mate.role !== PlayerRole.Goalkeeper);
    const index = pickClosest(
      this.match.ball.position,
      mates.map((mate) => mate.position),
    );
    return mates[index];
  }

  /**
   * Finds which teammate (if any) a pass would lock onto, and the ground point it aims for.
   * Ground passes lead running teammates so the ball arrives in stride.
   */
  private resolvePass(
    stickDirection: Vec3,
    kind: PassKind,
  ): { readonly wanted: Vec3; readonly target: Player | undefined; readonly aimPoint: Vec3 } {
    const player = this.current;
    const pointing = stickDirection.x * stickDirection.x + stickDirection.z * stickDirection.z > 0.04;
    const wanted = pointing ? stickDirection : forwardOf(player.yaw);
    const own = player.position;
    const mates = this.match.playersOf(this.team).filter((mate) => mate !== player);
    const index = pickInDirection(
      own,
      wanted,
      mates.map((mate) => mate.position),
      this.feel.passAimAngle,
    );
    const target = mates[index];
    if (target) {
      const aimPoint =
        kind === 'ground'
          ? leadGroundPass(
              own,
              target.position,
              target.velocity,
              this.feel.passSpeed,
              this.feel.passLift,
              this.feel.passLead,
            )
          : target.position;
      return { wanted, target, aimPoint };
    }

    const size = Math.max(Math.hypot(wanted.x, wanted.z), 0.0001);
    const reach =
      kind === 'lofted' ? this.feel.loftedPassDistance : Math.min(10, this.feel.passSpeed * 0.45);
    return {
      wanted,
      target: undefined,
      aimPoint: {
        x: own.x + (wanted.x / size) * reach,
        y: own.y,
        z: own.z + (wanted.z / size) * reach,
      },
    };
  }

  /**
   * Passes to the teammate the stick points at (with lead correction), or along the stick
   * direction if nobody is in the cone: along the ground, lofted, or as a header.
   */
  private pass(stickDirection: Vec3, kind: 'ground' | 'lofted' | 'header'): void {
    const player = this.current;
    const own = player.position;
    const { wanted, target, aimPoint } = this.resolvePass(
      stickDirection,
      kind === 'lofted' ? 'lofted' : 'ground',
    );

    if (!target) {
      if (kind === 'header') {
        player.header(wanted, true);
      } else if (kind === 'lofted') {
        player.loftedPass(aimPoint);
      } else {
        player.pass(wanted);
      }
      return;
    }

    const toAim = { x: aimPoint.x - own.x, y: 0, z: aimPoint.z - own.z };
    const hadBall = player.hasBall;
    let passed: boolean;
    if (kind === 'header') {
      passed = player.header(toAim, true);
    } else {
      if (kind === 'lofted') {
        player.loftedPass(target.position, target.velocity);
      } else {
        player.pass(toAim);
      }
      passed = hadBall && !player.hasBall;
    }

    // You become the one you pass to, so you can run to meet the ball.
    if (
      passed &&
      this.controls.switchOnPass >= 0.5 &&
      !this.match.isSteered(target)
    ) {
      this.passReceiver = target;
      this.passWaitLeft = PASS_WAIT_TIME;
      this.switchTo(target);
    }
  }
}
