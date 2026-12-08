/** Which goal something is in. East is the goal at positive X, West the one at negative X. */
export const GoalSide = {
  None: 'none',
  East: 'east',
  West: 'west',
} as const;

export type GoalSide = (typeof GoalSide)[keyof typeof GoalSide];
