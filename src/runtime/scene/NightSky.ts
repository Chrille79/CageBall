import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Camera } from 'three/webgpu';
import {
  abs,
  atan,
  color,
  dot,
  exp,
  float,
  floor,
  fract,
  mix,
  normalize,
  positionLocal,
  pow,
  saturate,
  select,
  sin,
  step,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { palette } from '../../content/palette';
import { glowColor, surfaceColor, type NumberUniform } from '../settings/settingUniforms';

/** How much of the sky is covered by stars. */
const STAR_DENSITY = 0.35;

/** How high above the horizon the city glow reaches. */
const GLOW_HEIGHT = 0.22;

function hash(p: Node<'vec3'>): Node<'float'> {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
}

/**
 * Simple night sky: a color gradient, a city glow along the horizon and small stars.
 * A stand-in until the city is built. Port of the prototype's Night Sky shader.
 */
export class NightSky {
  /** Add this to the scene. */
  readonly mesh: Mesh;

  constructor(look: { skyGlow: NumberUniform; starBrightness: NumberUniform }) {
    const direction = normalize(positionLocal);
    const up = direction.y;

    const sky = mix(
      color(surfaceColor(palette.skyHorizon)),
      color(surfaceColor(palette.skyZenith)),
      pow(saturate(up), 0.5),
    );
    const below = mix(
      color(surfaceColor(palette.skyHorizon)),
      color(surfaceColor(palette.skyGround)),
      saturate(up.negate().mul(4)),
    );
    let result = select(up.greaterThanEqual(0), sky, below);

    // City glow hugging the horizon, shifting between two colors around the compass.
    const around = atan(direction.z, direction.x);
    const blend = sin(around.mul(3)).mul(0.5).add(0.5);
    const glow = exp(abs(up).div(GLOW_HEIGHT).negate()).mul(look.skyGlow);
    result = result.add(
      mix(color(glowColor(palette.cityGlowA)), color(glowColor(palette.cityGlowB)), blend).mul(glow),
    );

    // Stars, only above the horizon.
    const grid = floor(direction.mul(180));
    const star = step(float(1 - STAR_DENSITY * 0.02), hash(grid));
    result = result.add(
      star.mul(look.starBrightness).mul(hash(grid.add(3.1))).mul(saturate(up.mul(3))),
    );

    const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
    material.colorNode = result;

    this.mesh = new Mesh(new SphereGeometry(1000, 48, 24), material);
    this.mesh.name = 'Night Sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  /** Keeps the sky centered on the camera, so it always looks endlessly far away. */
  follow(camera: Camera): void {
    this.mesh.position.copy(camera.position);
  }
}
