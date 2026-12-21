import { describe, expect, it } from 'vitest';
import { MatchPhase } from '../match/MatchFlow';
import {
  ChantScheduler,
  CrowdMix,
  crowdMoodFor,
  crowdTargetLevel,
  pickNextChantIndex,
  type CrowdMixOptions,
} from './CrowdMix';

const defaults: CrowdMixOptions = {
  masterVolume: 0.8,
  ambienceVolume: 0.5,
  lobbyVolume: 0.3,
  fadeTime: 0.5,
};

describe('crowdMoodFor', () => {
  it('maps match phases, overtime and pause to distinct crowd moods', () => {
    expect(crowdMoodFor(MatchPhase.Waiting, false, false)).toBe('lobby');
    expect(crowdMoodFor(MatchPhase.Countdown, false, false)).toBe('countdown');
    expect(crowdMoodFor(MatchPhase.Playing, false, false)).toBe('match');
    expect(crowdMoodFor(MatchPhase.Playing, true, false)).toBe('overtime');
    expect(crowdMoodFor(MatchPhase.Celebrating, false, false)).toBe('celebrating');
    expect(crowdMoodFor(MatchPhase.Replay, false, false)).toBe('replay');
    expect(crowdMoodFor(MatchPhase.HalfTime, false, false)).toBe('break');
    expect(crowdMoodFor(MatchPhase.OvertimePause, true, false)).toBe('break');
    expect(crowdMoodFor(MatchPhase.Finished, false, false)).toBe('finished');
    expect(crowdMoodFor(MatchPhase.Playing, false, true)).toBe('paused');
    expect(crowdMoodFor(MatchPhase.Celebrating, true, true)).toBe('paused');
  });
});

describe('crowdTargetLevel', () => {
  it('raises the stadium bed from lobby -> match -> overtime -> celebrating', () => {
    const lobby = crowdTargetLevel('lobby', defaults);
    const match = crowdTargetLevel('match', defaults);
    const overtime = crowdTargetLevel('overtime', defaults);
    const celebrating = crowdTargetLevel('celebrating', defaults);
    const paused = crowdTargetLevel('paused', defaults);

    expect(paused).toBeLessThan(lobby);
    expect(lobby).toBeLessThan(match);
    expect(match).toBeLessThan(overtime);
    expect(overtime).toBeLessThanOrEqual(celebrating);
  });
});

describe('CrowdMix', () => {
  it('ramps smoothly across mood changes and mutes when volume is zero', () => {
    const mix = new CrowdMix(0);
    const mid = mix.step(0.25, 'celebrating', defaults);
    expect(mix.level).toBeCloseTo(0.5);
    expect(mid).toBeCloseTo(0.8 * 0.5 * 0.5);

    mix.step(0.5, 'celebrating', defaults);
    expect(mix.level).toBeCloseTo(1);

    expect(mix.step(0.1, 'match', { ...defaults, ambienceVolume: 0 })).toBe(0);
    expect(mix.step(0.1, 'match', { ...defaults, masterVolume: 0 })).toBe(0);
  });
});

describe('pickNextChantIndex', () => {
  it('never repeats the previous chant when multiple chants exist', () => {
    for (let last = 0; last < 4; last++) {
      for (const sample of [0, 0.25, 0.5, 0.75, 0.999]) {
        const picked = pickNextChantIndex(last, 4, () => sample);
        expect(picked).toBeGreaterThanOrEqual(0);
        expect(picked).toBeLessThan(4);
        expect(picked).not.toBe(last);
      }
    }
    expect(pickNextChantIndex(0, 1, () => 0.5)).toBe(0);
  });
});

describe('ChantScheduler', () => {
  it('triggers chants periodically during live play and never repeats consecutively', () => {
    const scheduler = new ChantScheduler(() => 0.2);
    expect(scheduler.step(5, true, 4, { frequency: 0.6, isOvertime: false })).toBeUndefined();

    // Initial delay is 7 + 0.2 * 6 = 8.2s -> after another 4s it triggers.
    const first = scheduler.step(4, true, 4, { frequency: 0.6, isOvertime: false });
    expect(first).toBeTypeOf('number');

    // Never fires when disabled or not in live play.
    expect(scheduler.step(60, false, 4, { frequency: 0.6, isOvertime: false })).toBeUndefined();
    expect(scheduler.step(60, true, 4, { frequency: 0, isOvertime: false })).toBeUndefined();

    // Overtime advances the cooldown faster than normal play.
    const before = scheduler.timeUntilNext;
    scheduler.step(10, true, 4, { frequency: 0.6, isOvertime: true });
    expect(scheduler.timeUntilNext).toBeCloseTo(before - 14.5);

    // Next chant must differ from the previous one.
    const second = scheduler.step(30, true, 4, { frequency: 0.6, isOvertime: false });
    expect(second).toBeTypeOf('number');
    expect(second).not.toBe(first);
  });

  it('defers upcoming chants when a big crowd reaction fires', () => {
    const scheduler = new ChantScheduler(() => 0);
    // Initial delay is 7s; deferring to 14s pushes it out.
    scheduler.defer(14);
    expect(scheduler.step(10, true, 4, { frequency: 1, isOvertime: false })).toBeUndefined();
    expect(scheduler.step(5, true, 4, { frequency: 1, isOvertime: false })).toBeTypeOf('number');
  });
});
