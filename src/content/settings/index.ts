import type { SettingsGroupDef } from '../../core/settings/Settings';
import { arenaSettings } from './arena';
import { ballSettings } from './ball';
import { cameraSwingSettings, cameraViews } from './camera';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
  pitchLookSettings,
} from './look';
import { controlSettings, playerAnimationSettings, playerSettings } from './player';

/** Every settings group in the game, in the order the settings panel shows them. */
export const allSettings: readonly SettingsGroupDef[] = [
  playerSettings,
  controlSettings,
  ballSettings,
  ...cameraViews,
  cameraSwingSettings,
  arenaSettings,
  energyFieldSettings,
  pitchLookSettings,
  arenaLookSettings,
  pictureSettings,
  playerAnimationSettings,
];
