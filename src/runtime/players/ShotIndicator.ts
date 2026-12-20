import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu';
import { abs, float, saturate, sin, smoothstep, uniform, uv } from 'three/tsl';
import { palette } from '../../content/palette';
import { markerSettings } from '../../content/settings/match';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms } from '../settings/settingUniforms';
import { bodySized } from './bodySize';
import type { HumanController } from './HumanController';

const BEAM_HEIGHT = 0.048;
const RETICLE_HEIGHT = 0.055;
const BASE_BEAM_WIDTH = 0.26;
const RETICLE_RADIUS = 0.45;
const RETICLE_THICKNESS = 0.12;
const RETICLE_STEPS = 32;

/**
 * Shows where a shot is aimed while the person holds the shot button to charge:
 * a fiery glowing line along the grass that grows brighter and hotter with charge,
 * plus a glowing target ring right on the goal line when the shot is on target.
 */
export class ShotIndicator {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly controller: HumanController;
  private readonly look;
  private readonly lowColor = glowColor(palette.shotCharge);
  private readonly fullColor = glowColor(palette.shotChargeFull);
  private readonly activeColor = uniform(glowColor(palette.shotCharge));
  private readonly beamStrength = uniform(1);
  private readonly reticleStrength = uniform(1);
  private readonly timeUniform = uniform(0);

  private readonly beam: Mesh;
  private readonly reticle: Mesh;
  private time = 0;

  constructor(settings: SettingsStore, controller: HumanController) {
    this.controller = controller;
    this.look = bodySized(settings, markerSettings);
    this.group.name = 'Shot Aim Indicator';
    this.group.visible = false;

    const glowSetting = settingUniforms(settings, markerSettings).glow;

    const coord = uv();
    const edge = abs(coord.y.sub(0.5)).mul(2);
    const across = saturate(float(1).sub(edge));
    const strip = across.mul(across);
    const ends = smoothstep(0.0, 0.06, coord.x).mul(smoothstep(1.0, 0.88, coord.x));
    const flow = float(0.75).add(sin(coord.x.mul(22).sub(this.timeUniform.mul(18))).mul(0.25));

    const beamMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    beamMaterial.colorNode = this.activeColor
      .mul(strip)
      .mul(ends)
      .mul(flow)
      .mul(this.beamStrength)
      .mul(glowSetting);

    this.beam = new Mesh(buildBeamGeometry(), beamMaterial);
    this.beam.name = 'Shot Aim Beam';

    const reticleMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    reticleMaterial.colorNode = this.activeColor.mul(this.reticleStrength).mul(glowSetting);

    this.reticle = new Mesh(buildReticleGeometry(), reticleMaterial);
    this.reticle.name = 'Shot Goal Reticle';

    this.group.add(this.beam, this.reticle);
  }

  /** Call once per drawn frame with real seconds. */
  update(deltaTime: number, hidden = false): void {
    this.time += deltaTime;
    this.timeUniform.value = this.time;

    const aim = hidden ? undefined : this.controller.shotAim;
    if (!aim) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const charge = aim.charge;
    this.activeColor.value.lerpColors(this.lowColor, this.fullColor, charge);

    const from = this.controller.player.root.position;
    const dx = aim.aimPoint.x - from.x;
    const dz = aim.aimPoint.z - from.z;
    const distance = Math.hypot(dx, dz);
    const startOffset = this.look.radius * 0.9;
    const beamLength = distance - startOffset;

    if (beamLength > 0.2) {
      const dirX = dx / distance;
      const dirZ = dz / distance;
      this.beam.visible = true;
      this.beam.position.set(
        from.x + dirX * startOffset,
        BEAM_HEIGHT,
        from.z + dirZ * startOffset,
      );
      this.beam.rotation.y = Math.atan2(dirX, dirZ);
      this.beam.scale.set(BASE_BEAM_WIDTH + charge * 0.16, 1, beamLength);
      this.beamStrength.value = (0.7 + charge * 0.8) * (aim.onGoal ? 1 : 0.55);
    } else {
      this.beam.visible = false;
    }

    if (aim.onGoal) {
      this.reticle.visible = true;
      this.reticle.position.set(aim.aimPoint.x, RETICLE_HEIGHT, aim.aimPoint.z);
      const pulse = 0.95 + charge * 0.25 + Math.sin(this.time * 14) * 0.08;
      this.reticle.scale.setScalar(pulse);
      this.reticle.rotation.y = -this.time * (2 + charge * 3);
      this.reticleStrength.value = 0.95 + charge * 0.7;
    } else {
      this.reticle.visible = false;
    }
  }

  /** Removes the indicator from the scene and frees its GPU resources. */
  dispose(): void {
    this.group.removeFromParent();
    this.beam.geometry.dispose();
    (this.beam.material as MeshBasicNodeMaterial).dispose();
    this.reticle.geometry.dispose();
    (this.reticle.material as MeshBasicNodeMaterial).dispose();
  }
}

/** Compact glowing target ring placed on the goal line where the shot aims. */
function buildReticleGeometry(): BufferGeometry {
  const outer = RETICLE_RADIUS;
  const inner = outer - RETICLE_THICKNESS;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= RETICLE_STEPS; i++) {
    const angle = (Math.PI * 2 * i) / RETICLE_STEPS;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    positions.push(x * inner, 0, z * inner, x * outer, 0, z * outer);
    if (i > 0) {
      const n = positions.length / 3;
      indices.push(n - 4, n - 1, n - 3, n - 4, n - 2, n - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Unit flat strip running from z = 0 to z = 1, width 1 along X, uv.x along length. */
function buildBeamGeometry(): BufferGeometry {
  const positions = new Float32Array([
    -0.5, 0, 0,
     0.5, 0, 0,
    -0.5, 0, 1,
     0.5, 0, 1,
  ]);
  const uvs = new Float32Array([
    0, 0,
    0, 1,
    1, 0,
    1, 1,
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  return geometry;
}
