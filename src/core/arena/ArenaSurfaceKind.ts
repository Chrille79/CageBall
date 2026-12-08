/** What kind of arena surface something hit. Used to pick sounds and effects. */
export const ArenaSurfaceKind = {
  Floor: 'floor',
  Board: 'board',
  EnergyField: 'energyField',
  /** The back, sides and top of a goal, behind the goal line. */
  Goal: 'goal',
} as const;

export type ArenaSurfaceKind = (typeof ArenaSurfaceKind)[keyof typeof ArenaSurfaceKind];
