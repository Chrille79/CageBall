import type { SettingsGroupDef } from '../../core/settings/Settings';
import { arenaSettings } from './arena';
import { ballSettings, testKickSettings } from './ball';
import { cameraSwingSettings, cameraViews } from './camera';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
  pitchLookSettings,
} from './look';

/** Every settings group in the game, in the order the settings panel shows them. */
export const allSettings: readonly SettingsGroupDef[] = [
  ballSettings,
  testKickSettings,
  ...cameraViews,
  cameraSwingSettings,
  arenaSettings,
  energyFieldSettings,
  pitchLookSettings,
  arenaLookSettings,
  pictureSettings,
];
