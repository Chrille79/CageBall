/** What one person plays with: keyboard, touch screen or a gamepad ('keyboard', 'touch', 'pad:0'). */
export type InputDevice = string;

export const KEYBOARD: InputDevice = 'keyboard';
export const TOUCH: InputDevice = 'touch';

export function hasTouchScreen(): boolean {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

export function padDevice(index: number): InputDevice {
  return `pad:${index}`;
}

/** The gamepad's number as the browser counts it, or nothing for the keyboard. */
export function padIndexOf(device: InputDevice): number | undefined {
  return device.startsWith('pad:') ? Number(device.slice(4)) : undefined;
}

/** The connected gamepad with a number, if it is there. */
export function gamepadAt(index: number): Gamepad | undefined {
  const pad = navigator.getGamepads()[index];
  return pad?.connected ? pad : undefined;
}
