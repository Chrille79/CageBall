/** The two sides in a match. */
export const Team = {
  Home: 0,
  Away: 1,
} as const;

export type Team = (typeof Team)[keyof typeof Team];
