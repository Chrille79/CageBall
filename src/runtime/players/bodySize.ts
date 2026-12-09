import { bodyLengths } from '../../content/settings/bodySize';
import { playerSettings } from '../../content/settings/player';
import type { SettingsGroupDef, SettingsStore, SettingsValues } from '../../core/settings/Settings';
import { scaledValues } from '../../core/settings/scaledValues';

/** How big the players are. 1 is the size everything was tuned for. */
export function playerSize(settings: SettingsStore): () => number {
  const feel = settings.values(playerSettings);
  return () => feel.size;
}

/** True when a settings change is the player size. */
export function isPlayerSizeChange(change: { groupId: string; key: string }): boolean {
  return change.groupId === playerSettings.id && change.key === 'size';
}

/**
 * A group's values, with the lengths measured against the body grown by the player size.
 * Read these instead of the plain values wherever a length on the body is used.
 */
export function bodySized<K extends string>(
  settings: SettingsStore,
  group: SettingsGroupDef<K>,
): SettingsValues<K> {
  return scaledValues(settings.values(group), bodyLengths[group.id] ?? [], playerSize(settings));
}
