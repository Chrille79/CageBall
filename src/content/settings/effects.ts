import { defineSettings, type NumberSettingDef } from '../../core/settings/Settings';

/** How much one kind of event shakes the camera. */
function shakeFrom(label: string, what: string, initial: number): NumberSettingDef {
  return {
    label,
    description: `Hur mycket kameran skakar vid ${what}. 0 = inget skak, 1 = så mycket som det går.`,
    min: 0,
    max: 1,
    default: initial,
    step: 0.05,
  };
}

/** How the camera shakes when something big happens. */
export const cameraShakeSettings = defineSettings('cameraShake', 'Kameraskak', {
  strength: {
    label: 'Skakets styrka',
    description:
      'Ratten för allt kameraskak på en gång. 0 = kameran skakar aldrig, 1 = normalt, 2 = dubbelt så mycket.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.05,
  },
  distance: {
    label: 'Skakets avstånd',
    description: 'Hur långt kameran flyttar sig när den skakar som mest, i meter.',
    min: 0,
    max: 1.5,
    default: 0.35,
    step: 0.05,
  },
  roll: {
    label: 'Skakets lutning',
    description: 'Hur mycket bilden lutar åt sidan när kameran skakar som mest, i grader.',
    min: 0,
    max: 10,
    default: 1.5,
    step: 0.1,
  },
  speed: {
    label: 'Skakets fart',
    description: 'Hur snabbt kameran skakar fram och tillbaka. Lågt = gungigt, högt = darrigt.',
    min: 1,
    max: 40,
    default: 14,
    step: 0.5,
  },
  fadeTime: {
    label: 'Skakets längd',
    description: 'Hur många sekunder det tar för det hårdaste skaket att lugna sig helt.',
    min: 0.1,
    max: 3,
    default: 0.7,
    step: 0.05,
  },
  hardShot: shakeFrom('Skak vid skott', 'ett laddat skott. Ju mer laddat, desto mer skak', 0.3),
  tackle: shakeFrom('Skak vid tackling', 'en tackling som fäller någon', 0.35),
  save: shakeFrom('Skak vid räddning', 'en målvaktsräddning', 0.3),
  energyField: shakeFrom('Skak vid energifältet', 'en hård träff i energifältet', 0.25),
  goal: shakeFrom('Skak vid mål', 'ett mål', 0.75),
});

/** What happens on screen when someone scores. */
export const goalCelebrationSettings = defineSettings('goalCelebration', 'Målfirande', {
  flash: {
    label: 'Målblixt',
    description:
      'Hur mycket ljusare hela bilden blir i en blixt när det blir mål. 0 = ingen blixt, 1 = dubbelt så ljust.',
    min: 0,
    max: 3,
    default: 0.8,
    step: 0.05,
  },
  flashGlow: {
    label: 'Målblixtens sken',
    description: 'Hur mycket extra sken (bloom) det blir runt allt som lyser när det blir mål.',
    min: 0,
    max: 5,
    default: 1.5,
    step: 0.1,
  },
  flashFadeTime: {
    label: 'Målblixtens längd',
    description: 'Hur många sekunder det tar för målblixten att tona bort.',
    min: 0.1,
    max: 3,
    default: 0.9,
    step: 0.05,
  },
  slowMotionSpeed: {
    label: 'Slowmotion, fart',
    description:
      'Hur fort spelet går i slowmotion direkt efter ett mål. 1 = ingen slowmotion, 0,25 = en fjärdedel av vanlig fart.',
    min: 0.05,
    max: 1,
    default: 0.3,
    step: 0.05,
  },
  slowMotionTime: {
    label: 'Slowmotion, längd',
    description: 'Hur många sekunder spelet går som långsammast efter ett mål.',
    min: 0,
    max: 3,
    default: 0.7,
    step: 0.05,
  },
  slowMotionRecover: {
    label: 'Slowmotion, uppvarvning',
    description: 'Hur många sekunder det tar för spelet att komma upp i vanlig fart igen efter slowmotion.',
    min: 0,
    max: 2,
    default: 0.5,
    step: 0.05,
  },
  closeUp: {
    label: 'Närbild på målskytten',
    description:
      'Om kameran sveper in i närbild på målskytten medan hen dansar. 1 = på, 0 = av.',
    min: 0,
    max: 1,
    default: 1,
    step: 1,
  },
  closeUpDistance: {
    label: 'Närbildens avstånd',
    description: 'Hur nära kameran sveper in mot målskytten under målfirandet, i meter.',
    min: 2,
    max: 8,
    default: 3.8,
    step: 0.2,
  },
});

/** How much one kind of event rumbles a gamepad. */
function rumbleFrom(label: string, what: string, initial: number): NumberSettingDef {
  return {
    label,
    description: `Hur mycket handkontrollen skakar vid ${what}. 0 = inget skak, 1 = fullt skak.`,
    min: 0,
    max: 1,
    default: initial,
    step: 0.05,
  };
}

/** How the gamepads vibrate when you kick, tackle, save or score. */
export const rumbleSettings = defineSettings('rumble', 'Handkontroll – skak', {
  strength: {
    label: 'Skakets styrka',
    description:
      'Ratten för hur mycket handkontrollerna skakar. 0 = helt av, 1 = normalt, 2 = dubbelt så starkt.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.05,
  },
  shot: rumbleFrom('Skak vid skott', 'ditt skott. Laddade skott och cykelsparkar skakar mer', 0.55),
  pass: rumbleFrom('Skak vid pass', 'din passning eller nick', 0.2),
  tackle: rumbleFrom('Skak vid tackling', 'en tackling som fäller dig eller din motståndare', 0.7),
  save: rumbleFrom('Skak vid räddning', 'en målvaktsräddning', 0.5),
  energyField: rumbleFrom('Skak vid energifältet', 'en hård träff i energifältet', 0.45),
  goal: rumbleFrom('Skak vid mål', 'ett mål', 1),
});

/** The glowing ribbon that trails behind a fast or hard-kicked ball. */
export const ballTrailSettings = defineSettings('ballTrail', 'Bollspår', {
  glow: {
    label: 'Sken',
    description:
      'Hur starkt bollspåret lyser. 0 = inget spår alls, högre = kraftigare glöd.',
    min: 0,
    max: 4,
    default: 1.8,
    step: 0.05,
  },
  length: {
    label: 'Längd',
    description:
      'Hur många sekunder spåret ligger kvar bakom bollen. Längre tid ger en längre svans.',
    min: 0.05,
    max: 1.5,
    default: 0.35,
    step: 0.05,
  },
  width: {
    label: 'Bredd',
    description:
      'Hur brett spåret är jämfört med bollen. 1 = lika brett som bollen.',
    min: 0.2,
    max: 2,
    default: 0.95,
    step: 0.05,
  },
  minSpeed: {
    label: 'Fart där spåret börjar',
    description:
      'Hur fort bollen måste gå (i meter per sekund) innan spåret börjar synas.',
    min: 0,
    max: 30,
    default: 10,
    step: 0.5,
  },
  fullSpeed: {
    label: 'Fart för fullt spår',
    description:
      'Vid vilken fart (i meter per sekund) spåret lyser med full styrka.',
    min: 10,
    max: 50,
    default: 28,
    step: 1,
  },
  chargedBoost: {
    label: 'Extra glöd vid hårt skott',
    description:
      'Hur mycket extra eldigt spåret blir vid laddade skott och cykelsparkar. 0 = ingen extra glöd.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.05,
  },
});

/** Sparks, turf dust and the big explosion out of the goal when someone scores. */
export const particleSettings = defineSettings('particles', 'Partiklar och målexplosion', {
  strength: {
    label: 'Partiklarnas styrka',
    description:
      'Huvudratten för alla gnistor och partiklar. 0 = helt av, 1 = normalt, 2 = dubbelt så mycket.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.05,
  },
  glow: {
    label: 'Gnistornas sken',
    description: 'Hur starkt gnistor och målexplosionen lyser i mörkret.',
    min: 0.2,
    max: 4,
    default: 1.8,
    step: 0.1,
  },
  goalExplosionSize: {
    label: 'Målexplosionens storlek',
    description:
      'Hur stor och kraftfull explosionen och tryckvågsringen ur målet blir vid mål. 0 = ingen målexplosion.',
    min: 0,
    max: 2.5,
    default: 1.2,
    step: 0.1,
  },
  goalPush: {
    label: 'Tryckvåg vid mål',
    description:
      'Hur hårt spelare nära målet knuffas bakåt av målexplosionen, i meter per sekund. 0 = ingen knuff.',
    min: 0,
    max: 25,
    default: 11,
    step: 0.5,
  },
  sparks: {
    label: 'Gnistor vid träffar',
    description:
      'Hur mycket gnistor det blir vid hårda skott, tacklingar, räddningar och bollträffar i energifältet.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.05,
  },
  turfDust: {
    label: 'Grässtänk vid sprint',
    description: 'Hur tydliga små gräs- och dammpuffar som sparkas upp när spelare sprintar eller kastar sig.',
    min: 0,
    max: 2,
    default: 0.7,
    step: 0.05,
  },
});
