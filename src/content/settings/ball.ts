import { defineSettings } from '../../core/settings/Settings';

/**
 * Everything that decides how the ball feels. Starting values come from the Unity prototype.
 * The physics engine is a different one here, so they need tuning again.
 */
export const ballSettings = defineSettings('ball', 'Boll', {
  radius: {
    label: 'Radie',
    description:
      'Bollens radie i meter. En riktig fotboll är ungefär 0,11. Större boll är lättare att se och träffa.',
    min: 0.1,
    max: 1,
    default: 0.3,
  },
  mass: {
    label: 'Vikt',
    description: 'Bollens vikt i kilo. Tyngre boll knuffas inte undan lika lätt av spelare.',
    min: 0.1,
    max: 2,
    default: 0.45,
  },
  bounciness: {
    label: 'Studs',
    description:
      'Hur mycket bollen studsar. 0 = ingen studs alls, 1 = studsar lika högt varje gång.',
    min: 0,
    max: 1,
    default: 0.75,
  },
  friction: {
    label: 'Friktion',
    description:
      'Hur mycket gräset och väggarna bromsar bollen när den glider mot dem. 0 = som is, 1 = bromsar hårt.',
    min: 0,
    max: 1,
    default: 0.35,
  },
  airDrag: {
    label: 'Luftmotstånd',
    description: 'Hur mycket luften bromsar bollen. Högre värde = bollen tappar fart snabbare.',
    min: 0,
    max: 2,
    default: 0.15,
  },
  spinDrag: {
    label: 'Snurrbroms',
    description: 'Hur snabbt bollen slutar snurra. Högre värde = bollen slutar rulla tidigare.',
    min: 0,
    max: 5,
    default: 0.4,
  },
  gravityScale: {
    label: 'Tyngd',
    description:
      'Hur hårt bollen dras mot marken. 1 = vanlig tyngdkraft. Högre värde = snabbare och mer arkadkänsla.',
    min: 0.5,
    max: 4,
    default: 1.6,
  },
  maxSpeed: {
    label: 'Högsta fart',
    description:
      'Bollens högsta fart i meter per sekund. Bollen kan aldrig gå fortare än så här.',
    min: 10,
    max: 100,
    default: 45,
    step: 1,
  },
  netSpeedKept: {
    label: 'Fart kvar i nätet',
    description:
      'Hur mycket fart bollen har kvar när den går i mål. 0 = nätet stoppar bollen helt, 1 = bollen studsar ut igen som från en vägg.',
    min: 0,
    max: 1,
    default: 0.15,
  },
  minBounceSpeed: {
    label: 'Minsta studs som räknas',
    description:
      'Hur hård en träff måste vara för att räknas som en studs. Stoppar ljud och effekter från att spelas när bollen bara rullar.',
    min: 0,
    max: 10,
    default: 2,
    step: 0.1,
  },
  fullStrengthSpeed: {
    label: 'Träff med full styrka',
    description:
      'Hur hård en träff måste vara för att ge full styrka (1,0) på ljud och effekter.',
    min: 5,
    max: 100,
    default: 30,
    step: 1,
  },
});

/** Values for the test kick that stands in for players until roadmap step 4. */
export const testKickSettings = defineSettings('testKick', 'Testspark', {
  speed: {
    label: 'Sparkens fart',
    description:
      'Hur hårt testsparken (mellanslag eller A på handkontrollen) skickar iväg bollen, i meter per sekund.',
    min: 2,
    max: 60,
    default: 24,
    step: 1,
  },
  lift: {
    label: 'Sparkens höjd',
    description:
      'Hur mycket uppåt testsparken går. 0 = längs marken, 1 = lika mycket uppåt som framåt.',
    min: 0,
    max: 1.5,
    default: 0.4,
    step: 0.05,
  },
});
