/** What a player is busy with right now. */
export const PlayerState = {
  /** Can move, take the ball and start actions. */
  Ready: 'ready',
  /** In the middle of a tackle lunge. */
  Tackling: 'tackling',
  /** Knocked down by a tackle and cannot do anything for a moment. */
  Stunned: 'stunned',
} as const;

export type PlayerState = (typeof PlayerState)[keyof typeof PlayerState];
