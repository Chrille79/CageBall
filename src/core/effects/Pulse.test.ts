import { describe, expect, it } from 'vitest';
import { Pulse } from './Pulse';

describe('Pulse', () => {
  it('starts at zero', () => {
    expect(new Pulse().value).toBe(0);
  });

  it('adds hits together but never goes past one', () => {
    const pulse = new Pulse();

    pulse.add(0.4);
    pulse.add(0.4);
    expect(pulse.value).toBeCloseTo(0.8);

    pulse.add(0.5);
    expect(pulse.value).toBe(1);
  });

  it('ignores negative amounts', () => {
    const pulse = new Pulse();
    pulse.add(0.5);

    pulse.add(-0.3);

    expect(pulse.value).toBe(0.5);
  });

  it('raises to a level without adding to it', () => {
    const pulse = new Pulse();
    pulse.raiseTo(0.6);

    pulse.raiseTo(0.3);
    expect(pulse.value).toBe(0.6);

    pulse.raiseTo(0.9);
    expect(pulse.value).toBe(0.9);
  });

  it('fades a full pulse to nothing in the fade time', () => {
    const pulse = new Pulse();
    pulse.add(1);

    pulse.step(0.25, 0.5);
    expect(pulse.value).toBeCloseTo(0.5);

    pulse.step(0.5, 0.5);
    expect(pulse.value).toBe(0);
  });

  it('stops at once when the fade time is zero', () => {
    const pulse = new Pulse();
    pulse.add(1);

    pulse.step(0.01, 0);

    expect(pulse.value).toBe(0);
  });
});
