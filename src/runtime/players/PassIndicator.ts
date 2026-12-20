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
import { palette, type Rgb } from '../../content/palette';
import { markerSettings } from '../../content/settings/match';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms } from '../settings/settingUniforms';
import { bodySized, isPlayerSizeChange } from './bodySize';
import type { HumanController } from './HumanController';

/** Height above the grass so the indicator sits cleanly on top of the pitch. */
const BEAM_HEIGHT = 0.045;
const RING_HEIGHT = 0.05;
const BEAM_WIDTH = 0.28;
const RING_ARCS = 4;
const RING_GAP = 0.28;
const RING_STEPS = 48;

/**
 * Shows where a person's pass is aimed while holding the pass or lofted-pass button:
 * a flowing glowing line along the grass from the player towards the aim point,
 * plus a pulsing target ring under the teammate the pass has locked onto.
 */
export class PassIndicator {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly controller: HumanController;
  private readonly look;
  private readonly groundColor;
  private readonly loftedColor;
  private readonly activeColor;
  private readonly beamStrength = uniform(1);
  private readonly ringStrength = uniform(1);
  private readonly timeUniform = uniform(0);

  private readonly beam: Mesh;
  private readonly ring: Mesh;
  private readonly unsubscribe: (() => void)[] = [];
  private time = 0;

  constructor(settings: SettingsStore, controller: HumanController, teamColor: Rgb) {
    this.controller = controller;
    this.look = bodySized(settings, markerSettings);
    this.groundColor = glowColor(teamColor);
    this.loftedColor = glowColor(palette.passAimLofted);
    this.activeColor = uniform(this.groundColor.clone());
    this.group.name = 'Pass Aim Indicator';
    this.group.visible = false;

    const glowSetting = settingUniforms(settings, markerSettings).glow;

    // Flowing glowing aim strip along +Z (from 0 to 1), scaled to the distance each frame.
    const coord = uv();
    const edge = abs(coord.y.sub(0.5)).mul(2);
    const across = saturate(float(1).sub(edge));
    const strip = across.mul(across);
    const ends = smoothstep(0.0, 0.08, coord.x).mul(smoothstep(1.0, 0.85, coord.x));
    const flow = float(0.72).add(sin(coord.x.mul(18).sub(this.timeUniform.mul(12))).mul(0.28));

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
    this.beam.name = 'Pass Aim Beam';

    const ringMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    ringMaterial.colorNode = this.activeColor.mul(this.ringStrength).mul(glowSetting);

    this.ring = new Mesh(this.buildTargetRing(), ringMaterial);
    this.ring.name = 'Pass Target Ring';

    this.group.add(this.beam, this.ring);

    this.unsubscribe.push(
      settings.changed.subscribe((change) => {
        if (
          isPlayerSizeChange(change) ||
          (change.groupId === markerSettings.id &&
            (change.key === 'radius' || change.key === 'thickness'))
        ) {
          this.ring.geometry.dispose();
          this.ring.geometry = this.buildTargetRing();
        }
      }),
    );
  }

  /** Call once per drawn frame with real seconds. */
  update(deltaTime: number, hidden = false): void {
    this.time += deltaTime;
    this.timeUniform.value = this.time;

    const aim = hidden ? undefined : this.controller.passAim;
    if (!aim) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const isLofted = aim.kind === 'lofted';
    this.activeColor.value.copy(isLofted ? this.loftedColor : this.groundColor);

    const from = this.controller.player.root.position;
    const targetPos = aim.target ? aim.target.root.position : aim.aimPoint;
    const aimX = aim.aimPoint.x;
    const aimZ = aim.aimPoint.z;

    const dx = aimX - from.x;
    const dz = aimZ - from.z;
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
      this.beam.scale.set(BEAM_WIDTH, 1, beamLength);
      this.beamStrength.value = aim.target ? 1.0 : 0.55;
    } else {
      this.beam.visible = false;
    }

    if (aim.target) {
      this.ring.visible = true;
      this.ring.position.set(targetPos.x, RING_HEIGHT, targetPos.z);
      const pulse = 1 + Math.sin(this.time * 10) * 0.07;
      this.ring.scale.setScalar(pulse);
      this.ring.rotation.y = this.time * 1.6;
      this.ringStrength.value = 1.25;
    } else {
      this.ring.visible = false;
    }
  }

  /** Removes the indicator from the scene and frees its GPU resources. */
  dispose(): void {
    for (const stop of this.unsubscribe) {
      stop();
    }
    this.group.removeFromParent();
    this.beam.geometry.dispose();
    (this.beam.material as MeshBasicNodeMaterial).dispose();
    this.ring.geometry.dispose();
    (this.ring.material as MeshBasicNodeMaterial).dispose();
  }

  /** Four-arc reticle ring around the targeted teammate's feet. */
  private buildTargetRing(): BufferGeometry {
    const outer = this.look.radius * 1.12;
    const inner = Math.max(0, outer - this.look.thickness * 1.2);
    const arcAngle = (Math.PI * 2) / RING_ARCS;
    const drawn = arcAngle * (1 - RING_GAP);
    const steps = Math.max(2, Math.floor(RING_STEPS / RING_ARCS));

    const positions: number[] = [];
    const indices: number[] = [];
    for (let arc = 0; arc < RING_ARCS; arc++) {
      for (let i = 0; i <= steps; i++) {
        const angle = arc * arcAngle + (drawn * i) / steps;
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        positions.push(x * inner, 0, z * inner, x * outer, 0, z * outer);

        if (i > 0) {
          const n = positions.length / 3;
          indices.push(n - 4, n - 1, n - 3, n - 4, n - 2, n - 1);
        }
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    return geometry;
  }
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
