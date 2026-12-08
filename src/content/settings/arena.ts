import { defineSettings } from '../../core/settings/Settings';

/** The measurements of the arena. Starting values come from the Unity prototype. */
export const arenaSettings = defineSettings('arena', 'Arena – mått', {
  pitchLength: {
    label: 'Planens längd',
    description:
      'Hur lång planen är från mål till mål, i meter. Större plan = mer springa, färre närkamper.',
    min: 10,
    max: 100,
    default: 64,
    step: 1,
  },
  pitchWidth: {
    label: 'Planens bredd',
    description: 'Hur bred planen är från sida till sida, i meter.',
    min: 8,
    max: 60,
    default: 32,
    step: 1,
  },
  boardHeight: {
    label: 'Sargens höjd',
    description: 'Hur hög sargen (den låga väggen runt planen) är, i meter.',
    min: 0.2,
    max: 5,
    default: 1.2,
    step: 0.1,
  },
  fieldHeight: {
    label: 'Energifältets höjd',
    description:
      'Hur högt upp energifältets tak sitter, i meter. Lägre tak = bollen studsar ner snabbare efter höga skott.',
    min: 3,
    max: 40,
    default: 12,
    step: 0.5,
  },
  wallThickness: {
    label: 'Väggarnas tjocklek',
    description:
      'Hur tjocka de osynliga väggarna är, i meter. Tjockare väggar gör det svårare för en snabb boll att flyga rakt igenom. Syns inte i spelet.',
    min: 0.5,
    max: 5,
    default: 2,
    step: 0.1,
  },
  cornerRadius: {
    label: 'Hörnens rundning',
    description:
      'Hur rundade planens hörn är, i meter. 0 = vassa hörn. Större värde = mjukare hörn som bollen rullar runt i.',
    min: 0,
    max: 12,
    default: 4,
    step: 0.5,
  },
  cornerSegments: {
    label: 'Bitar per hörn',
    description:
      'Hur många raka bitar varje runt hörn byggs av. Fler bitar = rundare hörn och jämnare studs.',
    min: 1,
    max: 12,
    default: 6,
    step: 1,
  },
  goalWidth: {
    label: 'Målets bredd',
    description:
      'Hur brett målet är, i meter. Öppningen i sargen blir så här bred, och datorstyrda spelare siktar efter den.',
    min: 2,
    max: 20,
    default: 6,
    step: 0.5,
  },
  goalHeight: {
    label: 'Målets höjd',
    description: 'Hur högt målet är, i meter. Öppningen i sargen och energifältet blir så här hög.',
    min: 1,
    max: 8,
    default: 2.4,
    step: 0.1,
  },
  goalDepth: {
    label: 'Målets djup',
    description: 'Hur djupt målet är bakom mållinjen, i meter. Där fångas bollen upp.',
    min: 0.5,
    max: 5,
    default: 1.5,
    step: 0.1,
  },
});
