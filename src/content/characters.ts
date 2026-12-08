/**
 * The player character: where its files are and how its body is shaped.
 * Paths are relative to the page, so the game also works when it is shared in a subfolder.
 */
export const character = {
  /** The model with skeleton and textures. */
  model: './characters/ty/model.fbx',

  /** One animation file per movement. */
  animations: {
    idle: './characters/animations/idle.fbx',
    jog: './characters/animations/jog.fbx',
    jogBackward: './characters/animations/jog-backward.fbx',
    jogLeft: './characters/animations/jog-left.fbx',
    jogRight: './characters/animations/jog-right.fbx',
    pass: './characters/animations/pass.fbx',
    shoot: './characters/animations/shoot.fbx',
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
    /** The goalkeeper's disappointment when the other team scores. */
    keeperMiss: './characters/animations/keeper-miss.fbx',
    /** The goalkeeper throws themselves to their own left. */
    diveLeft: './characters/animations/dive-left.fbx',
    /** The goalkeeper throws themselves to their own right. */
    diveRight: './characters/animations/dive-right.fbx',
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

  /** How tall the character stands on the pitch, in meters. */
  height: 1.8,

  /** Parts of the model whose name contains one of these get the team's color. */
  teamColoredParts: ['UpperBody'],

  /** The bone that carries the whole body. Its sideways travel is removed from the animations. */
  rootBone: 'mixamorigHips',
} as const;

export type AnimationName = keyof typeof character.animations;

/** The invisible body that the physics uses for a player. The feet are at the bottom. */
export const playerBody = {
  radius: 0.45,
  height: 1.8,
  mass: 70,
} as const;
