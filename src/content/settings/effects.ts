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
});
