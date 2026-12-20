import type { SettingsGroupDef } from '../../core/settings/Settings';
import { arenaSettings } from './arena';
import { ballLookSettings, ballSettings } from './ball';
import { cameraSwingSettings, cameraViews } from './camera';
import {
  ballTrailSettings,
  cameraShakeSettings,
  goalCelebrationSettings,
  rumbleSettings,
} from './effects';
import { replayCameraSettings, replaySettings } from './replay';
import {
  arenaLookSettings,
  energyFieldSettings,
  pictureSettings,
  pitchLookSettings,
} from './look';
import { aiSettings, markerSettings, matchSettings, pointerSettings } from './match';
import {
  controlSettings,
  highBallSettings,
  keeperSettings,
  playerAnimationSettings,
  playerSettings,
} from './player';
import {
  musicSettings,
  soundPitchSettings,
  soundSettings,
  soundVolumeSettings,
} from './sound';

/** Every settings group in the game, in the order the settings panel shows them. */
export const allSettings: readonly SettingsGroupDef[] = [
  matchSettings,
  playerSettings,
  keeperSettings,
  highBallSettings,
  controlSettings,
  aiSettings,
  ballSettings,
  ...cameraViews,
  cameraSwingSettings,
  cameraShakeSettings,
  rumbleSettings,
  goalCelebrationSettings,
  ballTrailSettings,
  replaySettings,
  replayCameraSettings,
  arenaSettings,
  energyFieldSettings,
  ballLookSettings,
  pitchLookSettings,
  arenaLookSettings,
  pictureSettings,
  playerAnimationSettings,
  markerSettings,
  pointerSettings,
  soundSettings,
  musicSettings,
  soundVolumeSettings,
  soundPitchSettings,
];
