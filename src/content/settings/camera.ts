import {
  defineSettings,
  type NumberSettingDef,
  type SettingsGroupDef,
} from '../../core/settings/Settings';

/** The keys of one camera view. They match CameraFraming in Core, plus how softly the view follows. */
export type CameraViewKey =
  | 'direction'
  | 'tilt'
  | 'distance'
  | 'fieldOfView'
  | 'lookHeight'
  | 'followSmoothTime'
  | 'sideFollow'
  | 'depthFollow'
  | 'lookAhead'
  | 'endMargin'
  | 'nearEndMargin'
  | 'endReveal';

const viewDefinitions: Record<CameraViewKey, Omit<NumberSettingDef, 'default'>> = {
  direction: {
    label: 'Riktning',
    description:
      'Åt vilket håll kameran tittar, i grader. 90 = från kortsidan längs planen mot det ena målet (som i klassiska arkadfotbollsspel). 0 = från långsidan som på tv. -90 = mot det andra målet.',
    min: -180,
    max: 180,
    step: 1,
  },
  tilt: {
    label: 'Lutning',
    description:
      'Hur brant kameran tittar ner på planen, i grader. Lågt värde = platt och nära marken, högt värde = rakt uppifrån.',
    min: 10,
    max: 85,
    step: 1,
  },
  distance: {
    label: 'Avstånd',
    description:
      'Hur långt från bollen kameran är, i meter. Kortare avstånd = närmare och mer action, längre = bättre överblick.',
    min: 5,
    max: 80,
    step: 0.5,
  },
  fieldOfView: {
    label: 'Synfält',
    description:
      'Kamerans synfält i grader. Lågt värde = inzoomat och platt, högt värde = vidvinkel.',
    min: 15,
    max: 90,
    step: 1,
  },
  lookHeight: {
    label: 'Sikthöjd',
    description:
      'Hur högt över gräset kameran siktar, i meter. Höj lite för att se mer av energifältet och himlen.',
    min: 0,
    max: 5,
    step: 0.1,
  },
  followSmoothTime: {
    label: 'Mjukhet',
    description:
      'Hur mjukt kameran följer efter, i sekunder. 0 = sitter fast på bollen, högre = lugnare kamera som släpar efter.',
    min: 0,
    max: 1.5,
  },
  sideFollow: {
    label: 'Följ i sidled',
    description:
      'Hur mycket kameran följer bollen i sidled (vänster och höger i bild). 0 = inte alls, 1 = helt.',
    min: 0,
    max: 1,
  },
  depthFollow: {
    label: 'Följ i djupled',
    description:
      'Hur mycket kameran följer bollen i djupled (mot och från kameran). 0 = inte alls, 1 = helt.',
    min: 0,
    max: 1,
  },
  lookAhead: {
    label: 'Sikta framför bollen',
    description:
      'Hur långt framför bollen kameran siktar när bollen rör sig, i sekunder av bollens fart. Ger mer plats åt det håll bollen är på väg.',
    min: 0,
    max: 1,
  },
  endMargin: {
    label: 'Stopp vid bortre kortsidan',
    description:
      'Hur långt från den bortre kortsidan kameran slutar följa, i meter. Hindrar kameran från att visa mest vägg när bollen är vid målet.',
    min: 0,
    max: 30,
    step: 0.5,
  },
  nearEndMargin: {
    label: 'Stopp vid närmaste kortsidan',
    description:
      'Samma sak, men för kortsidan närmast kameran. Lägre värde = kameran backar längre, så att man ser sitt eget mål när bollen är där.',
    min: 0,
    max: 30,
    step: 0.5,
  },
  endReveal: {
    label: 'Visa bakom mållinjen',
    description:
      'Gäller från långsidan: hur långt bakom mållinjen bilden ska nå när bollen är vid målet, i meter. På en smal skärm följer kameran då bollen längre, så att målet alltid syns.',
    min: 0,
    max: 15,
    step: 0.5,
  },
};

function defineCameraView(
  id: string,
  title: string,
  defaults: Record<CameraViewKey, number>,
): SettingsGroupDef<CameraViewKey> {
  const settings = {} as Record<CameraViewKey, NumberSettingDef>;
  for (const key of Object.keys(viewDefinitions) as CameraViewKey[]) {
    settings[key] = { ...viewDefinitions[key], default: defaults[key] };
  }
  return defineSettings(id, title, settings);
}

/**
 * The views the match camera can show, in order. Key 1 picks the first one, key 2 the second.
 * Add one more entry here to get one more view.
 */
export const cameraViews: readonly SettingsGroupDef<CameraViewKey>[] = [
  defineCameraView('cameraView1', 'Kamera – vy 1 (bakom målet)', {
    direction: 90,
    tilt: 42,
    distance: 17,
    fieldOfView: 50,
    lookHeight: 1,
    followSmoothTime: 0.25,
    sideFollow: 0.6,
    depthFollow: 0.9,
    lookAhead: 0.25,
    endMargin: 6,
    nearEndMargin: 1,
    endReveal: 0,
  }),
  defineCameraView('cameraView2', 'Kamera – vy 2 (från långsidan)', {
    direction: 0,
    tilt: 40,
    distance: 27,
    fieldOfView: 50,
    lookHeight: 1,
    followSmoothTime: 0.25,
    sideFollow: 0.85,
    depthFollow: 0.45,
    lookAhead: 0.25,
    endMargin: 12,
    nearEndMargin: 12,
    endReveal: 5,
  }),
];

export const cameraSwingSettings = defineSettings('cameraSwing', 'Kamera – byte av vy', {
  startView: {
    label: 'Startvy',
    description: 'Vilken vy matchen börjar i. 1 = vy 1. Gäller nästa gång spelet startas.',
    min: 1,
    max: cameraViews.length,
    default: 1,
    step: 1,
  },
  swingTime: {
    label: 'Sveptid',
    description:
      'Hur lång tid kameran tar på sig att svepa runt till en annan vy, i sekunder. 0 = klipper direkt.',
    min: 0,
    max: 5,
    default: 1.2,
    step: 0.1,
  },
  swingSoftness: {
    label: 'Svepets mjukhet',
    description:
      'Hur mjukt svepet startar och stannar. 0 = jämn fart hela vägen, 1 = mjuk start och mjuk inbromsning.',
    min: 0,
    max: 1,
    default: 1,
  },
  swingLift: {
    label: 'Svepets båge',
    description:
      'Hur mycket högre kameran lyfter mitt i svepet, i meter. Ger en båge över planen i stället för en rak glidning.',
    min: 0,
    max: 15,
    default: 3,
    step: 0.5,
  },
});
