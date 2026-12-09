import type { SettingsValues } from './Settings';

/**
 * A view of a group's values where some of them are multiplied by a factor, read every time.
 * Used so that everything measured against a player's body grows and shrinks with the player.
 * The view follows the values, so changes in the settings panel show at once.
 */
export function scaledValues<K extends string>(
  values: SettingsValues<K>,
  scaledKeys: readonly string[],
  factor: () => number,
): SettingsValues<K> {
  const view = {} as Record<K, number>;
  for (const key of Object.keys(values) as K[]) {
    const scaled = scaledKeys.includes(key);
    Object.defineProperty(view, key, {
      enumerable: true,
      get: () => (scaled ? values[key] * factor() : values[key]),
    });
  }
  return view;
}
