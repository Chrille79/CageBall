import { Color, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  abs,
  color,
  dot,
  float,
  floor,
  fract,
  length,
  mix,
  normalWorld,
  positionWorld,
  saturate,
  select,
  sin,
  smoothstep,
  step,
  vec2,
} from 'three/tsl';
import { palette } from '../../../content/palette';
import { glowColor, surfaceColor, type NumberUniform } from '../../settings/settingUniforms';

function hash2(p: Node<'vec2'>): Node<'float'> {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
}

export interface CityBuildingUniforms {
  readonly windowGlow: NumberUniform;
  readonly fogBlend: NumberUniform;
}

/**
 * Procedural night-skyline skyscraper shader: crisp world-space window grids on vertical
 * facades, subtle depth shading per face direction, and atmospheric blue night haze at distance.
 * Runs in a single unlit pass (no shadow or light-loop overhead) for 100+ instanced towers.
 */
export function createCityBuildingMaterial(
  uniforms: CityBuildingUniforms,
): MeshBasicNodeMaterial {
  const n = normalWorld;
  const p = positionWorld;

  // Directional face shading so every building has clear 3D form against the night sky.
  const sideShade = float(0.72)
    .add(abs(n.x).mul(0.22))
    .add(saturate(n.y).mul(0.45));
  const heightGrad = smoothstep(float(-110), float(45), p.y);
  const baseColor = color(surfaceColor(palette.cityBuilding))
    .mul(sideShade)
    .mul(float(0.55).add(heightGrad.mul(0.85)));

  // Pick horizontal wall coordinate matching the facade's orientation so windows never stretch.
  const isWall = step(abs(n.y), float(0.5));
  const wallU = select(abs(n.x).greaterThan(abs(n.z)), p.z, p.x);

  const cellW = float(2.2);
  const cellH = float(3.0);
  const col = floor(wallU.div(cellW));
  const row = floor(p.y.div(cellH));
  const u = fract(wallU.div(cellW));
  const v = fract(p.y.div(cellH));

  // Crisp rectangular window inset within each cell.
  const paneU = step(float(0.16), u).mul(step(u, float(0.84)));
  const paneV = step(float(0.32), v).mul(step(v, float(0.72)));
  const pane = paneU.mul(paneV).mul(isWall);

  // Mix of individual lit rooms and occasional full lit office bands.
  const roomRand = hash2(vec2(col, row));
  const bandRand = hash2(vec2(row, floor(wallU.div(18))));
  const isLit = saturate(step(float(0.64), roomRand).add(step(float(0.82), bandRand)));
  const colorPick = hash2(vec2(col.add(17.3), row.add(5.7)));
  const windowColor = mix(
    color(glowColor(palette.cityWindowCool)),
    color(glowColor(palette.cityWindowWarm)),
    step(float(0.45), colorPick),
  );
  const brightness = float(0.55).add(hash2(vec2(col.add(3.1), row.add(9.4))).mul(0.7));

  // Fade distant windows gently so the farthest backdrop ring stays clean and anti-aliased.
  const horizDist = length(p.xz);
  const windowDistFade = float(1).sub(smoothstep(float(120), float(240), horizDist));
  const windows = windowColor
    .mul(pane)
    .mul(isLit)
    .mul(brightness)
    .mul(windowDistFade)
    .mul(uniforms.windowGlow);

  // Atmospheric night haze blending distant towers softly into the horizon glow.
  const fogFactor = smoothstep(float(60), float(220), horizDist).mul(uniforms.fogBlend);
  const sky = surfaceColor(palette.skyHorizon);
  const glow = glowColor(palette.cityGlowA);
  const horizonColor = color(
    new Color(sky.r + glow.r * 0.08, sky.g + glow.g * 0.08, sky.b + glow.b * 0.08),
  );
  const combined = baseColor.add(windows);
  const finalColor = mix(combined, horizonColor, saturate(fogFactor));

  const material = new MeshBasicNodeMaterial({ fog: false });
  material.colorNode = finalColor;
  return material;
}
