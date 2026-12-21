import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three/webgpu';
import { cameraPosition, color, distance, float, min, mix, positionWorld, smoothstep } from 'three/tsl';
import { goalNet, palette } from '../../content/palette';
import {
  arenaLookSettings,
  energyFieldSettings,
  floodlightSettings,
  graphicsSettings,
  pitchLookSettings,
} from '../../content/settings/look';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms, surfaceColor } from '../settings/settingUniforms';
import { ArenaOutline, distancesAlong, pointAlong } from './ArenaOutline';
import { MeshBuilder, at } from './MeshBuilder';
import type { FieldHitNodes } from './materials/hexFieldMaterial';
import { createHexFieldMaterial } from './materials/hexFieldMaterial';
import { createPitchMaterial } from './materials/pitchMaterial';

/** The platform's top sits a hair below the grass so the two never flicker against each other. */
const PLATFORM_TOP = -0.02;

const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const inward = (point: Vector3): Vector3 => new Vector3(-point.x, 0, -point.z);
const outward = (point: Vector3): Vector3 => new Vector3(point.x, 0, point.z);
const upward = (): Vector3 => UP;
const downward = (): Vector3 => DOWN;
const outwardAndDown = (point: Vector3): Vector3 => outward(point).normalize().add(DOWN);

/**
 * Builds the parts of the arena's look that depend on its shape: the grass, the boards with
 * their glowing panels, the platform under the pitch, the energy field and the goals.
 * Everything is generated as meshes that follow the rounded corners of the pitch, and is
 * thrown away and built again when a measurement changes.
 */
export class ArenaVisuals {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly look;
  private readonly fieldLook;
  private readonly geometries: BufferGeometry[] = [];
  private readonly pitch;
  private readonly board: MeshStandardMaterial;
  private readonly platform: MeshStandardMaterial;
  private readonly glowing: MeshStandardMaterial[];
  private readonly panelOrange: MeshStandardMaterial;
  private readonly panelTeal: MeshStandardMaterial;
  private readonly fieldWall: Material;
  private readonly fieldRoof: Material;
  private readonly goalFrame: Material;
  private readonly goalNetMaterial: Material;
  private readonly bar = new CylinderGeometry(0.5, 0.5, 1, 12);

  constructor(settings: SettingsStore, hits: FieldHitNodes) {
    this.look = settings.values(arenaLookSettings);
    this.fieldLook = settings.values(energyFieldSettings);
    this.group.name = 'Arena';

    const floodlights = settingUniforms(settings, floodlightSettings);
    const graphics = settingUniforms(settings, graphicsSettings);
    this.pitch = createPitchMaterial(
      settingUniforms(settings, pitchLookSettings),
      floodlights.pitchContrast,
      graphics.grassDetail,
    );
    this.board = new MeshStandardMaterial({
      color: surfaceColor(palette.board),
      metalness: 0.2,
      roughness: 0.45,
    });
    this.platform = new MeshStandardMaterial({
      color: surfaceColor(palette.platform),
      metalness: 0.2,
      roughness: 0.4,
    });
    this.panelOrange = new MeshStandardMaterial({
      color: surfaceColor(palette.panelOrange),
      emissive: glowColor(palette.panelOrangeGlow),
      roughness: 0.4,
    });
    this.panelTeal = new MeshStandardMaterial({
      color: surfaceColor(palette.panelTeal),
      emissive: glowColor(palette.panelTealGlow),
      roughness: 0.4,
    });
    this.glowing = [this.panelOrange, this.panelTeal];

    const field = settingUniforms(settings, energyFieldSettings);
    const fieldCommon = {
      edgeColor: glowColor(palette.fieldEdge),
      fillColor: glowColor(palette.fieldFill),
      hexSize: field.hexSize,
      edgeWidth: field.edgeWidth,
      shimmerStrength: field.shimmerStrength,
      shimmerSpeed: field.shimmerSpeed,
      hits: {
        ...hits,
        rippleColor: glowColor(palette.fieldRipple),
        rippleSpeed: field.rippleSpeed,
        rippleWidth: field.rippleWidth,
        rippleDuration: field.rippleDuration,
        hitFlash: field.hitFlash,
        hitFlashRadius: field.hitFlashRadius,
      },
    };
    this.fieldWall = createHexFieldMaterial({
      ...fieldCommon,
      edgeStrength: field.edgeStrength,
      fillStrength: field.fillStrength,
      topFade: field.topFade,
      baseGlow: field.baseGlow,
      nearFadeStart: field.nearFadeStart,
      nearFadeEnd: field.nearFadeEnd,
    });
    this.fieldRoof = createHexFieldMaterial({
      ...fieldCommon,
      edgeStrength: field.edgeStrength.mul(field.roofVisibility),
      fillStrength: field.fillStrength.mul(field.roofVisibility),
    });

    // The goals turn see-through close to the camera, so the nearest goal never hides the game.
    const arenaLook = settingUniforms(settings, arenaLookSettings);
    const fadeStart = min(arenaLook.goalNearFadeStart, arenaLook.goalNearFadeEnd.sub(0.01));
    const goalFade = smoothstep(
      fadeStart,
      arenaLook.goalNearFadeEnd,
      distance(cameraPosition, positionWorld),
    );
    const frame = new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.1, transparent: true });
    frame.colorNode = color(surfaceColor(palette.goalFrame));
    frame.emissiveNode = color(glowColor(palette.goalFrameGlow));
    frame.opacityNode = mix(arenaLook.goalNearVisibility, float(1), goalFade);
    this.goalFrame = frame;
    this.goalNetMaterial = createHexFieldMaterial({
      edgeColor: glowColor(palette.netEdge),
      fillColor: glowColor(palette.netFill),
      ...goalNet,
      nearFadeStart: arenaLook.goalNearFadeStart,
      nearFadeEnd: arenaLook.goalNearFadeEnd,
      doubleSided: true,
    });

    this.applyGlow();
    settings.changed.subscribe((change) => {
      if (change.groupId === arenaLookSettings.id && change.key === 'panelGlow') {
        this.applyGlow();
      }
    });
  }

  /** Throws away every generated mesh and builds them again for the given measurements. */
  rebuild(dimensions: ArenaDimensions): void {
    this.clear();

    const outline = new ArenaOutline(dimensions);
    const boardHeight = dimensions.boardHeight;
    const fieldHeight = Math.max(dimensions.fieldHeight, boardHeight + 0.1);
    const goalHeight = Math.min(dimensions.goalHeight, fieldHeight);

    this.pitch.setPitchSize(dimensions.length, dimensions.width, outline.cornerRadius);
    this.buildPitch(outline);
    this.buildBoard(outline, boardHeight);
    this.buildPanels(outline, boardHeight);
    this.buildRim(outline, boardHeight);
    this.buildPlatform(outline);
    this.buildField(outline, boardHeight, fieldHeight, goalHeight);
    if (outline.hasGoals) {
      this.buildGoal(outline, goalHeight, dimensions.goalDepth, 1);
      this.buildGoal(outline, goalHeight, dimensions.goalDepth, -1);
    }
  }

  private applyGlow(): void {
    for (const material of this.glowing) {
      material.emissiveIntensity = this.look.panelGlow;
    }
  }

  private buildPitch(outline: ArenaOutline): void {
    // The grass reaches in under the board so no edge can be seen.
    const builder = new MeshBuilder();
    builder.fan(outline.loop(this.look.boardThickness * 0.5, 0, outline.cornerSegments), UP);
    const pitch = this.addMesh('Pitch', builder, this.pitch.material);
    pitch.receiveShadow = true;
  }

  private buildBoard(outline: ArenaOutline, boardHeight: number): void {
    const thickness = this.look.boardThickness;
    const builder = new MeshBuilder();
    const innerLow = outline.wallLoop(0, 0);
    const innerHigh = outline.wallLoop(0, boardHeight);
    const outerHigh = outline.wallLoop(thickness, boardHeight);
    const outerLow = outline.wallLoop(thickness, PLATFORM_TOP);
    builder.band(innerLow, innerHigh, inward, outline.isGoalMouth);
    builder.band(innerHigh, outerHigh, upward, outline.isGoalMouth);
    builder.band(outerHigh, outerLow, outward, outline.isGoalMouth);

    // Close the cut ends of the board on both sides of each goal.
    for (let i = 0; i < innerLow.length; i++) {
      if (!outline.isGoalMouth(i)) {
        continue;
      }

      const next = (i + 1) % innerLow.length;
      const across = at(innerLow, next).clone().sub(at(innerLow, i));
      builder.quad(at(innerLow, i), at(outerLow, i), at(outerHigh, i), at(innerHigh, i), across);
      builder.quad(
        at(innerLow, next),
        at(outerLow, next),
        at(outerHigh, next),
        at(innerHigh, next),
        across.clone().negate(),
      );
    }

    const board = this.addMesh('Board', builder, this.board);
    board.castShadow = true;
    board.receiveShadow = true;
  }

  private buildPanels(outline: ArenaOutline, boardHeight: number): void {
    // The panels sit a little in front of the board, facing the pitch.
    const inset = 0.03;
    const height = boardHeight * this.look.panelHeightFraction;
    const low = outline.wallLoop(-inset, (boardHeight - height) * 0.5);
    const high = outline.wallLoop(-inset, (boardHeight + height) * 0.5);
    const distances = distancesAlong(low);
    const perimeter = distances[distances.length - 1] ?? 0;
    const gap = this.look.panelGap;

    // An even number of panels, so the two colors alternate all the way around.
    let count = Math.max(2, Math.floor(perimeter / (this.look.panelLength + gap)));
    count -= count % 2;
    const slot = perimeter / count;

    const builders = [new MeshBuilder(), new MeshBuilder()] as const;
    for (let i = 0; i < count; i++) {
      const start = i * slot + gap * 0.5;
      const end = (i + 1) * slot - gap * 0.5;
      if (crossesGoalMouth(outline, distances, start, end)) {
        continue;
      }

      addRibbon(builders[i % 2 === 0 ? 0 : 1], low, high, distances, start, end);
    }

    this.addMesh('Panels Orange', builders[0], this.panelOrange);
    this.addMesh('Panels Teal', builders[1], this.panelTeal);
  }

  /** The glowing strip on top of the board, where the energy field begins. */
  private buildRim(outline: ArenaOutline, boardHeight: number): void {
    const size = this.look.rimSize;
    const top = boardHeight + size;
    const builder = new MeshBuilder();
    builder.band(outline.wallLoop(0, boardHeight), outline.wallLoop(0, top), inward, outline.isGoalMouth);
    builder.band(outline.wallLoop(0, top), outline.wallLoop(size, top), upward, outline.isGoalMouth);
    builder.band(
      outline.wallLoop(size, top),
      outline.wallLoop(size, boardHeight),
      outward,
      outline.isGoalMouth,
    );
    this.addMesh('Rim', builder, this.panelTeal);
  }

  private buildPlatform(outline: ArenaOutline): void {
    const look = this.look;
    const segments = Math.max(1, Math.round(look.platformCornerSegments));
    const edge = look.boardThickness + look.platformMargin;
    const lipInner = Math.max(look.boardThickness, edge - look.lipWidth);
    const lipTop = PLATFORM_TOP + look.lipHeight;
    const bottom = PLATFORM_TOP - look.platformThickness;
    const bevel = Math.min(look.platformBevel, look.platformThickness * 0.8);
    const bevelStart = bottom + bevel;
    const loop = (offset: number, y: number): Vector3[] => outline.loop(offset, y, segments);

    const builder = new MeshBuilder();
    builder.fan(loop(lipInner, PLATFORM_TOP), UP);
    builder.band(loop(lipInner, PLATFORM_TOP), loop(lipInner, lipTop), inward);
    builder.band(loop(lipInner, lipTop), loop(edge, lipTop), upward);
    builder.band(loop(edge, lipTop), loop(edge, bevelStart), outward);
    builder.band(loop(edge, bevelStart), loop(edge - bevel, bottom), outwardAndDown);
    builder.fan(loop(edge - bevel, bottom), DOWN);
    const platform = this.addMesh('Platform', builder, this.platform);
    platform.castShadow = true;
    platform.receiveShadow = true;

    const upperY = PLATFORM_TOP - look.platformThickness * 0.2;
    const half = look.trimHeight * 0.5;
    this.buildTrim('Trim Upper', this.panelOrange, loop, edge, upperY - half, upperY + half);
    this.buildTrim(
      'Trim Lower',
      this.panelTeal,
      loop,
      edge,
      bevelStart + 0.05,
      bevelStart + 0.05 + look.trimHeight,
    );
  }

  private buildTrim(
    name: string,
    material: Material,
    loop: (offset: number, y: number) => Vector3[],
    edge: number,
    low: number,
    high: number,
  ): void {
    // Slightly outside the platform wall so the two surfaces never flicker against each other.
    const outset = 0.03;
    const builder = new MeshBuilder();
    builder.band(loop(edge + outset, low), loop(edge + outset, high), outward);
    builder.band(loop(edge, high), loop(edge + outset, high), upward);
    builder.band(loop(edge, low), loop(edge + outset, low), downward);
    this.addMesh(name, builder, material);
  }

  private buildField(
    outline: ArenaOutline,
    boardHeight: number,
    fieldHeight: number,
    goalHeight: number,
  ): void {
    // The wall is built in two layers, so the lower one can leave the goals open.
    const split = outline.hasGoals
      ? Math.max(boardHeight, Math.min(fieldHeight, goalHeight))
      : boardHeight;
    const low = outline.wallLoop(0, boardHeight);
    const middle = outline.wallLoop(0, split);
    const high = outline.wallLoop(0, fieldHeight);
    const distances = distancesAlong(low);
    const perimeter = distances[distances.length - 1] ?? 1;
    const height = fieldHeight - boardHeight;
    const splitHeight = split - boardHeight;
    const splitV = splitHeight / height;

    // Stretch the pattern a tiny bit so a whole number of hexagons fits around the pitch
    // and the pattern has no visible seam where the wall meets itself.
    const hexSize = Math.max(0.01, this.fieldLook.hexSize);
    const stretch = (Math.max(1, Math.round(perimeter / hexSize)) * hexSize) / perimeter;

    const wall = new MeshBuilder();
    for (let i = 0; i < low.length; i++) {
      const next = (i + 1) % low.length;
      const from = distances[i] ?? 0;
      const to = distances[i + 1] ?? 0;
      const facing = inward(at(low, i).clone().add(at(low, next)));
      const corner = (along: number, v: number, meters: number) => ({
        u: along / perimeter,
        v,
        mx: along * stretch,
        my: meters,
      });

      if (!outline.isGoalMouth(i)) {
        wall.quad(
          at(low, i),
          at(low, next),
          at(middle, next),
          at(middle, i),
          facing,
          corner(from, 0, 0),
          corner(to, 0, 0),
          corner(to, splitV, splitHeight),
          corner(from, splitV, splitHeight),
        );
      }

      wall.quad(
        at(middle, i),
        at(middle, next),
        at(high, next),
        at(high, i),
        facing,
        corner(from, splitV, splitHeight),
        corner(to, splitV, splitHeight),
        corner(to, 1, height),
        corner(from, 1, height),
      );
    }
    this.addMesh('Field Wall', wall, this.fieldWall);

    const roof = new MeshBuilder();
    roof.fan(outline.loop(0, fieldHeight, outline.cornerSegments), DOWN);
    this.addMesh('Field Roof', roof, this.fieldRoof);
  }

  /** One goal: a white frame of round bars and a net behind the goal line. `side` is 1 for east, -1 for west. */
  private buildGoal(outline: ArenaOutline, height: number, depth: number, side: number): void {
    const thickness = this.look.goalFrameThickness;
    const half = thickness * 0.5;
    const lineX = side * outline.halfLength;
    const backX = side * (outline.halfLength + depth);
    const postZ = outline.goalHalfWidth + half;
    // The frame stands just behind the goal line and outside the posts' inner edge,
    // so nothing of it sticks out into the opening that the ball flies through.
    const frontX = lineX + side * half;
    const top = height + half;

    for (const z of [postZ, -postZ]) {
      this.addBar(new Vector3(frontX, 0, z), new Vector3(frontX, top, z), thickness);
      this.addBar(new Vector3(backX, 0, z), new Vector3(backX, top, z), thickness);
      this.addBar(new Vector3(frontX, top, z), new Vector3(backX, top, z), thickness);
    }
    this.addBar(new Vector3(frontX, top, -postZ), new Vector3(frontX, top, postZ), thickness);
    this.addBar(new Vector3(backX, top, -postZ), new Vector3(backX, top, postZ), thickness);

    const g = outline.goalHalfWidth;
    const net = new MeshBuilder();
    const point = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const data = (mx: number, my: number) => ({ u: 0, v: 0, mx, my });
    net.quad(
      point(backX, 0, -g),
      point(backX, 0, g),
      point(backX, height, g),
      point(backX, height, -g),
      new Vector3(-side, 0, 0),
      data(-g, 0),
      data(g, 0),
      data(g, height),
      data(-g, height),
    );
    for (const z of [g, -g]) {
      net.quad(
        point(lineX, 0, z),
        point(backX, 0, z),
        point(backX, height, z),
        point(lineX, height, z),
        new Vector3(0, 0, -z),
        data(0, 0),
        data(depth, 0),
        data(depth, height),
        data(0, height),
      );
    }
    net.quad(
      point(lineX, height, -g),
      point(lineX, height, g),
      point(backX, height, g),
      point(backX, height, -g),
      DOWN,
      data(-g, 0),
      data(g, 0),
      data(g, depth),
      data(-g, depth),
    );
    this.addMesh(side > 0 ? 'Goal Net East' : 'Goal Net West', net, this.goalNetMaterial);
  }

  /** A round bar between two points. */
  private addBar(from: Vector3, to: Vector3, thickness: number): void {
    const bar = new Mesh(this.bar, this.goalFrame);
    const along = to.clone().sub(from);
    bar.position.copy(from).addScaledVector(along, 0.5);
    bar.scale.set(thickness, along.length(), thickness);
    bar.quaternion.setFromUnitVectors(UP, along.normalize());
    bar.name = 'Goal Frame';
    this.group.add(bar);
  }

  private addMesh(name: string, builder: MeshBuilder, material: Material): Mesh {
    const geometry = builder.toGeometry();
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    this.group.add(mesh);
    return mesh;
  }

  private clear(): void {
    this.group.clear();
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    this.geometries.length = 0;
  }
}

function crossesGoalMouth(
  outline: ArenaOutline,
  distances: readonly number[],
  start: number,
  end: number,
): boolean {
  for (let i = 0; i < distances.length - 1; i++) {
    if (outline.isGoalMouth(i) && start < (distances[i + 1] ?? 0) && end > (distances[i] ?? 0)) {
      return true;
    }
  }

  return false;
}

/** Adds a strip that follows the loops from one distance along them to another. */
function addRibbon(
  builder: MeshBuilder,
  low: Vector3[],
  high: Vector3[],
  distances: readonly number[],
  start: number,
  end: number,
): void {
  const stops = [
    start,
    ...distances.filter((distance) => distance > start + 0.001 && distance < end - 0.001),
    end,
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stops[i] ?? start;
    const to = stops[i + 1] ?? end;
    const lowA = pointAlong(low, distances, from);
    const lowB = pointAlong(low, distances, to);
    const highA = pointAlong(high, distances, from);
    const highB = pointAlong(high, distances, to);
    builder.quad(lowA, lowB, highB, highA, inward(lowA.clone().add(lowB)));
  }
}
