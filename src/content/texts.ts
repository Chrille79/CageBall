/** The words the players see during a match. Change them here, not in the code. */
export const matchTexts = {
  /** Shown in the middle of the screen after a goal. */
  goal: 'MÅL!',
  /** Shown for a moment when a goalkeeper stops a shot. */
  save: 'RÄDDNING!',
  halfTime: 'HALVTID',
  fullTime: 'SLUT!',
  /** Shown under the final whistle. `{team}` becomes the winner's name. */
  winner: '{team} vann!',
  draw: 'Oavgjort!',
  /** Next to the clock. */
  firstHalf: '1:a halvlek',
  secondHalf: '2:a halvlek',
  playAgain: 'Tryck Y på handkontrollen eller R för ny match',
  /** On the sign that sweeps over the screen before and after a replay, and in the corner during it. */
  replay: 'REPRIS',
  /** Under the word in the corner during a replay. */
  skipReplay: 'Y eller R: hoppa över',
} as const;

/** The words on the screen where people pick teams. */
export const lobbyTexts = {
  title: 'VÄLJ LAG',
  undecided: 'Väljer…',
  keyboard: 'Tangentbord',
  /** `{number}` becomes the gamepad's number. */
  gamepad: 'Handkontroll {number}',
  /** In front of each person's name. `{number}` becomes 1, 2, 3 or 4. */
  person: 'Spelare {number}',
  empty: 'Datorn styr',
  howToJoin: 'Gå med: A på handkontrollen eller J på tangentbordet',
  howToPick: 'Välj lag: vänster eller höger · Lämna: B eller K',
  howToStart: 'Starta matchen: Y på handkontrollen eller R',
  nobodyYet: 'Ingen har gått med än. Tryck Y eller R för en match där datorn spelar mot sig själv',
  pickFirst: 'Alla måste välja lag innan matchen kan starta',
} as const;

/** The words on the loading screen. The very first one is in index.html, since it shows before any code runs. */
export const loadingTexts = {
  /** `{percent}` becomes how much has loaded, 0 to 100. */
  loading: 'Laddar figurer och ljud … {percent} %',
  /** Everything has arrived, and the first picture is being drawn. */
  starting: 'Bygger arenan …',
  failed: 'Spelet kunde inte starta. Ladda om sidan och försök igen.',
} as const;
