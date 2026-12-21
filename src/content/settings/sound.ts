import { defineSettings, type NumberSettingDef } from '../../core/settings/Settings';

const volume = (label: string, what: string, start = 1): NumberSettingDef => ({
  label,
  description: `Hur högt ${what} låter. 0 = tyst, 1 = som ljudfilen, 2 = dubbelt så högt.`,
  min: 0,
  max: 2,
  default: start,
});

const pitch = (label: string, what: string, start = 1): NumberSettingDef => ({
  label,
  description: `Hur ljust eller mörkt ${what} låter. Under 1 = mörkare och långsammare, över 1 = ljusare och snabbare.`,
  min: 0.5,
  max: 2,
  default: start,
});

/** Sound in general. */
export const soundSettings = defineSettings('sound', 'Ljud', {
  masterVolume: {
    label: 'Volym',
    description: 'Hur högt alla ljud i spelet låter. 0 = helt tyst.',
    min: 0,
    max: 1,
    default: 0.8,
  },
  pitchVariation: {
    label: 'Variation',
    description:
      'Hur mycket varje ljud ändras lite slumpmässigt varje gång det spelas, så att det inte låter som en maskin. 0 = alltid exakt likadant.',
    min: 0,
    max: 0.3,
    default: 0.06,
  },
  hardShotFrom: {
    label: 'Hårt skott från',
    description:
      'Hur mycket ett skott måste vara laddat för att låta som ett hårt skott. 0 = alla skott låter hårt, 1 = bara helt laddade.',
    min: 0,
    max: 1,
    default: 0.6,
  },
  softestBounce: {
    label: 'Tystaste studs',
    description:
      'Studsar som är svagare än så här hörs inte, så att en boll som rullar inte smattrar. 0 = alla studsar hörs, 1 = bara de allra hårdaste.',
    min: 0,
    max: 1,
    default: 0.1,
  },
  finalWhistleGap: {
    label: 'Slutsignal, paus',
    description: 'Hur lång pausen är mellan de tre signalerna i slutsignalen, i sekunder.',
    min: 0.1,
    max: 1.5,
    default: 0.4,
  },
});

/** Background music during the lobby and the match. */
export const musicSettings = defineSettings('music', 'Musik', {
  volume: {
    label: 'Volym',
    description: 'Hur högt bakgrundsmusiken spelar. 0 = helt av, 1 = full volym.',
    min: 0,
    max: 1,
    default: 0.35,
    step: 0.05,
  },
  goalDuck: {
    label: 'Dämpning vid mål',
    description:
      'Hur mycket musiken sänks vid mål, repris och slutsignal så att jubel och pipor hörs tydligt. 0 = oförändrad, 1 = helt tyst.',
    min: 0,
    max: 1,
    default: 0.7,
    step: 0.05,
  },
  lobbyVolume: {
    label: 'Volym i lagvalet',
    description:
      'Hur starkt musiken spelar medan man väljer lag, jämfört med under matchen. 0 = tyst i lagvalet, 1 = lika högt som i matchen.',
    min: 0,
    max: 1,
    default: 0.55,
    step: 0.05,
  },
  fadeTime: {
    label: 'Mjuk övergång',
    description: 'Hur många sekunder det tar för musiken att tonas upp och ner vid mål och avspark.',
    min: 0.1,
    max: 3,
    default: 0.6,
    step: 0.05,
  },
});

/** Stadium crowd ambience, goal roars, applause and spontaneous chants. */
export const crowdSettings = defineSettings('crowd', 'Publik', {
  ambienceVolume: {
    label: 'Publiksus',
    description:
      'Hur högt det ständiga publiksuset från läktarna låter under matchen. 0 = helt av, 1 = full volym.',
    min: 0,
    max: 1,
    default: 0.35,
    step: 0.05,
  },
  reactionsVolume: {
    label: 'Publikreaktioner',
    description:
      'Hur högt målvrål, applåder och ramsor från läktarna låter. 0 = helt av, 1 = full volym.',
    min: 0,
    max: 1,
    default: 0.75,
    step: 0.05,
  },
  chants: {
    label: 'Läktarramsor',
    description:
      'Hur ofta publiken drar igång spontana ramsor under matchen. 0 = aldrig, 1 = ofta.',
    min: 0,
    max: 1,
    default: 0.6,
    step: 0.05,
  },
  lobbyVolume: {
    label: 'Sus i lagvalet',
    description:
      'Hur starkt arenan hörs medan man väljer lag, jämfört med under matchen. 0 = tyst, 1 = lika högt som i matchen.',
    min: 0,
    max: 1,
    default: 0.3,
    step: 0.05,
  },
  fadeTime: {
    label: 'Mjuk övergång',
    description: 'Hur många sekunder det tar för publiksuset att tonas upp och ner mellan lägen.',
    min: 0.1,
    max: 3,
    default: 0.8,
    step: 0.05,
  },
});

/** How loud each sound is. */
export const soundVolumeSettings = defineSettings('soundVolume', 'Ljud – volym', {
  shot: volume('Skott', 'ett skott'),
  hardShot: volume('Hårt skott', 'ett hårt, laddat skott'),
  pass: volume('Pass', 'en passning', 0.7),
  header: volume('Nick', 'en nick', 0.8),
  bicycleKick: volume('Cykelspark', 'en cykelspark'),
  save: volume('Räddning', 'en målvaktsräddning'),
  tackle: volume('Tackling', 'när någon blir tacklad omkull', 0.8),
  bounce: volume('Studs', 'bollen när den studsar mot plan, sarg och mål', 0.6),
  energyField: volume('Energifältet', 'bollen när den träffar energifältet', 0.8),
  goal: volume('Mål', 'ett mål'),
  whistle: volume('Visselpipa', 'domarens visselpipa', 0.6),
});

/** How bright or dark each sound is. Several events share a sound file and sound different through this. */
export const soundPitchSettings = defineSettings('soundPitch', 'Ljud – tonhöjd', {
  shot: pitch('Skott', 'ett skott'),
  hardShot: pitch('Hårt skott', 'ett hårt, laddat skott'),
  pass: pitch('Pass', 'en passning'),
  header: pitch('Nick', 'en nick', 1.15),
  bicycleKick: pitch('Cykelspark', 'en cykelspark', 0.9),
  save: pitch('Räddning', 'en målvaktsräddning'),
  tackle: pitch('Tackling', 'när någon blir tacklad omkull'),
  bounce: pitch('Studs', 'bollen när den studsar mot plan, sarg och mål'),
  energyField: pitch('Energifältet', 'bollen när den träffar energifältet'),
  goal: pitch('Mål', 'ett mål'),
  whistle: pitch('Visselpipa', 'domarens visselpipa'),
});
