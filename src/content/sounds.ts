/**
 * Which sound files play for each event. With several files, one is picked at random each time,
 * so the same thing never sounds exactly the same twice. An empty list plays nothing.
 * Cut new sounds with tools/cut-sound.py. Paths are relative to the page.
 */
export const soundFiles = {
  /** A normal shot. */
  shot: [
    './sounds/shot-1.wav',
    './sounds/shot-2.wav',
    './sounds/shot-3.wav',
    './sounds/shot-4.wav',
  ],
  /** A shot charged hard enough, see "Hårt skott från" in the settings. */
  hardShot: ['./sounds/shot-hard.wav'],
  /** Passes, both along the ground and lofted. */
  pass: [
    './sounds/pass-1.wav',
    './sounds/pass-2.wav',
    './sounds/pass-3.wav',
    './sounds/pass-4.wav',
    './sounds/pass-5.wav',
  ],
  header: ['./sounds/impact.wav'],
  bicycleKick: ['./sounds/shot-hard.wav'],
  /** The goalkeeper stops a shot. */
  save: ['./sounds/impact.wav'],
  /** Someone gets knocked down by a tackle. */
  tackle: ['./sounds/tackle.wav'],
  /** The ball bounces on the pitch, the boards or the goal. */
  bounce: ['./sounds/bounce-1.wav', './sounds/bounce-2.wav'],
  /** The ball hits the energy field: an electric zap. */
  energyField: [
    './sounds/energy-field-1.wav',
    './sounds/energy-field-2.wav',
    './sounds/energy-field-3.wav',
  ],
  /** A commentator cheering the goal. */
  goal: ['./sounds/goal-1.wav', './sounds/goal-2.wav', './sounds/goal-3.wav'],
  /** Kickoff. */
  whistleShort: ['./sounds/whistle-short.wav'],
  /** Half time, and the last of the three at the final whistle. */
  whistleLong: ['./sounds/whistle-long.wav'],
  /** The first two of the three at the final whistle. */
  whistlePip: ['./sounds/whistle-pip.wav'],
} as const satisfies Record<string, readonly string[]>;

export type SoundName = keyof typeof soundFiles;

/** Background music tracks played in rotation during the match and lobby, loaded lazily. */
export const musicFiles: readonly string[] = ['./sounds/music.m4a', './sounds/music-2.m4a'];

/** Stadium crowd ambience and reactions, loaded lazily after the first player gesture. */
export const crowdFiles = {
  /** Seamless continuous stadium crowd murmur & distant singing. */
  ambience: './sounds/crowd-ambience.mp3',
  /** Massive stadium roar layered on goals. */
  goal: './sounds/crowd-goal.mp3',
  /** Wide stadium applause for half-time, overtime intro and full-time. */
  applause: './sounds/crowd-applause.mp3',
  /** Short crowd cheer and clapping for saves and bicycle kicks. */
  save: './sounds/crowd-save.mp3',
  /** Short stadium crowd "OOOOH!" variations when a player gets tackled down. */
  tackles: [
    './sounds/crowd-tackle-1.mp3',
    './sounds/crowd-tackle-2.mp3',
    './sounds/crowd-tackle-3.mp3',
  ],
  /** Spontaneous rhythmic chants triggered periodically during live play. */
  chants: [
    './sounds/crowd-chant-1.mp3',
    './sounds/crowd-chant-2.mp3',
    './sounds/crowd-chant-3.mp3',
    './sounds/crowd-chant-4.mp3',
  ],
} as const;
