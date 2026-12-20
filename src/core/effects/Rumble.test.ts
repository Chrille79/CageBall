import { describe, expect, it } from 'vitest';
import { RumbleChannel } from './Rumble';

describe('RumbleChannel', () => {
  it('starts silent and inactive', () => {
    const channel = new RumbleChannel();
    expect(channel.active).toBe(false);
    expect(channel.output()).toEqual({ strong: 0, weak: 0 });
  });

  it('ignores empty or zero-duration bursts', () => {
    const channel = new RumbleChannel();
    channel.trigger({ strong: 0, weak: 0, duration: 0.3 });
    channel.trigger({ strong: 0.8, weak: 0.5, duration: 0 });
    expect(channel.active).toBe(false);
  });

  it('holds full strength over the first half and fades out over the second half', () => {
    const channel = new RumbleChannel();
    channel.trigger({ strong: 0.8, weak: 0.4, duration: 1.0 });

    expect(channel.output()).toEqual({ strong: 0.8, weak: 0.4 });

    channel.step(0.4);
    expect(channel.output().strong).toBeCloseTo(0.8);
    expect(channel.output().weak).toBeCloseTo(0.4);

    channel.step(0.35); // 0.25s left -> half of the fade half -> 0.5x
    expect(channel.output().strong).toBeCloseTo(0.4);
    expect(channel.output().weak).toBeCloseTo(0.2);

    channel.step(0.25);
    expect(channel.active).toBe(false);
    expect(channel.output()).toEqual({ strong: 0, weak: 0 });
  });

  it('takes the strongest value per motor when bursts overlap', () => {
    const channel = new RumbleChannel();
    channel.trigger({ strong: 0.9, weak: 0.1, duration: 0.5 });
    channel.trigger({ strong: 0.2, weak: 0.7, duration: 0.2 });

    expect(channel.output()).toEqual({ strong: 0.9, weak: 0.7 });

    channel.step(0.2);
    expect(channel.output().strong).toBeCloseTo(0.9);
    expect(channel.output().weak).toBeCloseTo(0.1);
  });

  it('scales by master strength and clamps at 1', () => {
    const channel = new RumbleChannel();
    channel.trigger({ strong: 0.6, weak: 0.3, duration: 0.5 });

    expect(channel.output(0)).toEqual({ strong: 0, weak: 0 });
    expect(channel.output(0.5)).toEqual({ strong: 0.3, weak: 0.15 });
    expect(channel.output(2)).toEqual({ strong: 1, weak: 0.6 });
  });

  it('clears immediately', () => {
    const channel = new RumbleChannel();
    channel.trigger({ strong: 1, weak: 1, duration: 1 });
    channel.clear();
    expect(channel.active).toBe(false);
    expect(channel.output()).toEqual({ strong: 0, weak: 0 });
  });
});
