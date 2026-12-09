import {
  BufferGeometry,
  type Camera,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import { color, uniform } from 'three/tsl';
import { palette, type Rgb } from '../../content/palette';
import { markerSettings } from '../../content/settings/match';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms } from '../settings/settingUniforms';
import { bodySized, isPlayerSizeChange } from './bodySize';
import type { HumanController } from './HumanController';

const STEPS_AROUND = 64;
const DEGREES_TO_RADIANS = Math.PI / 180;

/** The settings that change the ring's shape, so that it has to be built again. */
const SHAPE_KEYS = new Set(['radius', 'thickness', 'gaps', 'gapSize']);

/** The settings that change the sprint bar's shape. */
const BAR_SHAPE_KEYS = new Set(['radius', 'sprintBarGap', 'sprintBarThickness']);

/** How many pieces the sprint bar is built from. Each piece is two triangles. */
const BAR_STEPS = 64;

/**
 * A glowing ring on the grass around the player a person is steering, so you always see who you are.
 * Just outside it, an arc shows how much sprint is left. It is hidden while the bar is full.
 * While the shot button is held, the same arc shows how hard the shot will be instead.
 */
export class ControlMarker {
  /** Add this to the scene. */
  readonly mesh: Mesh;

  /** The sprint bar, which also shows the shot charging. Add this to the scene too. */
  readonly sprintBar: Mesh;

  private readonly barColor = uniform(glowColor(palette.sprintBar));
  private readonly camera: Camera;
  private readonly cameraPosition = new Vector3();

  private readonly look;
  private readonly controller: HumanController;
  private popTimeLeft = 0;
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    settings: SettingsStore,
    controller: HumanController,
    teamColor: Rgb,
    camera: Camera,
  ) {
    this.camera = camera;
    this.look = bodySized(settings, markerSettings);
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

    const barMaterial = new MeshBasicNodeMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    barMaterial.colorNode = this.barColor.mul(settingUniforms(settings, markerSettings).glow);
    this.sprintBar = new Mesh(this.buildBar(), barMaterial);
    this.sprintBar.name = 'Sprint Bar';

    // The ring starts large and shrinks onto the new player, so a switch is easy to see.
    this.unsubscribe.push(
      controller.playerChanged.subscribe(() => {
        this.popTimeLeft = this.look.popTime;
      }),
    );

    this.unsubscribe.push(
      settings.changed.subscribe((change) => {
        const resized = isPlayerSizeChange(change);
        if (resized || (change.groupId === markerSettings.id && SHAPE_KEYS.has(change.key))) {
          this.mesh.geometry.dispose();
          this.mesh.geometry = this.buildRing();
        }
        if (resized || (change.groupId === markerSettings.id && BAR_SHAPE_KEYS.has(change.key))) {
          this.sprintBar.geometry.dispose();
          this.sprintBar.geometry = this.buildBar();
        }
      }),
    );
  }

  /** Takes the ring away for good. Call when the person no longer plays. */
  dispose(): void {
    this.unsubscribe.forEach((stop) => stop());
    for (const mesh of [this.mesh, this.sprintBar]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
  }

  /** Call once per drawn frame, after the players have moved. */
  update(deltaTime: number): void {
    const position = this.controller.player.root.position;
    this.mesh.position.set(position.x, this.look.height, position.z);
    this.mesh.rotation.y += this.look.spinSpeed * DEGREES_TO_RADIANS * deltaTime;

    this.popTimeLeft = Math.max(0, this.popTimeLeft - deltaTime);
    const left = this.look.popTime > 0 ? this.popTimeLeft / this.look.popTime : 0;
    this.mesh.scale.setScalar(1 + (this.look.popSize - 1) * left * left);

    this.updateSprintBar();
  }

  private updateSprintBar(): void {
    const charge = this.controller.shotCharge;
    if (charge.charging) {
      this.showBar(charge.level, charge.level >= 1 ? palette.shotChargeFull : palette.shotCharge);
      return;
    }

    const stamina = this.controller.player.stamina;
    // A full bar is hidden, and so is the bar while the ring pops onto a new player.
    this.sprintBar.visible = stamina.level <= 1 - 1 / BAR_STEPS && this.popTimeLeft <= 0;
    if (this.sprintBar.visible) {
      this.showBar(stamina.level, stamina.exhausted ? palette.sprintBarEmpty : palette.sprintBar);
    }
  }

  /** Shows the bar filled to `level`, from 0 to 1, in the given color. */
  private showBar(level: number, barColor: Rgb): void {
    // At least one piece, so an empty bar still shows a stub instead of vanishing.
    const pieces = Math.max(1, Math.ceil(level * BAR_STEPS));
    this.sprintBar.visible = true;
    const position = this.controller.player.root.position;
    this.sprintBar.position.set(position.x, this.look.height, position.z);
    // Turn the bar so that what is left of it sits on the camera's side of the player.
    this.camera.getWorldPosition(this.cameraPosition);
    this.sprintBar.rotation.y = Math.atan2(
      this.cameraPosition.x - position.x,
      this.cameraPosition.z - position.z,
    );
    this.sprintBar.geometry.setDrawRange(0, pieces * 6);
    this.barColor.value.copy(glowColor(barColor));
  }

  /**
   * Builds the sprint bar as a full ring outside the control ring. The pieces are ordered from
   * the near side (+Z) outwards, one on each side in turn, so drawing only the first ones gives
   * an arc that shrinks evenly towards the near side.
   */
  private buildBar(): BufferGeometry {
    const inner = this.look.radius + this.look.sprintBarGap;
    const outer = inner + this.look.sprintBarThickness;
    const half = BAR_STEPS / 2;

    // For every step around, a pair of corners (inner, outer) on the right side and on the left.
    const positions: number[] = [];
    for (let step = 0; step <= half; step++) {
      const angle = (Math.PI * step) / half;
      for (const side of [1, -1]) {
        const x = Math.sin(angle) * side;
        const z = Math.cos(angle);
        positions.push(x * inner, 0, z * inner, x * outer, 0, z * outer);
      }
    }

    const indices: number[] = [];
    for (let step = 0; step < half; step++) {
      for (const side of [0, 1]) {
        const a = (step * 2 + side) * 2;
        const b = a + 4;
        indices.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    return geometry;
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
