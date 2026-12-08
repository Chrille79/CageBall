import { MeshStandardNodeMaterial, Vector2, type Node } from 'three/webgpu';
import {
  abs,
  color,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  positionLocal,
  smoothstep,
  step,
  uniform,
  vec2,
} from 'three/tsl';
import { palette } from '../../../content/palette';
import type { pitchLookSettings } from '../../../content/settings/look';
import type { SettingsGroupDef } from '../../../core/settings/Settings';
import { surfaceColor, type NumberUniform } from '../../settings/settingUniforms';

type PitchLookKey = typeof pitchLookSettings extends SettingsGroupDef<infer K> ? K : never;

export interface PitchMaterial {
  readonly material: MeshStandardNodeMaterial;
  /** Tells the shader how big the pitch is, so the lines land in the right places. */
  setPitchSize(length: number, width: number, cornerRadius: number): void;
}

/** Distance to a box around the origin. Negative inside. */
function boxDistance(p: Node<'vec2'>, halfSize: Node<'vec2'>): Node<'float'> {
  const q = abs(p).sub(halfSize);
  return length(max(q, 0)).add(min(max(q.x, q.y), 0));
}

/** 1 on a line that has its middle where `distance` is 0, fading to 0 at its edges. */
function lineMask(
  distance: Node<'float'>,
  halfWidth: Node<'float'>,
  aa: Node<'float'>,
): Node<'float'> {
  return float(1).sub(smoothstep(halfWidth.sub(aa), halfWidth.add(aa), abs(distance)));
}

/**
 * Lit grass with a checker pattern and painted lines, all drawn by the shader.
 * Port of the prototype's Pitch shader.
 */
export function createPitchMaterial(look: Record<PitchLookKey, NumberUniform>): PitchMaterial {
  const halfSize = uniform(new Vector2(32, 16));
  const cornerRadius = uniform(4);

  // Position on the pitch in meters, measured from the center spot.
  const p = positionLocal.xz;
  const aa = max(fwidth(p.x), fwidth(p.y));
  const halfLine = look.lineWidth.mul(0.5);

  const cell = floor(p.div(look.checkerSize));
  const checker = fract(cell.x.add(cell.y).mul(0.5)).mul(2);
  const grass = mix(color(surfaceColor(palette.grassA)), color(surfaceColor(palette.grassB)), checker);

  // Lines. Every distance below is 0 on the middle of a line.
  const radius = min(cornerRadius, min(halfSize.x, halfSize.y));
  const edge = boxDistance(p, halfSize.sub(radius)).sub(radius);
  let lines = lineMask(edge.add(halfLine), halfLine, aa);
  lines = max(lines, lineMask(p.x, halfLine, aa));
  lines = max(lines, lineMask(length(p).sub(look.centerCircleRadius), halfLine, aa));
  lines = max(lines, float(1).sub(smoothstep(float(0.25).sub(aa), float(0.25).add(aa), length(p))));

  const endPosition = vec2(halfSize.x.sub(abs(p.x)), p.y);
  const penaltyBox = boxDistance(
    endPosition,
    vec2(look.penaltyBoxDepth, look.penaltyBoxWidth.mul(0.5)),
  );
  const goalBox = boxDistance(endPosition, vec2(look.goalBoxDepth, look.goalBoxWidth.mul(0.5)));
  lines = max(lines, lineMask(penaltyBox, halfLine, aa));
  lines = max(lines, lineMask(goalBox, halfLine, aa));

  const inside = step(edge, 0);
  const painted = mix(grass, color(surfaceColor(palette.pitchLine)), lines);

  const material = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  material.colorNode = mix(color(surfaceColor(palette.platform)), painted, inside);

  return {
    material,
    setPitchSize(pitchLength, pitchWidth, radiusMeters) {
      halfSize.value.set(pitchLength * 0.5, pitchWidth * 0.5);
      cornerRadius.value = radiusMeters;
    },
  };
}
