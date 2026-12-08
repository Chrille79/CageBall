import { arenaSettings } from '../../content/settings/arena';
import { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import type { SettingsStore } from '../../core/settings/Settings';

/** The arena's measurements as the settings say right now. */
export function readArenaDimensions(settings: SettingsStore): ArenaDimensions {
  const arena = settings.values(arenaSettings);
  return new ArenaDimensions({
    length: arena.pitchLength,
    width: arena.pitchWidth,
    boardHeight: arena.boardHeight,
    fieldHeight: arena.fieldHeight,
    wallThickness: arena.wallThickness,
    cornerRadius: arena.cornerRadius,
    cornerSegments: arena.cornerSegments,
    goalWidth: arena.goalWidth,
    goalHeight: arena.goalHeight,
    goalDepth: arena.goalDepth,
  });
}
