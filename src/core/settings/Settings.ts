import { Signal } from '../Signal';

/** One adjustable number: what it is called, what it does and which values make sense. */
export interface NumberSettingDef {
  /** Short name shown in the settings panel. In Swedish. */
  readonly label: string;
  /** What the value does, written in Swedish so that a 13-year-old understands it. */
  readonly description: string;
  readonly min: number;
  readonly max: number;
  readonly default: number;
  /** The smallest change the panel makes. 1 gives whole numbers. Defaults to 0.01. */
  readonly step?: number;
}

/** A named set of settings that belong together, for example everything about the ball. */
export interface SettingsGroupDef<K extends string = string> {
  /** Stable id used in saved files. Never shown to the player. */
  readonly id: string;
  /** Heading shown in the settings panel. In Swedish. */
  readonly title: string;
  readonly settings: Readonly<Record<K, NumberSettingDef>>;
}

/** The current values of one group, keyed like its definitions. */
export type SettingsValues<K extends string> = Readonly<Record<K, number>>;

/** Saved values: only the ones that differ from the defaults, per group id. */
export type SettingsOverrides = Record<string, Record<string, number>>;

export interface SettingChange {
  readonly groupId: string;
  readonly key: string;
  readonly value: number;
}

export function defineSettings<K extends string>(
  id: string,
  title: string,
  settings: Record<K, NumberSettingDef>,
): SettingsGroupDef<K> {
  return { id, title, settings };
}

/**
 * Holds the current value of every setting and tells listeners when one changes.
 * It knows nothing about where values are saved or how they are shown.
 */
export class SettingsStore {
  /** Raised after a value has changed. */
  readonly changed = new Signal<SettingChange>();

  readonly groups: readonly SettingsGroupDef[];

  private readonly current = new Map<string, Record<string, number>>();

  constructor(groups: readonly SettingsGroupDef[]) {
    this.groups = groups;
    for (const group of groups) {
      if (this.current.has(group.id)) {
        throw new Error(`Two settings groups share the id '${group.id}'.`);
      }

      const values: Record<string, number> = {};
      for (const [key, def] of Object.entries<NumberSettingDef>(group.settings)) {
        values[key] = def.default;
      }
      this.current.set(group.id, values);
    }
  }

  /**
   * The values of one group. The returned object stays the same and is updated in place,
   * so it can be kept and read every frame.
   */
  values<K extends string>(group: SettingsGroupDef<K>): SettingsValues<K> {
    const values = this.current.get(group.id);
    if (!values) {
      throw new Error(`Settings group '${group.id}' is not in this store.`);
    }
    return values as SettingsValues<K>;
  }

  /** Changes one value. It is kept inside its lowest and highest value and snapped to its step. */
  set(groupId: string, key: string, value: number): void {
    const def = this.definition(groupId, key);
    const values = this.current.get(groupId);
    if (!def || !values || !Number.isFinite(value)) {
      return;
    }

    const fitted = fit(def, value);
    if (values[key] === fitted) {
      return;
    }

    values[key] = fitted;
    this.changed.emit({ groupId, key, value: fitted });
  }

  /** Puts every value back to its default. */
  resetAll(): void {
    for (const group of this.groups) {
      for (const [key, def] of Object.entries<NumberSettingDef>(group.settings)) {
        this.set(group.id, key, def.default);
      }
    }
  }

  /** The values that differ from their defaults. This is what gets saved. */
  overrides(): SettingsOverrides {
    const result: SettingsOverrides = {};
    for (const group of this.groups) {
      const values = this.current.get(group.id) ?? {};
      for (const [key, def] of Object.entries<NumberSettingDef>(group.settings)) {
        const value = values[key];
        if (value !== undefined && value !== def.default) {
          (result[group.id] ??= {})[key] = value;
        }
      }
    }
    return result;
  }

  /** Applies saved values. Anything unknown or broken in the data is skipped. */
  applyOverrides(data: unknown): void {
    if (!isRecord(data)) {
      return;
    }

    for (const [groupId, saved] of Object.entries(data)) {
      if (!isRecord(saved)) {
        continue;
      }
      for (const [key, value] of Object.entries(saved)) {
        if (typeof value === 'number') {
          this.set(groupId, key, value);
        }
      }
    }
  }

  private definition(groupId: string, key: string): NumberSettingDef | undefined {
    const group = this.groups.find((candidate) => candidate.id === groupId);
    return group && Object.hasOwn(group.settings, key) ? group.settings[key] : undefined;
  }
}

function fit(def: NumberSettingDef, value: number): number {
  const step = def.step ?? 0.01;
  const snapped = def.min + Math.round((value - def.min) / step) * step;
  const clamped = Math.max(def.min, Math.min(def.max, snapped));
  // Rounds away the tiny errors that adding steps together leaves behind (0.30000000000000004).
  return Number(clamped.toFixed(6));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
