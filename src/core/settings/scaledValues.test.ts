import { describe, expect, it } from 'vitest';
import { defineSettings, SettingsStore } from './Settings';
import { scaledValues } from './scaledValues';

const group = defineSettings('test', 'Test', {
  reach: { label: 'Räckvidd', description: 'Hur långt.', min: 0, max: 10, default: 2 },
  speed: { label: 'Fart', description: 'Hur fort.', min: 0, max: 10, default: 5 },
});

describe('scaledValues', () => {
  it('multiplies only the listed values', () => {
    const store = new SettingsStore([group]);
    const view = scaledValues(store.values(group), ['reach'], () => 1.5);
    expect(view.reach).toBe(3);
    expect(view.speed).toBe(5);
  });

  it('follows both the setting and the factor as they change', () => {
    const store = new SettingsStore([group]);
    let factor = 1;
    const view = scaledValues(store.values(group), ['reach'], () => factor);

    store.set('test', 'reach', 4);
    expect(view.reach).toBe(4);

    factor = 2;
    expect(view.reach).toBe(8);
  });

  it('has the same keys as the group', () => {
    const store = new SettingsStore([group]);
    const view = scaledValues(store.values(group), ['reach'], () => 2);
    expect(Object.keys(view).sort()).toEqual(['reach', 'speed']);
  });
});
