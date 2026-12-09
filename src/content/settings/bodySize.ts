import { aiSettings, markerSettings, pointerSettings } from './match';
import {
  highBallSettings,
  keeperSettings,
  playerAnimationSettings,
  playerSettings,
} from './player';

/**
 * The settings that are measured against a player's body, per settings group.
 * They grow and shrink with "Spelarstorlek", so a bigger player also reaches further,
 * heads the ball higher and has a bigger ring. Add a setting here when it is a length on the body.
 */
export const bodyLengths: Readonly<Record<string, readonly string[]>> = {
  [playerSettings.id]: [
    'controlRadius',
    'holdDistance',
    'tackleDistance',
    'tackleHitRadius',
    'loftedPassArrival',
  ],
  [keeperSettings.id]: ['diveDistance', 'saveReach', 'saveHeight'],
  [highBallSettings.id]: [
    'headerMinHeight',
    'headerMaxHeight',
    'headerReach',
    'bicycleMinHeight',
    'bicycleMaxHeight',
    'bicycleReach',
  ],
  // Longer legs take longer steps, so a bigger player needs more speed for a full stride.
  [playerAnimationSettings.id]: ['jogBlendSpeed'],
  [aiSettings.id]: ['tackleRange'],
  [markerSettings.id]: ['radius', 'thickness', 'sprintBarGap', 'sprintBarThickness'],
  [pointerSettings.id]: ['targetHeight', 'tagHeight'],
};
