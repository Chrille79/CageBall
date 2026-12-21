import { controlSettings } from '../../content/settings/player';
import { applyDeadzone } from '../../core/players/PlayerMotion';
import type { SettingsStore } from '../../core/settings/Settings';
import { GamepadButton } from './ButtonInput';
import { gamepadAt, padIndexOf, TOUCH, type InputDevice } from './InputDevice';
import type { TouchControls } from './TouchControls';

/** What one person asks their player to do this frame. */
export interface PlayerCommands {
  /** Stick sideways, -1 (left) to 1 (right). */
  readonly moveX: number;
  /** Stick up and down, -1 (down) to 1 (up). */
  readonly moveY: number;
  /** Optional independent aim X (used when dragging a touch pass/shot button). */
  readonly aimX?: number;
  /** Optional independent aim Y (used when dragging a touch pass/shot button). */
  readonly aimY?: number;
  /** True for as long as sprint is held. */
  readonly sprint: boolean;
  /** True only on the frame the pass button went down. */
  readonly pass: boolean;
  /** True for as long as the pass button is held while aiming a ground pass. */
  readonly passHeld: boolean;
  /** True only on the frame the lofted-pass button went down. */
  readonly loftedPass: boolean;
  /** True for as long as the lofted-pass button is held while aiming a lofted pass. */
  readonly loftedPassHeld: boolean;
  readonly shoot: boolean;
  /** True for as long as the shot button is held. A held shot gets harder. */
  readonly shootHeld: boolean;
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
  /** Context button: shoots with the ball (hold to aim & charge), tackles without it. */
  action: ['Space'],
  /** Passes with the ball (hold to aim), switches player without it. */
  pass: ['KeyE', 'KeyX', 'KeyJ'],
  loftedPass: ['KeyF', 'KeyC', 'KeyI'],
  shoot: ['KeyK'],
  tackle: ['KeyL'],
  switchPlayer: ['KeyQ'],
} as const;

const ALL_KEYS = new Set<string>(Object.values(KEYS).flat());

/**
 * Reads one person's gamepad or the keyboard and turns it into commands.
 * Left stick to move, right trigger to sprint, A to aim/pass along the ground,
 * right bumper to aim/loft a pass, B to shoot, X to tackle and left bumper to switch player.
 */
export class PlayerInput {
  private readonly controls;
  private readonly heldKeys = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly heldButtons = new Set<number>();
  private readonly padIndex: number | undefined;
  private readonly touch: TouchControls | undefined;
  private readonly stopListening = new AbortController();

  constructor(
    target: Window,
    settings: SettingsStore,
    device: InputDevice,
    touch?: TouchControls,
  ) {
    this.controls = settings.values(controlSettings);
    this.padIndex = padIndexOf(device);
    if (device === TOUCH) {
      this.touch = touch;
      return;
    }
    if (this.padIndex !== undefined) {
      return;
    }

    const signal = this.stopListening.signal;
    target.addEventListener(
      'keydown',
      (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey || !ALL_KEYS.has(event.code)) {
          return;
        }

        event.preventDefault();
        if (!event.repeat) {
          this.heldKeys.add(event.code);
          this.pressedKeys.add(event.code);
        }
      },
      { signal },
    );
    target.addEventListener('keyup', (event) => this.heldKeys.delete(event.code), { signal });
    // Keys that are let go while another window has focus would otherwise stay held.
    target.addEventListener('blur', () => this.heldKeys.clear(), { signal });
  }

  /** Stops listening to the keyboard. Call when the person no longer plays. */
  dispose(): void {
    this.stopListening.abort();
  }

  /**
   * Clears queued presses and syncs currently held gamepad buttons so buttons pressed
   * in a menu (such as A or Space to resume) do not fire an action on the first match frame.
   */
  resetPending(): void {
    this.heldKeys.clear();
    this.pressedKeys.clear();
    this.heldButtons.clear();
    const pad = this.padIndex === undefined ? undefined : gamepadAt(this.padIndex);
    if (pad) {
      pad.buttons.forEach((button, index) => {
        if (button.pressed) {
          this.heldButtons.add(index);
        }
      });
    }
  }

  /** Call once per drawn frame. */
  read(): PlayerCommands {
    if (this.touch) {
      return this.touch.read();
    }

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
    let passHeld = held(KEYS.pass);
    let loftedPass = pressed(KEYS.loftedPass);
    let loftedPassHeld = held(KEYS.loftedPass);
    const actionPressed = pressed(KEYS.action);
    const actionHeld = held(KEYS.action);
    let shoot = pressed(KEYS.shoot) || actionPressed;
    let shootHeld = held(KEYS.shoot) || actionHeld;
    let tackle = pressed(KEYS.tackle) || actionPressed;
    let switchPlayer = pressed(KEYS.switchPlayer);
    this.pressedKeys.clear();

    const pad = this.padIndex === undefined ? undefined : gamepadAt(this.padIndex);
    if (pad) {
      // The browser reports up on the stick as negative.
      const stick = applyDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), this.controls.stickDeadzone);
      if (stick.x !== 0 || stick.y !== 0) {
        moveX = stick.x;
        moveY = stick.y;
      }

      sprint ||= (pad.buttons[GamepadButton.RightTrigger]?.value ?? 0) >= this.controls.triggerPoint;
      pass ||= this.wentDown(pad, GamepadButton.A);
      passHeld ||= pad.buttons[GamepadButton.A]?.pressed === true;
      loftedPass ||= this.wentDown(pad, GamepadButton.RightBumper);
      loftedPassHeld ||= pad.buttons[GamepadButton.RightBumper]?.pressed === true;
      shoot ||= this.wentDown(pad, GamepadButton.B);
      shootHeld ||= pad.buttons[GamepadButton.B]?.pressed === true;
      tackle ||= this.wentDown(pad, GamepadButton.X);
      switchPlayer ||= this.wentDown(pad, GamepadButton.LeftBumper);
    } else {
      this.heldButtons.clear();
    }

    return {
      moveX,
      moveY,
      sprint,
      pass,
      passHeld,
      loftedPass,
      loftedPassHeld,
      shoot,
      shootHeld,
      tackle,
      switchPlayer,
    };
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
