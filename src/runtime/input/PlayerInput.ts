import { controlSettings } from '../../content/settings/player';
import { applyDeadzone } from '../../core/players/PlayerMotion';
import type { SettingsStore } from '../../core/settings/Settings';
import { GamepadButton } from './ButtonInput';

/** What one person asks their player to do this frame. */
export interface PlayerCommands {
  /** Stick sideways, -1 (left) to 1 (right). */
  readonly moveX: number;
  /** Stick up and down, -1 (down) to 1 (up). */
  readonly moveY: number;
  /** True for as long as sprint is held. */
  readonly sprint: boolean;
  /** True only on the frame the button went down. */
  readonly pass: boolean;
  readonly shoot: boolean;
  readonly tackle: boolean;
  /** Switch to the teammate closest to the ball. */
  readonly switchPlayer: boolean;
}

const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  pass: ['KeyJ'],
  shoot: ['KeyK'],
  tackle: ['KeyL'],
  switchPlayer: ['KeyQ'],
} as const;

const ALL_KEYS = new Set<string>(Object.values(KEYS).flat());

/**
 * Reads one person's gamepad, with the keyboard as a backup, and turns it into commands.
 * Same buttons as the prototype: left stick to move, right trigger to sprint,
 * A to pass, B to shoot, X to tackle and the left bumper to switch player.
 */
export class PlayerInput {
  private readonly controls;
  private readonly heldKeys = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly heldButtons = new Set<number>();

  constructor(target: Window, settings: SettingsStore) {
    this.controls = settings.values(controlSettings);

    target.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || !ALL_KEYS.has(event.code)) {
        return;
      }

      event.preventDefault();
      if (!event.repeat) {
        this.heldKeys.add(event.code);
        this.pressedKeys.add(event.code);
      }
    });
    target.addEventListener('keyup', (event) => this.heldKeys.delete(event.code));
    // Keys that are let go while another window has focus would otherwise stay held.
    target.addEventListener('blur', () => this.heldKeys.clear());
  }

  /** Call once per drawn frame. */
  read(): PlayerCommands {
    const held = (keys: readonly string[]): boolean => keys.some((key) => this.heldKeys.has(key));
    const pressed = (keys: readonly string[]): boolean =>
      keys.some((key) => this.pressedKeys.has(key));

    let moveX = (held(KEYS.right) ? 1 : 0) - (held(KEYS.left) ? 1 : 0);
    let moveY = (held(KEYS.up) ? 1 : 0) - (held(KEYS.down) ? 1 : 0);
    const keyLength = Math.hypot(moveX, moveY);
    if (keyLength > 1) {
      moveX /= keyLength;
      moveY /= keyLength;
    }

    let sprint = held(KEYS.sprint);
    let pass = pressed(KEYS.pass);
    let shoot = pressed(KEYS.shoot);
    let tackle = pressed(KEYS.tackle);
    let switchPlayer = pressed(KEYS.switchPlayer);
    this.pressedKeys.clear();

    const pad = this.firstGamepad();
    if (pad) {
      // The browser reports up on the stick as negative.
      const stick = applyDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), this.controls.stickDeadzone);
      if (stick.x !== 0 || stick.y !== 0) {
        moveX = stick.x;
        moveY = stick.y;
      }

      sprint ||= (pad.buttons[GamepadButton.RightTrigger]?.value ?? 0) >= this.controls.triggerPoint;
      pass ||= this.wentDown(pad, GamepadButton.A);
      shoot ||= this.wentDown(pad, GamepadButton.B);
      tackle ||= this.wentDown(pad, GamepadButton.X);
      switchPlayer ||= this.wentDown(pad, GamepadButton.LeftBumper);
    } else {
      this.heldButtons.clear();
    }

    return { moveX, moveY, sprint, pass, shoot, tackle, switchPlayer };
  }

  private firstGamepad(): Gamepad | undefined {
    for (const pad of navigator.getGamepads()) {
      if (pad?.connected) {
        return pad;
      }
    }
    return undefined;
  }

  private wentDown(pad: Gamepad, button: GamepadButton): boolean {
    const isDown = pad.buttons[button]?.pressed === true;
    const wasDown = this.heldButtons.has(button);
    if (isDown) {
      this.heldButtons.add(button);
    } else {
      this.heldButtons.delete(button);
    }
    return isDown && !wasDown;
  }
}
