import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu';
import { color } from 'three/tsl';
import type { Rgb } from '../../content/palette';
import { markerSettings } from '../../content/settings/match';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms } from '../settings/settingUniforms';
import type { HumanController } from './HumanController';

const STEPS_AROUND = 64;
const DEGREES_TO_RADIANS = Math.PI / 180;

/** The settings that change the ring's shape, so that it has to be built again. */
const SHAPE_KEYS = new Set(['radius', 'thickness', 'gaps', 'gapSize']);

/**
 * A glowing ring on the grass around the player a person is steering, so you always see who you are.
 */
export class ControlMarker {
  /** Add this to the scene. */
  readonly mesh: Mesh;

  private readonly look;
  private readonly controller: HumanController;
  private popTimeLeft = 0;
  private readonly unsubscribe: (() => void)[] = [];

  constructor(settings: SettingsStore, controller: HumanController, teamColor: Rgb) {
    this.look = settings.values(markerSettings);
    this.controller = controller;

    // Drawn with the see-through things, after the grass. Otherwise the grass, which lies
    // at almost the same height, can be drawn on top of the ring and hide it.
    const material = new MeshBasicNodeMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    material.colorNode = color(glowColor(teamColor)).mul(settingUniforms(settings, markerSettings).glow);
    this.mesh = new Mesh(this.buildRing(), material);
    this.mesh.name = 'Control Ring';

    // The ring starts large and shrinks onto the new player, so a switch is easy to see.
    this.unsubscribe.push(
      controller.playerChanged.subscribe(() => {
        this.popTimeLeft = this.look.popTime;
      }),
    );

    this.unsubscribe.push(
      settings.changed.subscribe((change) => {
        if (change.groupId === markerSettings.id && SHAPE_KEYS.has(change.key)) {
          this.mesh.geometry.dispose();
          this.mesh.geometry = this.buildRing();
        }
      }),
    );
  }

  /** Takes the ring away for good. Call when the person no longer plays. */
  dispose(): void {
    this.unsubscribe.forEach((stop) => stop());
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }

  /** Call once per drawn frame, after the players have moved. */
  update(deltaTime: number): void {
    const position = this.controller.player.root.position;
    this.mesh.position.set(position.x, this.look.height, position.z);
    this.mesh.rotation.y += this.look.spinSpeed * DEGREES_TO_RADIANS * deltaTime;

    this.popTimeLeft = Math.max(0, this.popTimeLeft - deltaTime);
    const left = this.look.popTime > 0 ? this.popTimeLeft / this.look.popTime : 0;
    this.mesh.scale.setScalar(1 + (this.look.popSize - 1) * left * left);
  }

  /** Builds the flat ring, as one arc for every stretch between two openings. */
  private buildRing(): BufferGeometry {
    const { radius, thickness, gapSize } = this.look;
    const gaps = Math.round(this.look.gaps);
    const inner = Math.max(0, radius - thickness);
    const arcs = Math.max(1, gaps);
    const arcAngle = (Math.PI * 2) / arcs;
    const drawn = gaps > 0 ? arcAngle * (1 - gapSize) : arcAngle;
    const steps = Math.max(2, Math.floor(STEPS_AROUND / arcs));

    const positions: number[] = [];
    const indices: number[] = [];
    for (let arc = 0; arc < arcs; arc++) {
      for (let i = 0; i <= steps; i++) {
        const angle = arc * arcAngle + (drawn * i) / steps;
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        positions.push(x * inner, 0, z * inner, x * radius, 0, z * radius);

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
