import { defineSettings } from '../../core/settings/Settings';

/** The rules of a match that are worth tuning. */
export const matchSettings = defineSettings('match', 'Match', {
  matchLength: {
    label: 'Matchlängd',
    description:
      'Hur lång en hel match är, i minuter. Matchen delas i två lika långa halvlekar. Klockan står still medan ett mål firas.',
    min: 0.5,
    max: 20,
    default: 4,
    step: 0.5,
  },
  halfTimePause: {
    label: 'Halvtidspaus',
    description: 'Hur lång pausen mellan halvlekarna är, i sekunder.',
    min: 0,
    max: 15,
    default: 3,
    step: 0.5,
  },
  kickoffDelay: {
    label: 'Paus efter mål',
    description:
      'Hur länge spelet fortsätter efter ett mål innan alla ställs upp för avspark igen, i sekunder. Tid för måldans och effekter.',
    min: 0,
    max: 10,
    default: 3.5,
    step: 0.1,
  },
  goldenGoal: {
    label: 'Golden Goal vid oavgjort',
    description:
      'Om matchen går till övertid när det är oavgjort efter full tid. 1 = ja, nästa mål vinner direkt. 0 = nej, matchen kan sluta oavgjort.',
    min: 0,
    max: 1,
    default: 1,
    step: 1,
  },
  countdownStep: {
    label: 'Avsparksnedräkning',
    description:
      'Hur många sekunder varje siffra i 3–2–1-nedräkningen visas vid avspark. 0 = ingen nedräkning, spelet startar direkt.',
    min: 0,
    max: 1.5,
    default: 0.65,
    step: 0.05,
  },
});

/** How the computer-steered players think. Starting values come from the Unity prototype. */
export const aiSettings = defineSettings('ai', 'Datorspelare', {
  reactionTime: {
    label: 'Reaktionstid',
    description:
      'Hur ofta datorn bestämmer sig på nytt, i sekunder. Högre = långsammare reaktioner och lättare motstånd.',
    min: 0.02,
    max: 1,
    default: 0.15,
  },
  shootDistance: {
    label: 'Skjuter inom',
    description: 'Datorn skjuter när den är närmare målet än så här, i meter.',
    min: 2,
    max: 40,
    default: 11,
    step: 0.5,
  },
  shotChargeChance: {
    label: 'Datorn laddar skott',
    description:
      'Hur ofta datorn håller in skottet för ett hårdare skott. 0 = aldrig, 1 = alltid. Ju längre från mål, desto hårdare laddar den. Medan den laddar står den still med bollen och kan bli tacklad.',
    min: 0,
    max: 1,
    default: 0.6,
  },
  crossChance: {
    label: 'Datorn slår inlägg',
    description:
      'Hur ofta datorn letar efter en lyftpassning när den får bollen: ett inlägg till en lagkamrat nära mål, eller över motståndarna när ingen passning längs marken går fram. 0 = aldrig, 1 = varje gång.',
    min: 0,
    max: 1,
    default: 0.35,
  },
  bicycleKickChance: {
    label: 'Datorn tar cykelspark',
    description:
      'Hur ofta datorn försöker med cykelspark när en hög boll kommer nära mål. 0 = aldrig, 1 = varje gång det går. Annars nickar den.',
    min: 0,
    max: 1,
    default: 0.35,
  },
  shotSpread: {
    label: 'Spridning på skotten',
    description:
      'Hur mycket skotten sprids över målets bredd. 0 = alltid mitt i mål, 1 = hela vägen ut till stolparna.',
    min: 0,
    max: 1,
    default: 0.8,
  },
  pressureDistance: {
    label: 'Passar när någon är nära',
    description:
      'Datorn letar efter en passning när en motståndare är närmare än så här, i meter. Högre = passar oftare.',
    min: 0.5,
    max: 15,
    default: 4.5,
    step: 0.1,
  },
  passMinDistance: {
    label: 'Kortaste passning',
    description: 'Datorn passar aldrig till en lagkamrat som står närmare än så här, i meter.',
    min: 0,
    max: 15,
    default: 3,
    step: 0.1,
  },
  tackleRange: {
    label: 'Tacklar inom',
    description: 'Datorn tacklar när motståndaren med bollen är närmare än så här, i meter.',
    min: 0.5,
    max: 6,
    default: 2.2,
    step: 0.1,
  },
  ballLeadTime: {
    label: 'Siktar framför bollen',
    description:
      'Hur långt fram i tiden datorn siktar när den jagar en rullande boll, i sekunder. Högre = springer mer dit bollen är på väg.',
    min: 0,
    max: 1,
    default: 0.3,
  },
  formationBallPull: {
    label: 'Laget följer bollen',
    description:
      'Hur högt hela laget kliver med bollen i anfall och hemåt i försvar. 0 = håller sig nära startplatsen, 1 = följer med hela vägen.',
    min: 0,
    max: 1,
    default: 0.55,
  },
  roleDiscipline: {
    label: 'Håller sin position',
    description:
      'Hur mycket spelarna håller fast vid sin egen roll (back, mittfältare, anfallare) och sin del av planen. 0 = alla byter fritt, 1 = håller sig hårt till sin position.',
    min: 0,
    max: 1,
    default: 0.55,
    step: 0.05,
  },
  teammateSpacing: {
    label: 'Avstånd mellan spelare',
    description:
      'Hur långt ifrån bollen och varandra lagkamraterna utan boll försöker hålla sig, i meter. Högre = mer utspritt lag och mindre knattefotboll.',
    min: 2,
    max: 15,
    default: 8,
    step: 0.5,
  },
  attackPush: {
    label: 'Flyttar fram i anfall',
    description:
      'Hur långt framför bollhållaren den främsta lagkamraten löper i anfall, i meter. Högre = mer tryck mot mål.',
    min: 0,
    max: 15,
    default: 8,
    step: 0.5,
  },
  attackWidth: {
    label: 'Anfallsbredd',
    description:
      'Hur brett lagkamraterna sprider ut sig åt kanterna i anfall för att bli spelbara, i meter.',
    min: 1,
    max: 14,
    default: 8.5,
    step: 0.5,
  },
  keeperDistance: {
    label: 'Målvaktens plats',
    description: 'Hur långt framför mållinjen målvakten står, i meter.',
    min: 0.5,
    max: 8,
    default: 1.8,
    step: 0.1,
  },
  keeperRushDistance: {
    label: 'Målvakten springer ut',
    description:
      'Målvakten springer ut och tar en lös boll som är närmare målet än så här, i meter.',
    min: 0,
    max: 20,
    default: 6,
    step: 0.1,
  },
  keeperShotSpeed: {
    label: 'Målvakten ser ett skott',
    description:
      'En lös boll som kommer mot målet fortare än så här, i meter per sekund, räknas som ett skott som målvakten försöker rädda.',
    min: 1,
    max: 30,
    default: 8,
    step: 0.5,
  },
  keeperDiveTime: {
    label: 'Målvakten kastar sig',
    description:
      'Målvakten kastar sig när skottet är framme inom så här många sekunder. Lägre = kastar sig senare och räddar färre.',
    min: 0.05,
    max: 1.5,
    default: 0.45,
  },
  keeperMissChance: {
    label: 'Målvakten missar',
    description:
      'Hur ofta målvakten inte hinner reagera på ett skott. 0 = försöker alltid rädda, 1 = försöker aldrig.',
    min: 0,
    max: 1,
    default: 0.3,
  },
});

/** The glowing ring on the grass around the player a person steers. */
export const markerSettings = defineSettings('marker', 'Ringen runt din spelare', {
  radius: {
    label: 'Storlek',
    description: 'Hur stor ringen är, mätt från mitten ut till ytterkanten, i meter.',
    min: 0.3,
    max: 3,
    default: 0.8,
  },
  thickness: {
    label: 'Tjocklek',
    description:
      'Hur tjock ringens linje är, i meter. Samma värde som storleken ger en fylld cirkel.',
    min: 0.01,
    max: 1,
    default: 0.16,
  },
  gaps: {
    label: 'Öppningar',
    description:
      'Hur många öppningar ringen har. 0 = hel ring. Med öppningar syns det att ringen snurrar.',
    min: 0,
    max: 8,
    default: 0,
    step: 1,
  },
  gapSize: {
    label: 'Öppningarnas storlek',
    description:
      'Hur stor del av ringen som är öppningar, när den har några. 0,5 = hälften linje, hälften tomt.',
    min: 0.05,
    max: 0.9,
    default: 0.25,
  },
  height: {
    label: 'Höjd över gräset',
    description:
      'Hur högt över gräset ringen ligger, i meter. Lite över noll så att den inte flimrar mot gräset.',
    min: 0,
    max: 0.5,
    default: 0.03,
  },
  spinSpeed: {
    label: 'Snurr',
    description: 'Hur fort ringen snurrar, i grader per sekund.',
    min: 0,
    max: 720,
    default: 90,
    step: 5,
  },
  glow: {
    label: 'Lyskraft',
    description: 'Hur starkt ringen lyser. Över 1 börjar den glöda.',
    min: 0.2,
    max: 4,
    default: 2,
    step: 0.05,
  },
  popSize: {
    label: 'Storlek vid byte',
    description:
      'Hur många gånger större ringen är precis när du byter spelare. Den krymper sedan in mot spelaren, så att du ser vem du blev. 1 = ingen effekt.',
    min: 1,
    max: 8,
    default: 4,
    step: 0.1,
  },
  popTime: {
    label: 'Tid för byteseffekten',
    description: 'Hur länge ringen krymper in mot spelaren efter ett byte, i sekunder.',
    min: 0,
    max: 1.5,
    default: 0.35,
  },
  sprintBarGap: {
    label: 'Sprintmätarens avstånd',
    description:
      'Hur långt utanför ringen sprintmätaren ligger, i meter. Mätaren är bågen som krymper när du sprintar och syns bara när den inte är full.',
    min: 0,
    max: 1,
    default: 0.06,
  },
  sprintBarThickness: {
    label: 'Sprintmätarens tjocklek',
    description: 'Hur tjock sprintmätarens båge är, i meter.',
    min: 0.01,
    max: 0.5,
    default: 0.08,
  },
});

/** The arrow at the edge of the screen that points at your player when it is outside the picture. */
export const pointerSettings = defineSettings('pointer', 'Pilen mot din spelare', {
  size: {
    label: 'Storlek',
    description: 'Hur stor pilen är, som del av skärmens höjd.',
    min: 0.01,
    max: 0.2,
    default: 0.07,
  },
  edgeMargin: {
    label: 'Avstånd från kanten',
    description: 'Hur långt in från skärmens kant pilen sitter, som del av skärmens höjd.',
    min: 0,
    max: 0.3,
    default: 0.07,
  },
  showMargin: {
    label: 'Visas tidigt',
    description:
      'Hur nära kanten spelaren måste vara innan pilen visas. 0 = precis när spelaren lämnar bilden. Högre = pilen kommer redan lite innan.',
    min: -0.2,
    max: 0.2,
    default: 0.02,
  },
  targetHeight: {
    label: 'Pekar mot höjd',
    description: 'Vilken höjd på spelaren pilen pekar mot, i meter över gräset.',
    min: 0,
    max: 3,
    default: 1,
  },
  tagHeight: {
    label: 'Siffrans höjd',
    description:
      'När flera personer spelar får var och en en siffra över sin spelare. Så här högt över gräset sitter siffran, i meter.',
    min: 1,
    max: 5,
    default: 2.4,
    step: 0.05,
  },
  pulseSpeed: {
    label: 'Pulsens fart',
    description: 'Hur fort pilen pulserar. 0 = ingen puls.',
    min: 0,
    max: 10,
    default: 4,
    step: 0.1,
  },
  pulseAmount: {
    label: 'Pulsens styrka',
    description: 'Hur mycket pilen växer och krymper när den pulserar.',
    min: 0,
    max: 0.5,
    default: 0.15,
  },
});
