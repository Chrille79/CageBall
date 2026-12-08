import { describe, expect, it } from 'vitest';
import { SettingsStore, defineSettings, type SettingChange } from './Settings';

const ball = defineSettings('ball', 'Boll', {
  radius: { label: 'Radie', description: 'Bollens radie.', min: 0.1, max: 1, default: 0.3 },
  pieces: { label: 'Bitar', description: 'Antal bitar.', min: 1, max: 12, default: 6, step: 1 },
});

function create(): SettingsStore {
  return new SettingsStore([ball]);
}

describe('SettingsStore', () => {
  it('starts with the default values', () => {
    expect(create().values(ball)).toEqual({ radius: 0.3, pieces: 6 });
  });

  it('keeps the same values object and updates it in place', () => {
    const store = create();
    const values = store.values(ball);

    store.set('ball', 'radius', 0.5);

    expect(values.radius).toBe(0.5);
    expect(store.values(ball)).toBe(values);
  });

  it('raises changed with the new value', () => {
    const store = create();
    const changes: SettingChange[] = [];
    store.changed.subscribe((change) => changes.push(change));

    store.set('ball', 'radius', 0.5);
    store.set('ball', 'radius', 0.5);

    expect(changes).toEqual([{ groupId: 'ball', key: 'radius', value: 0.5 }]);
  });

  it('keeps a value between its lowest and highest', () => {
    const store = create();

    store.set('ball', 'radius', 7);
    expect(store.values(ball).radius).toBe(1);

    store.set('ball', 'radius', -7);
    expect(store.values(ball).radius).toBe(0.1);
  });

  it('snaps a value to its step', () => {
    const store = create();

    store.set('ball', 'pieces', 3.6);
    store.set('ball', 'radius', 0.3049);

    expect(store.values(ball).pieces).toBe(4);
    expect(store.values(ball).radius).toBe(0.3);
  });

  it('ignores unknown settings and values that are not numbers', () => {
    const store = create();

    store.set('ball', 'nothing', 1);
    store.set('nowhere', 'radius', 1);
    store.set('ball', 'radius', Number.NaN);

    expect(store.values(ball)).toEqual({ radius: 0.3, pieces: 6 });
  });

  it('saves only the values that differ from the defaults', () => {
    const store = create();
    expect(store.overrides()).toEqual({});

    store.set('ball', 'radius', 0.5);

    expect(store.overrides()).toEqual({ ball: { radius: 0.5 } });
  });

  it('applies saved values and skips what it does not understand', () => {
    const store = create();

    store.applyOverrides({
      ball: { radius: 0.5, pieces: 'many', gone: 3 },
      removedGroup: { speed: 2 },
      broken: 5,
    });
    store.applyOverrides('not an object');

    expect(store.values(ball)).toEqual({ radius: 0.5, pieces: 6 });
  });

  it('puts everything back with resetAll', () => {
    const store = create();
    store.set('ball', 'radius', 0.5);
    store.set('ball', 'pieces', 2);

    store.resetAll();

    expect(store.values(ball)).toEqual({ radius: 0.3, pieces: 6 });
    expect(store.overrides()).toEqual({});
  });

  it('refuses two groups with the same id', () => {
    expect(() => new SettingsStore([ball, ball])).toThrow();
  });
});
