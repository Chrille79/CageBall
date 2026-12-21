import { MeshStandardNodeMaterial, Vector2, type Node } from 'three/webgpu';
import {
  abs,
  color,
  dot,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  positionLocal,
  saturate,
  sin,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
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

function hash2(p: Node<'vec2'>): Node<'float'> {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
}

/** Smooth 2D value noise in world meters, safe on both WebGPU and WebGL 2. */
function valueNoise(p: Node<'vec2'>): Node<'float'> {
  const i = floor(p);
  const f = fract(p);
  const u = f.mul(f).mul(float(3).sub(f.mul(2)));
  const a = hash2(i);
  const b = hash2(i.add(vec2(1, 0)));
  const c = hash2(i.add(vec2(0, 1)));
  const d = hash2(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/**
 * Lit stadium grass with mowing checker pattern, brushed grass texture, natural turf
 * variation, subtle goal-mouth wear, painted lines and penalty arcs — all procedural in TSL.
 */
export function createPitchMaterial(
  look: Record<PitchLookKey, NumberUniform>,
  pitchContrast: NumberUniform,
  grassDetail: NumberUniform,
): PitchMaterial {
  const halfSize = uniform(new Vector2(32, 16));
  const cornerRadius = uniform(4);

  // Position on the pitch in meters, measured from the center spot.
  const p = positionLocal.xz;
  const aa = max(fwidth(p.x), fwidth(p.y));
  const halfLine = look.lineWidth.mul(0.5);

  const cell = floor(p.div(look.checkerSize));
  const checker = fract(cell.x.add(cell.y).mul(0.5)).mul(2);
  const grassA = color(surfaceColor(palette.grassA));
  const grassB = color(surfaceColor(palette.grassB));
  const grassMid = mix(grassA, grassB, float(0.5));
  const checkerGrass = mix(grassA, grassB, checker);
  const baseGrass = mix(grassMid, checkerGrass, look.checkerContrast);

  const detail = saturate(grassDetail);
  const grainAmount = look.grassTexture.mul(detail);
  const variationAmount = look.grassVariation.mul(detail);
  const wearAmount = look.pitchWear.mul(detail);
  const contrastAmount = pitchContrast.mul(detail);

  // Fine brushed grass blades aligned with each square's mowing direction, fading out with
  // pixel footprint so distant turf never shimmers.
  const detailFade = float(1).sub(smoothstep(float(0.05), float(0.24), aa));
  const bladesA = valueNoise(vec2(p.x.mul(7.5), p.y.mul(14.5)));
  const bladesB = valueNoise(vec2(p.x.mul(14.5), p.y.mul(7.5)));
  const blades = mix(bladesA, bladesB, checker);
  const microGrain = valueNoise(p.mul(26));
  const grain = blades.mul(0.65).add(microGrain.mul(0.35));

  // Soft natural color variation across meters so the pitch feels organic instead of flat.
  const macroA = valueNoise(p.mul(0.16));
  const macroB = valueNoise(p.mul(0.42).add(vec2(11.3, 7.1)));
  const patchRaw = macroA.mul(0.65).add(macroB.mul(0.35));
  // Stretch value noise from its typical ~0.25..0.75 band out to full 0..1 contrast.
  const patch = smoothstep(float(0.24), float(0.76), patchRaw);

  // Worn sandy turf in the goalkeeper boxes and right around the kickoff spot.
  const endPosition = vec2(halfSize.x.sub(abs(p.x)), p.y);
  const goalBoxCenter = vec2(endPosition.x.sub(2.2), endPosition.y.mul(0.65));
  const goalWear = float(1).sub(smoothstep(float(1.4), float(4.8), length(goalBoxCenter)));
  const centerWear = float(1).sub(smoothstep(float(0.5), float(2.6), length(p)));
  const wearPattern = float(0.45).add(smoothstep(float(0.22), float(0.78), macroB).mul(0.75));
  const wear = saturate(max(goalWear, centerWear.mul(0.8)).mul(wearPattern).mul(wearAmount));

  const grainTone = float(1).add(grain.sub(0.5).mul(0.38).mul(detailFade).mul(grainAmount));
  const patchTone = float(1).add(patch.sub(0.5).mul(0.42).mul(variationAmount));
  const warmShift = mix(
    vec3(0.76, 0.96, 0.96),
    vec3(1.24, 1.1, 0.74),
    patch,
  );
  const tintedGrass = baseGrass
    .mul(grainTone)
    .mul(patchTone)
    .mul(mix(vec3(1, 1, 1), warmShift, saturate(variationAmount.mul(0.85))));
  const wornTurfColor = color(surfaceColor([0.44, 0.36, 0.2]));
  const grass = mix(tintedGrass, wornTurfColor.mul(grainTone), wear.mul(0.85));

  // Lines. Every distance below is 0 on the middle of a line.
  const radius = min(cornerRadius, min(halfSize.x, halfSize.y));
  const edge = boxDistance(p, halfSize.sub(radius)).sub(radius);
  let lines = lineMask(edge.add(halfLine), halfLine, aa);
  lines = max(lines, lineMask(p.x, halfLine, aa));
  lines = max(lines, lineMask(length(p).sub(look.centerCircleRadius), halfLine, aa));
  lines = max(lines, float(1).sub(smoothstep(float(0.25).sub(aa), float(0.25).add(aa), length(p))));

  const penaltyBox = boxDistance(
    endPosition,
    vec2(look.penaltyBoxDepth, look.penaltyBoxWidth.mul(0.5)),
  );
  const goalBox = boxDistance(endPosition, vec2(look.goalBoxDepth, look.goalBoxWidth.mul(0.5)));
  lines = max(lines, lineMask(penaltyBox, halfLine, aa));
  lines = max(lines, lineMask(goalBox, halfLine, aa));

  // Penalty arc (the D outside each penalty box) and penalty spot when a penalty box exists.
  const hasPenaltyBox = step(float(0.5), look.penaltyBoxDepth);
  const spotX = look.penaltyBoxDepth.mul(0.72);
  const spotDist = length(endPosition.sub(vec2(spotX, float(0))));
  const arcRadius = look.penaltyBoxDepth.mul(0.56);
  const outsidePenalty = step(float(0), penaltyBox);
  const penaltyArc = lineMask(spotDist.sub(arcRadius), halfLine, aa)
    .mul(outsidePenalty)
    .mul(hasPenaltyBox);
  const penaltySpot = float(1)
    .sub(smoothstep(float(0.18).sub(aa), float(0.18).add(aa), spotDist))
    .mul(hasPenaltyBox);
  lines = max(lines, max(penaltyArc, penaltySpot));

  const inside = step(edge, 0);

  // Zero-cost stadium night atmosphere: warm, lively lit pitch in the playing area fading
  // softly into deeper, cooler emerald towards the boards and corners without ever blooming lines.
  const normPos = p.div(max(halfSize, vec2(1, 1)));
  const edgeFalloff = smoothstep(float(0.35), float(1.35), length(vec2(normPos.x.mul(0.85), normPos.y)));
  const pool = float(1).sub(edgeFalloff.mul(contrastAmount).mul(0.48));
  const tint = mix(
    vec3(1, 1, 1),
    mix(vec3(0.76, 0.9, 1.12), vec3(1.12, 1.04, 0.9), float(1).sub(edgeFalloff)),
    contrastAmount,
  );
  const litGrass = grass.mul(pool).mul(tint);
  // Let a hint of the grass grain show through painted lines so they sit on the turf, not above it.
  const chalkTexture = float(1).sub(float(0.12).mul(detailFade).mul(grainAmount).mul(float(1).sub(grain)));
  const litLine = color(surfaceColor(palette.pitchLine))
    .mul(chalkTexture)
    .mul(mix(float(1), pool, float(0.45)));
  const painted = mix(litGrass, litLine, lines);

  const material = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  material.colorNode = mix(color(surfaceColor(palette.platform)), painted, inside);
  // Alternating mowing stripes catch the light with subtly different sheen.
  const stripeRoughness = mix(float(0.88), mix(float(0.83), float(0.93), checker), saturate(look.checkerContrast));
  const mowRoughness = stripeRoughness.add(
    grain.sub(0.5).mul(0.08).mul(detailFade).mul(grainAmount),
  );
  material.roughnessNode = mix(float(0.45), saturate(mowRoughness), inside);

  return {
    material,
    setPitchSize(pitchLength, pitchWidth, radiusMeters) {
      halfSize.value.set(pitchLength * 0.5, pitchWidth * 0.5);
      cornerRadius.value = radiusMeters;
    },
  };
}
