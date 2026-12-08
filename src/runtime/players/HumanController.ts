import { Vector3, type Camera } from 'three/webgpu';
import { controlSettings, playerSettings } from '../../content/settings/player';
import { PlayerRole } from '../../core/ai/AiTypes';
import type { Vec3 } from '../../core/math/Vec3';
import { forwardOf, stickToWorld } from '../../core/players/PlayerMotion';
import { pickClosest, pickInDirection } from '../../core/players/TargetPicking';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import type { Team } from '../../core/Team';
import type { PlayerInput } from '../input/PlayerInput';
import type { Match } from '../match/Match';
import type { Player } from './Player';

/**
 * Steers one player with one person's gamepad or keyboard. Movement follows the camera's view:
 * up on the stick is away from the camera. The person can switch between the players
 * of their team, and the computer steers the rest.
 */
export class HumanController {
  /** Raised when this person starts steering another player. */
  readonly playerChanged = new Signal<Player>();

  readonly team: Team;

  private readonly input: PlayerInput;
  private readonly camera: Camera;
  private readonly match: Match;
  private readonly controls;
  private readonly feel;
  private readonly forward = new Vector3();
  private current: Player;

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

    // The last one in the formation is the one a person steers from the start.
    const first = match.playersOf(team).at(-1);
    if (!first) {
      throw new Error('A team needs at least one player.');
    }
    this.current = first;
    match.setComputerPaused(first, true);
  }

  /** The player this person steers right now. */
  get player(): Player {
    return this.current;
  }

  /** Call once per drawn frame, before the physics. */
  update(): void {
    const commands = this.input.read();

    if (this.controls.followTheBall >= 0.5) {
      this.followTheBall();
    }
    if (commands.switchPlayer) {
      this.switchTo(this.closestToBall());
    }

    this.camera.getWorldDirection(this.forward);
    const direction = stickToWorld(commands.moveX, commands.moveY, this.forward);
    const player = this.current;
    player.setMove(direction);
    player.setSprint(commands.sprint);

    if (commands.pass) {
      this.pass(direction);
    }
    if (commands.shoot) {
      player.shoot();
    }
    if (commands.tackle) {
      player.tackle();
    }
  }

  /** Starts steering another player. The computer takes back the one that was steered before. */
  switchTo(next: Player | undefined): void {
    if (!next || next === this.current) {
      return;
    }

    this.current.setMove({ x: 0, y: 0, z: 0 });
    this.current.setSprint(false);
    this.match.setComputerPaused(this.current, false);

    this.current = next;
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

    // Nobody wants to be left steering the goalkeeper once the ball is gone.
    if (this.current.role === PlayerRole.Goalkeeper) {
      this.switchTo(this.closestToBall());
    }
  }

  /** The outfield teammate closest to the ball, other than the one being steered. */
  private closestToBall(): Player | undefined {
    const mates = this.match
      .playersOf(this.team)
      .filter((mate) => mate !== this.current && mate.role !== PlayerRole.Goalkeeper);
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
    if (target) {
      const theirs = target.position;
      player.pass({ x: theirs.x - own.x, y: 0, z: theirs.z - own.z });
    } else {
      player.pass();
    }
  }
}
