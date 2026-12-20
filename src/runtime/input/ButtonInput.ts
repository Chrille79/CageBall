/** Buttons on a standard gamepad, numbered the way the browser's Gamepad API does it. */
export const GamepadButton = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LeftBumper: 4,
  RightBumper: 5,
  RightTrigger: 7,
  View: 8,
  Menu: 9,
} as const;

export type GamepadButton = (typeof GamepadButton)[keyof typeof GamepadButton];

export interface ButtonBinding {
  /** Keyboard keys, named as in `KeyboardEvent.code`, for example 'Space' or 'Digit1'. */
  readonly keys?: readonly string[];
  /** Gamepad buttons. Any connected gamepad counts. */
  readonly buttons?: readonly GamepadButton[];
  /** Runs once every time the key or button goes down. */
  readonly onPress: () => void;
}

/**
 * Runs actions when keys or gamepad buttons are pressed. Keyboard comes in through
 * events, gamepads have to be asked every frame.
 */
export class ButtonInput {
  private readonly bindings: ButtonBinding[] = [];
  private readonly heldButtons = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (event) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }

      for (const binding of this.bindings) {
        if (binding.keys?.includes(event.code)) {
          event.preventDefault();
          binding.onPress();
        }
      }
    });
  }

  bind(binding: ButtonBinding): void {
    this.bindings.push(binding);
  }

  /** Call once per drawn frame to notice gamepad buttons going down. */
  update(): void {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad) {
        continue;
      }

      for (const binding of this.bindings) {
        for (const button of binding.buttons ?? []) {
          const id = `${pad.index}:${button}`;
          const pressed = pad.buttons[button]?.pressed === true;
          if (pressed && !this.heldButtons.has(id)) {
            binding.onPress();
          }

          if (pressed) {
            this.heldButtons.add(id);
          } else {
            this.heldButtons.delete(id);
          }
        }
      }
    }
  }
}
