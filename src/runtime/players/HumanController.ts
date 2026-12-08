import { Vector3, type Camera } from 'three/webgpu';
import { stickToWorld } from '../../core/players/PlayerMotion';
import type { PlayerInput } from '../input/PlayerInput';
import type { Player } from './Player';

/**
 * Steers one player with one person's gamepad or keyboard.
 * Movement follows the camera's view: up on the stick is away from the camera.
 */
export class HumanController {
  private readonly input: PlayerInput;
  private readonly camera: Camera;
  private readonly forward = new Vector3();

  /** The player this person steers right now. */
  player: Player;

  constructor(input: PlayerInput, camera: Camera, player: Player) {
    this.input = input;
    this.camera = camera;
    this.player = player;
  }

  /** Call once per drawn frame, before the physics. */
  update(): void {
    const commands = this.input.read();
    this.camera.getWorldDirection(this.forward);

    this.player.setMove(stickToWorld(commands.moveX, commands.moveY, this.forward));
    this.player.setSprint(commands.sprint);

    if (commands.pass) {
      this.player.pass();
    }
    if (commands.shoot) {
      this.player.shoot();
    }
    if (commands.tackle) {
      this.player.tackle();
    }
  }
}
