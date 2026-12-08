import { Vector3, type Camera } from 'three/webgpu';
import { controlSettings, playerSettings } from '../../content/settings/player';
import { PlayerRole } from '../../core/ai/AiTypes';
import type { Vec3 } from '../../core/math/Vec3';
import { forwardOf, stickToWorld } from '../../core/players/PlayerMotion';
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
  private readonly forward = new Vector3();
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

  /** Call once per drawn frame, before the physics. `deltaTime` is the frame's length in seconds. */
  update(deltaTime: number): void {
    const commands = this.input.read();
    if (!this.match.inPlay) {
      this.current.setMove({ x: 0, y: 0, z: 0 });
      this.current.setSprint(false);
      this.shotCharge.cancel();
      return;
    }

    this.passWaitLeft -= deltaTime;
    if (this.passWaitLeft <= 0 || this.match.ball.holder) {
      this.passReceiver = undefined;
    }

    if (this.controls.followTheBall >= 0.5) {
      this.followTheBall();
    }
    // Without the ball the pass button has nothing to pass, so it switches player instead.
    const passSwitches = commands.pass && !this.current.hasBall;
    if (commands.switchPlayer || passSwitches) {
      this.passReceiver = undefined;
      this.switchTo(this.closestToBall());
    }

    this.camera.getWorldDirection(this.forward);
    const direction = stickToWorld(commands.moveX, commands.moveY, this.forward);
    const player = this.current;
    player.setMove(direction);
    player.setSprint(commands.sprint);

    if (commands.pass && !passSwitches) {
      this.pass(direction);
    }
    this.shotCharge.chargeTime = this.feel.shotChargeTime;
    const power = this.shotCharge.update(
      deltaTime,
      commands.shoot,
      commands.shootHeld,
      player.hasBall && player.canAct,
    );
    if (power !== undefined) {
      player.shoot(undefined, power);
    }
    if (commands.tackle) {
      // The goalkeeper throws themselves instead of tackling.
      if (player.role === PlayerRole.Goalkeeper) {
        player.dive();
      } else {
        player.tackle();
      }
    }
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

  /** Passes to the teammate the stick points at, or straight ahead if nobody is there. */
  private pass(stickDirection: Vec3): void {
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
    if (!target) {
      player.pass();
      return;
    }

    const theirs = target.position;
    const hadBall = player.hasBall;
    player.pass({ x: theirs.x - own.x, y: 0, z: theirs.z - own.z });

    // You become the one you pass to, so you can run to meet the ball.
    if (
      hadBall &&
      !player.hasBall &&
      this.controls.switchOnPass >= 0.5 &&
      !this.match.isSteered(target)
    ) {
      this.passReceiver = target;
      this.passWaitLeft = PASS_WAIT_TIME;
      this.switchTo(target);
    }
  }
}
