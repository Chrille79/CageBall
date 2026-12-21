import { describe, expect, it } from 'vitest';
import { PauseMenuState } from './PauseMenuState';

describe('PauseMenuState', () => {
  it('starts closed at index 0 and resets to index 0 each time it opens', () => {
    const state = new PauseMenuState(4);
    expect(state.open).toBe(false);
    expect(state.selectedIndex).toBe(0);

    expect(state.show()).toBe(true);
    expect(state.open).toBe(true);
    state.move(1);
    state.move(1);
    expect(state.selectedIndex).toBe(2);

    expect(state.hide()).toBe(true);
    expect(state.open).toBe(false);
    expect(state.hide()).toBe(false);

    expect(state.show()).toBe(true);
    expect(state.selectedIndex).toBe(0);
  });

  it('wraps cleanly around the menu when navigating up and down', () => {
    const state = new PauseMenuState(4);
    state.show();

    state.move(-1);
    expect(state.selectedIndex).toBe(3);

    state.move(1);
    expect(state.selectedIndex).toBe(0);

    state.move(1);
    expect(state.selectedIndex).toBe(1);
  });

  it('ignores navigation while closed and clamps direct selection', () => {
    const state = new PauseMenuState(4);
    let notifications = 0;
    state.changed.subscribe(() => notifications++);

    state.move(1);
    state.select(2);
    expect(state.selectedIndex).toBe(0);
    expect(notifications).toBe(0);

    state.show();
    state.select(3);
    expect(state.selectedIndex).toBe(3);
    state.select(99);
    state.select(-1);
    expect(state.selectedIndex).toBe(3);
  });
});
