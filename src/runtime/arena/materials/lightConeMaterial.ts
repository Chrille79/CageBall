import {
  AdditiveBlending,
  DoubleSide,
  MeshBasicNodeMaterial,
  type Color,
  type Node,
} from 'three/webgpu';
import {
  abs,
  cameraPosition,
  distance,
  dot,
  float,
  max,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';

type Float = Node<'float'>;

export interface LightConeOptions {
  readonly color: Color;
  readonly intensity: Float;
  readonly lengthFade: Float;
  readonly edgeSoftness: Float;
}

/**
 * Volumetric floodlight beam shader ported from the Unity prototype's `LightCone.shader`.
 * Expects an open cylinder/cone whose `uv.y` runs from 1 at the lamp head to 0 at the wide end.
 */
export function createLightConeMaterial(options: LightConeOptions): MeshBasicNodeMaterial {
  const viewDirection = normalize(cameraPosition.sub(positionWorld));
  // Clamp away from 0 before pow() to avoid NaN in WGSL.
  const facing = max(abs(dot(normalize(normalWorld), viewDirection)), float(0.0001));
  const edge = pow(facing, options.edgeSoftness);

  const along = pow(max(uv().y, float(0.0001)), options.lengthFade);
  // Soften the seam right where the cone leaves the lamp housing (low < high required in WGSL).
  const lampSoft = float(1).sub(smoothstep(float(0.92), float(1.0), uv().y));
  // Keep the beams in the night air above the pitch so they never wash haze over the grass or players.
  const heightFade = smoothstep(float(2.0), float(7.5), positionWorld.y);
  // Fade gently when a replay camera passes very close to a corner beam.
  const nearFade = smoothstep(float(4), float(14), distance(cameraPosition, positionWorld));

  const beamRgb = vec3(options.color.r, options.color.g, options.color.b);
  // Both front and back faces of the cone render additively, so each contributes half.
  const glow = beamRgb
    .mul(options.intensity)
    .mul(edge)
    .mul(along)
    .mul(lampSoft)
    .mul(heightFade)
    .mul(nearFade)
    .mul(0.5);

  const material = new MeshBasicNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });
  material.colorNode = glow;
  return material;
}
