import type { Rgb } from './palette';

/** A color in the model's own picture that turns into the team's color. */
export interface ColorSwap {
  readonly color: Rgb;
  /** How far from the color another color may be and still change. Larger means more of the model changes. */
  readonly tolerance: number;
}

/**
 * How a character gets its team's color.
 * - parts: the parts of the model whose name contains one of these words are painted in the team's color.
 * - replaceColors: everywhere the model's own picture has one of these colors, the team's color
 *   takes its place. Shadows and folds stay. Use it for characters that are a single part.
 */
export type TeamColoring =
  | { readonly parts: readonly string[] }
  | { readonly replaceColors: readonly ColorSwap[] };

/** A character is only data: put its model in public/characters and add it here. */
export interface CharacterDef {
  /** The model with skeleton and textures, from Mixamo as FBX Binary in T-pose. */
  readonly model: string;
  /** How tall the character stands on the pitch, in meters. */
  readonly height: number;
  readonly teamColoring: TeamColoring;
}

/**
 * Everyone who can play. Paths are relative to the page,
 * so the game also works when it is shared in a subfolder.
 */
export const characters = {
  /** The boy with the scarf. The shirt gets the team's color. */
  ty: {
    model: './characters/ty/model.fbx',
    height: 1.8,
    teamColoring: { parts: ['UpperBody'] },
  },
  /**
   * The girl with turquoise hair. The shorts and the top get the team's color.
   * The top is pink close to her skin, so its tolerance is small.
   */
  amy: {
    model: './characters/amy/model.fbx',
    height: 1.7,
    teamColoring: {
      replaceColors: [
        { color: [0.75, 0.2, 0.62], tolerance: 0.35 },
        { color: [0.95, 0.74, 0.9], tolerance: 0.12 },
      ],
    },
  },
  /** The girl in yellow trousers. The trousers get the team's color. */
  michelle: {
    model: './characters/michelle/model.fbx',
    height: 1.75,
    teamColoring: { replaceColors: [{ color: [0.98, 0.86, 0.3], tolerance: 0.3 }] },
  },
  /** Grandma in a tracksuit. The tracksuit gets the team's color. */
  granny: {
    model: './characters/granny/model.fbx',
    height: 1.65,
    teamColoring: { replaceColors: [{ color: [0.05, 0.5, 0.72], tolerance: 0.3 }] },
  },
} as const satisfies Record<string, CharacterDef>;

export type CharacterId = keyof typeof characters;

/**
 * The movements. Every character has the same Mixamo skeleton, so they all share these files.
 */
export const characterAnimations = {
  /** One animation file per movement. */
  files: {
    idle: './characters/animations/idle.fbx',
    jog: './characters/animations/jog.fbx',
    jogBackward: './characters/animations/jog-backward.fbx',
    jogLeft: './characters/animations/jog-left.fbx',
    jogRight: './characters/animations/jog-right.fbx',
    pass: './characters/animations/pass.fbx',
    pass2: './characters/animations/pass-2.fbx',
    loftedPass: './characters/animations/lofted-pass.fbx',
    shoot: './characters/animations/shoot.fbx',
    hardShot: './characters/animations/hard-shot.fbx',
    /** The tackles. Which one plays is picked at random, or set in the settings. */
    tackle: './characters/animations/tackle.fbx',
    tackle2: './characters/animations/tackle-2.fbx',
    tackle3: './characters/animations/tackle-3.fbx',
    /** Headers. Which one plays is picked at random. */
    header: './characters/animations/header.fbx',
    header2: './characters/animations/header-2.fbx',
    /** Falling backwards and kicking the ball over the head. */
    bicycleKick: './characters/animations/bicycle-kick.fbx',
    stunned: './characters/animations/trip.fbx',
    standUp: './characters/animations/stand-up.fbx',
    keeperIdle: './characters/animations/keeper-idle.fbx',
    keeperCatch: './characters/animations/keeper-catch.fbx',
    keeperBlock: './characters/animations/keeper-block.fbx',
    keeperScoop: './characters/animations/keeper-scoop.fbx',
    keeperThrow: './characters/animations/keeper-throw.fbx',
    keeperDropKick: './characters/animations/keeper-drop-kick.fbx',
    /** The goalkeeper waves and directs teammates while the ball is far away. */
    keeperDirecting: './characters/animations/keeper-directing.fbx',
    /** The goalkeeper's disappointment when the other team scores. */
    keeperMiss: './characters/animations/keeper-miss.fbx',
    /** The goalkeeper throws themselves to their own left. */
    diveLeft: './characters/animations/dive-left.fbx',
    /** The goalkeeper throws themselves to their own right. */
    diveRight: './characters/animations/dive-right.fbx',
    /** Goal-scorer celebration dances. One is picked at random when someone scores. */
    celebrateBreakdance: './characters/animations/celebrate-breakdance.fbx',
    celebrateSnake: './characters/animations/celebrate-snake.fbx',
    celebrateGangnam: './characters/animations/celebrate-gangnam.fbx',
    celebrateMacarena: './characters/animations/celebrate-macarena.fbx',
    /** Teammate victory poses played while the goal scorer dances. */
    victory1: './characters/animations/victory-1.fbx',
    victory2: './characters/animations/victory-2.fbx',
  },

  /**
   * Where in a clip the head or foot meets the ball, in seconds. Measured from the clips,
   * so that the movement can be started at the moment the ball leaves.
   */
  contactTimes: {
    header: 1.0,
    header2: 0.35,
    bicycleKick: 0.85,
  },

  /** The bone that carries the whole body. Its sideways travel is removed from the animations. */
  rootBone: 'mixamorigHips',
} as const;

export type AnimationName = keyof typeof characterAnimations.files;

/** The invisible body that the physics uses for a player. The feet are at the bottom. */
export const playerBody = {
  radius: 0.45,
  height: 1.8,
  mass: 70,
} as const;
