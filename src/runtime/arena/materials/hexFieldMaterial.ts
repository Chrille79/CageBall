import {
  AdditiveBlending,
  DoubleSide,
  FrontSide,
  MeshBasicNodeMaterial,
  type Color,
  type Node,
} from 'three/webgpu';
import {
  abs,
  attribute,
  cameraPosition,
  distance,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  max,
  min,
  mix,
  positionWorld,
  pow,
  saturate,
  select,
  sin,
  smoothstep,
  step,
  uv,
  vec2,
  vec3,
} from 'three/tsl';

type Float = Node<'float'>;

/** A value a shader can read: a plain number or a node such as a uniform. */
type Value = Float | number;

/** The recent hits on the energy field, as the shader reads them. */
export interface FieldHitNodes {
  /** Seconds since the game started. */
  readonly time: Float;
  /** One node per hit slot: xyz = where the hit was, w = when it happened. */
  readonly hits: readonly Node<'vec4'>[];
  /** One node per hit slot: how strong the hit was. */
  readonly strengths: readonly Float[];
}

export interface HexFieldOptions {
  readonly edgeColor: Color;
  readonly fillColor: Color;
  readonly hexSize: Value;
  readonly edgeWidth: Value;
  readonly edgeStrength: Value;
  readonly fillStrength: Value;
  /** How much each cell flickers on its own. 0 turns the shimmer off. */
  readonly shimmerStrength?: Value;
  readonly shimmerSpeed?: Value;
  /** Fades the surface out towards the top of its uv. */
  readonly topFade?: Value;
  /** Extra glow along the bottom of its uv. */
  readonly baseGlow?: Value;
  /** Fully see-through closer to the camera than this, in meters. */
  readonly nearFadeStart?: Value;
  /** Fully visible beyond this distance. 0 turns the fade off. */
  readonly nearFadeEnd?: Value;
  /** Draws rings of light where the ball hit. Leave out for surfaces that never light up. */
  readonly hits?: FieldHitNodes & {
    readonly rippleColor: Color;
    readonly rippleSpeed: Value;
    readonly rippleWidth: Value;
    readonly rippleDuration: Value;
    readonly hitFlash: Value;
    readonly hitFlashRadius: Value;
  };
  /** True draws both sides. False draws only the side that faces the pitch. */
  readonly doubleSided?: boolean;
}

function toFloat(value: Value): Float {
  return typeof value === 'number' ? float(value) : value;
}

/** A color as a plain vector the shader can do arithmetic with. */
function rgb(value: Color): Node<'vec3'> {
  return vec3(value.r, value.g, value.b);
}

function hexDistance(p: Node<'vec2'>): Float {
  const q = abs(p);
  return max(dot(q, vec2(0.5, 0.8660254)), q.x);
}

function hash(p: Node<'vec2'>): Float {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
}

/**
 * See-through surface with glowing hexagon cells, and rings of light where the ball hits.
 * The geometry must carry a `meters` attribute, so the cells keep their size in meters.
 * Port of the prototype's Energy Field shader. Also used, with tiny cells, for the goal nets.
 */
export function createHexFieldMaterial(options: HexFieldOptions): MeshBasicNodeMaterial {
  const edgeColor = rgb(options.edgeColor);
  const fillColor = rgb(options.fillColor);

  // Hexagon grid: find the closest cell center and the distance to the cell's edge.
  const cells = vec2(attribute('meters', 'vec2')).div(toFloat(options.hexSize));
  const r = vec2(1, 1.7320508);
  const h = r.mul(0.5);
  const a = cells.sub(r.mul(floor(cells.div(r)))).sub(h);
  const shifted = cells.sub(h);
  const b = shifted.sub(r.mul(floor(shifted.div(r)))).sub(h);
  const inCell = select(dot(a, a).lessThan(dot(b, b)), a, b);
  const cellId = cells.sub(inCell);
  const edgeDistance = float(0.5).sub(hexDistance(inCell));

  const aa = fwidth(edgeDistance);
  const edgeWidth = toFloat(options.edgeWidth);
  const edge = float(1).sub(smoothstep(edgeWidth.sub(aa), edgeWidth.add(aa), edgeDistance));

  let shimmer: Float = float(1);
  if (options.shimmerStrength !== undefined && options.hits) {
    const phase = options.hits.time
      .mul(toFloat(options.shimmerSpeed ?? 0.8))
      .mul(6.2831853)
      .mul(hash(cellId).add(0.3))
      .add(hash(cellId.add(7.3)).mul(6.2831853));
    shimmer = float(1).add(sin(phase).mul(toFloat(options.shimmerStrength)));
  }

  // Stronger near the boards, fading out towards the top.
  const height = uv().y;
  const heightFade = mix(float(1), float(1).sub(height), toFloat(options.topFade ?? 0));

  const cellLight = shimmer.mul(heightFade);
  let result: Node<'vec3'> = edgeColor.mul(edge.mul(toFloat(options.edgeStrength)).mul(cellLight));
  result = result.add(fillColor.mul(toFloat(options.fillStrength).mul(cellLight)));
  if (options.baseGlow !== undefined) {
    const glow = pow(saturate(float(1).sub(height)), 8).mul(toFloat(options.baseGlow));
    result = result.add(edgeColor.mul(glow.mul(0.15)));
  }

  // Rings of light that spread out from every recent hit.
  if (options.hits) {
    const hits = options.hits;
    const rippleWidth = toFloat(hits.rippleWidth);
    const flashRadius = toFloat(hits.hitFlashRadius);
    const rippleSpeed = toFloat(hits.rippleSpeed);
    const rippleDuration = toFloat(hits.rippleDuration);
    const hitFlash = toFloat(hits.hitFlash);
    let ripple: Float = float(0);
    hits.hits.forEach((hit, i) => {
      const strength = hits.strengths[i];
      if (!strength) {
        return;
      }

      const age = hits.time.sub(hit.w);
      const life = saturate(float(1).sub(age.div(rippleDuration))).mul(step(0, age));
      const hitDistance = distance(positionWorld, hit.xyz);
      const ringDistance = hitDistance.sub(age.mul(rippleSpeed));
      const ring = exp(ringDistance.mul(ringDistance).div(rippleWidth.mul(rippleWidth)).negate());
      const flash = exp(hitDistance.mul(hitDistance).div(flashRadius.mul(flashRadius)).negate())
        .mul(life)
        .mul(life)
        .mul(hitFlash);
      ripple = ripple.add(ring.add(flash).mul(life).mul(strength));
    });
    result = result.add(rgb(hits.rippleColor).mul(ripple.mul(edge.mul(1.5).add(0.2))));
  }

  // Fades out close to the camera, so the part nearest to the viewer never hides the game.
  if (options.nearFadeEnd !== undefined) {
    const fadeEnd = toFloat(options.nearFadeEnd);
    const fadeStart = min(toFloat(options.nearFadeStart ?? 0), fadeEnd.sub(0.01));
    const cameraDistance = distance(cameraPosition, positionWorld);
    const nearFade = select(
      fadeEnd.greaterThan(0.001),
      smoothstep(fadeStart, fadeEnd, cameraDistance),
      float(1),
    );
    result = result.mul(nearFade);
  }

  const material = new MeshBasicNodeMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: options.doubleSided ? DoubleSide : FrontSide,
    fog: false,
  });
  material.colorNode = result;
  return material;
}
