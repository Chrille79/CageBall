/** The words the players see during a match. Change them here, not in the code. */
export const matchTexts = {
  /** Shown in the middle of the screen after a goal. */
  goal: 'MÅL!',
  /** Shown briefly when the 3-2-1 kickoff countdown finishes. */
  countdownGo: 'KÖR!',
  /** Shown for a moment when a goalkeeper stops a shot. */
  save: 'RÄDDNING!',
  halfTime: 'HALVTID',
  goldenGoal: 'GOLDEN GOAL!',
  goldenGoalHint: 'Nästa mål vinner!',
  goldenGoalBadge: 'GG',
  fullTime: 'SLUT!',
  /** Shown under the final whistle. `{team}` becomes the winner's name. */
  winner: '{team} vann!',
  winnerGoldenGoal: '{team} avgjorde på Golden Goal!',
  draw: 'Oavgjort!',
  /** Next to the clock. */
  firstHalf: '1:a halvlek',
  secondHalf: '2:a halvlek',
  playAgain: 'Tryck Y, Enter eller klicka för ny match',
  tapPlayAgain: 'Tryck här för ny match',
  playAgainButton: 'Välj lag / Ny match',
  statsShots: 'Skott',
  statsSaves: 'Räddningar',
  statsTackles: 'Tacklingar',
  statsPasses: 'Passningar',
  statsWallBounces: 'Burstudsar',
  mvpLabel: 'Matchens lirare',
  mvpGoals: '{n} mål',
  mvpSaves: '{n} räddningar',
  mvpShots: '{n} skott',
  mvpTackles: '{n} tacklingar',
  /** On the sign that sweeps over the screen before and after a replay, and in the corner during it. */
  replay: 'REPRIS',
  /** Under the word in the corner during a replay. */
  skipReplay: 'Y, R eller tryck: hoppa över',
} as const;

/** The words on the screen where people pick teams. */
export const lobbyTexts = {
  title: 'VÄLJ LAG',
  undecided: 'Väljer…',
  keyboard: 'Tangentbord',
  touch: 'Pekskärm',
  /** `{number}` becomes the gamepad's number. */
  gamepad: 'Handkontroll {number}',
  /** In front of each person's name. `{number}` becomes 1, 2, 3 or 4. */
  person: 'Spelare {number}',
  empty: 'Datorn styr',
  tapToPick: 'Klicka eller tryck på ett lag för att gå med',
  startMatch: 'Starta match',
  startAiMatch: 'Kör datormatch',
  howToJoin: 'Gå med: klicka på ett lag, tryck A på handkontroll eller Mellanslag',
  howToPick: 'Välj lag: vänster eller höger · Lämna: B eller Esc',
  howToStart: 'Starta matchen: knappen nedan, Enter, R eller Y på handkontroll',
  nobodyYet: 'Ingen har gått med än. Starta för en match där datorn spelar mot sig själv',
  pickFirst: 'Alla måste välja lag innan matchen kan starta',
  difficultyLabel: 'Datorns nivå',
  difficultyEasy: 'Lätt',
  difficultyMedium: 'Lagom',
  difficultyHard: 'Svår',
  difficultyCustom: 'Anpassad',
  difficultyHint: 'LB/RB eller Q/E',
} as const;

/** Labels on the touch controls shown on phones and tablets. */
export const touchTexts = {
  pass: 'PASSA',
  loft: 'LYFT',
  shoot: 'SKJUT',
  tackle: 'TACKLA',
  dive: 'KASTA',
  switchPlayer: 'BYT',
  header: 'NICKA',
  headPass: 'NICKPASS',
  bicycle: 'CYKEL',
  camera: 'Kamera',
  teams: 'Lag',
} as const;

/** The words on the pause overlay shown when the match is paused. */
export const pauseTexts = {
  title: 'PAUS',
  button: 'Paus',
  resume: 'Fortsätt',
  restart: 'Starta om match',
  teams: 'Byt lag',
  graphicsPrefix: 'Grafik',
  settings: 'Inställningar',
  help: 'Välj: spak eller pilar · Bekräfta: A / Enter · Fortsätt: B / Esc / Menu',
} as const;

/** Labels for the quick graphics quality presets. */
export const graphicsTexts = {
  label: 'Grafik',
  low: 'Låg',
  medium: 'Medium',
  high: 'Hög',
  custom: 'Anpassad',
  auto: 'Auto',
  /** `{quality}` is Låg/Medium/Hög, `{backend}` is WebGPU/WebGL. */
  detected: 'Auto: {quality} ({backend})',
} as const;

/** Short labels for the live keyboard guide shown at the bottom during keyboard play. */
export const keyHintTexts = {
  moveKey: 'WASD / Pilar',
  move: 'Spring',
  sprintKey: 'Skift',
  sprint: 'Sprint',
  actionKey: 'Mellanslag',
  shoot: 'Skjut (håll = sikta)',
  tackle: 'Tackla',
  dive: 'Kasta sig',
  passKey: 'E / X',
  pass: 'Passa (håll = sikta)',
  switchPlayer: 'Byt spelare',
  loftKey: 'F / C',
  loft: 'Lyftpass',
  header: 'Nicka',
  headPass: 'Nickpass',
  bicycleKey: 'L',
  bicycle: 'Cykelspark',
} as const;

/** The words on the loading screen. The very first one is in index.html, since it shows before any code runs. */
export const loadingTexts = {
  /** `{percent}` becomes how much has loaded, 0 to 100. */
  loading: 'Laddar figurer och ljud … {percent} %',
  /** Everything has arrived, and the first picture is being drawn. */
  starting: 'Bygger arenan …',
  failed: 'Spelet kunde inte starta. Ladda om sidan och försök igen.',
} as const;
