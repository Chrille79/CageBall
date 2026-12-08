/** The words the players see during a match. Change them here, not in the code. */
export const matchTexts = {
  /** Shown in the middle of the screen after a goal. */
  goal: 'MÅL!',
  halfTime: 'HALVTID',
  fullTime: 'SLUT!',
  /** Shown under the final whistle. `{team}` becomes the winner's name. */
  winner: '{team} vann!',
  draw: 'Oavgjort!',
  /** Next to the clock. */
  firstHalf: '1:a halvlek',
  secondHalf: '2:a halvlek',
  playAgain: 'Tryck Y på handkontrollen eller R för ny match',
} as const;
