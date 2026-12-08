import { Color, SRGBColorSpace } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Rgb } from '../../content/palette';
import type { SettingsGroupDef, SettingsStore } from '../../core/settings/Settings';

const numberUniform = (value: number) => uniform(value);

/** A number that shaders can read and that can be changed while the game runs. */
export type NumberUniform = ReturnType<typeof numberUniform>;

/**
 * One shader uniform for every setting in a group. The uniforms follow the settings,
 * so a slider in the settings panel changes the picture at once.
 */
export function settingUniforms<K extends string>(
  store: SettingsStore,
  group: SettingsGroupDef<K>,
): Record<K, NumberUniform> {
  const values = store.values(group);
  const uniforms = {} as Record<K, NumberUniform>;
  for (const key of Object.keys(group.settings) as K[]) {
    uniforms[key] = numberUniform(values[key]);
  }

  store.changed.subscribe((change) => {
    if (change.groupId === group.id && Object.hasOwn(uniforms, change.key)) {
      uniforms[change.key as K].value = change.value;
    }
  });

  return uniforms;
}

/** A surface color from the palette, written the way a color picker shows it. */
export function surfaceColor(rgb: Rgb): Color {
  return new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
}

/** A light or glow color from the palette. Values above 1 shine. */
export function glowColor(rgb: Rgb): Color {
  return new Color(rgb[0], rgb[1], rgb[2]);
}
