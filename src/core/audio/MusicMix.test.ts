import { describe, expect, it } from 'vitest';
import { MatchPhase } from '../match/MatchFlow';
import {
  MusicMix,
  musicMoodFor,
  musicTargetLevel,
  nextTrackIndex,
  type MusicMixOptions,
} from './MusicMix';

const defaults: MusicMixOptions = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  goalDuck: 0.7,
  lobbyVolume: 0.5,
  fadeTime: 0.5,
};

describe('musicMoodFor', () => {
  it('uses lobby while waiting, match while playing, and ducked for goals, replays and whistles', () => {
    expect(musicMoodFor(MatchPhase.Waiting)).toBe('lobby');
    expect(musicMoodFor(MatchPhase.Playing)).toBe('match');
    expect(musicMoodFor(MatchPhase.Celebrating)).toBe('ducked');
    expect(musicMoodFor(MatchPhase.Replay)).toBe('ducked');
    expect(musicMoodFor(MatchPhase.HalfTime)).toBe('ducked');
    expect(musicMoodFor(MatchPhase.Finished)).toBe('ducked');
  });

  it('drops to soft lobby volume whenever the match is paused', () => {
    expect(musicMoodFor(MatchPhase.Playing, true)).toBe('lobby');
    expect(musicMoodFor(MatchPhase.Celebrating, true)).toBe('lobby');
  });
});

describe('musicTargetLevel', () => {
  it('computes expected relative targets per mood', () => {
    expect(musicTargetLevel('match', defaults)).toBe(1);
    expect(musicTargetLevel('lobby', defaults)).toBeCloseTo(0.5);
    expect(musicTargetLevel('ducked', defaults)).toBeCloseTo(0.3);
  });
});

describe('MusicMix', () => {
  it('fades smoothly down on a goal and back up on kickoff', () => {
    const mix = new MusicMix(1);

    // Move towards ducked (target 0.3) over 0.25s with fadeTime 0.5 -> drops by 0.5 to 0.5.
    const midGoal = mix.step(0.25, 'ducked', defaults);
    expect(mix.level).toBeCloseTo(0.5);
    expect(midGoal).toBeCloseTo(0.8 * 0.5 * 0.5);

    // Finish ducking to 0.3.
    const fullyDucked = mix.step(0.25, 'ducked', defaults);
    expect(mix.level).toBeCloseTo(0.3);
    expect(fullyDucked).toBeCloseTo(0.8 * 0.5 * 0.3);

    // Swell back up to match level (1.0).
    mix.step(1.0, 'match', defaults);
    expect(mix.level).toBeCloseTo(1);
  });

  it('mutes completely when either master or music volume is zero', () => {
    const mix = new MusicMix(1);
    expect(mix.step(0.1, 'match', { ...defaults, musicVolume: 0 })).toBe(0);
    expect(mix.step(0.1, 'match', { ...defaults, masterVolume: 0 })).toBe(0);
  });
});

describe('nextTrackIndex', () => {
  it('rotates through all tracks and wraps around', () => {
    expect(nextTrackIndex(0, 2)).toBe(1);
    expect(nextTrackIndex(1, 2)).toBe(0);
    expect(nextTrackIndex(2, 3)).toBe(0);
    expect(nextTrackIndex(0, 1)).toBe(0);
  });
});
