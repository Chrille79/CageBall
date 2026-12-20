/** Result of reading a virtual thumbstick from pixel drag offsets. */
export interface VirtualStickOutput {
  /** Stick sideways, -1 (left) to 1 (right). */
  readonly x: number;
  /** Stick up/down, -1 (down) to 1 (up, opposite screen Y). */
  readonly y: number;
  /** Clamped pixel offset X for drawing the thumb knob. */
  readonly knobX: number;
  /** Clamped pixel offset Y for drawing the thumb knob (screen Y downward). */
  readonly knobY: number;
  /** Strength after deadzone, 0 to 1. */
  readonly magnitude: number;
  /** True when pushed near the outer rim to trigger auto-sprint. */
  readonly sprinting: boolean;
}

/**
 * Turns a screen-space thumb drag `(dx, dy)` into normalized stick axes, knob position
 * and an auto-sprint flag when pushed to the outer edge.
 */
export function virtualStick(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.14,
  autoSprint = 0.84,
): VirtualStickOutput {
  const radius = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, radius);
  const knobX = dist > 0 ? (dx / dist) * clamped : 0;
  const knobY = dist > 0 ? (dy / dist) * clamped : 0;
  const raw = Math.min(1, dist / radius);

  if (raw <= deadzone || dist <= 0) {
    return { x: 0, y: 0, knobX, knobY, magnitude: 0, sprinting: false };
  }

  const magnitude = Math.min(1, (raw - deadzone) / Math.max(0.01, 1 - deadzone));
  return {
    x: (dx / dist) * magnitude,
    y: -(dy / dist) * magnitude,
    knobX,
    knobY,
    magnitude,
    sprinting: autoSprint > 0 && raw >= autoSprint,
  };
}

/**
 * Turns a right-thumb drag on a pass or shot button into an aim vector `(x, y)` (up positive).
 * Returns undefined when the thumb barely moved, so a plain tap/hold falls back to movement direction.
 */
export function touchAimDrag(
  dx: number,
  dy: number,
  dragRadius: number,
  minDragPx = 12,
): { readonly x: number; readonly y: number } | undefined {
  const dist = Math.hypot(dx, dy);
  if (dist < minDragPx) {
    return undefined;
  }
  const scale = Math.min(1, dist / Math.max(minDragPx, dragRadius));
  return {
    x: (dx / dist) * scale,
    y: -(dy / dist) * scale,
  };
}
