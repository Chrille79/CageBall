/**
 * Who can collide with whom. The physics engine packs this into one number:
 * the upper half says what a body is, the lower half says what it collides with.
 */
const BALL = 0x0002;
const PLAYER = 0x0004;
const EVERYTHING = 0xffff;

const groups = (isA: number, collidesWith: number): number => ((isA << 16) | collidesWith) >>> 0;

export const BALL_COLLISION_GROUPS = groups(BALL, EVERYTHING);

/** A player who can be hit by the ball. */
export const PLAYER_COLLISION_GROUPS = groups(PLAYER, EVERYTHING);

/** A player with the ball at their feet: the ball passes through instead of being pushed away. */
export const PLAYER_WITH_BALL_COLLISION_GROUPS = groups(PLAYER, EVERYTHING & ~BALL);
