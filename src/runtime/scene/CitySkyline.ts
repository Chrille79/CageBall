import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { palette, type Rgb } from '../../content/palette';
import { citySettings, graphicsSettings } from '../../content/settings/look';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import { generateCityBuildings, type BuildingAccent } from '../../core/arena/CityLayout';
import type { SettingsStore } from '../../core/settings/Settings';
import { settingUniforms } from '../settings/settingUniforms';
import { createCityBuildingMaterial } from './materials/cityBuildingMaterial';

const MAX_ACCENTS = 280;

const tempPos = new Vector3();
const tempScale = new Vector3();
const tempQuat = new Quaternion();
const tempMatrix = new Matrix4();
const tempColor = new Color();

function accentRgb(kind: BuildingAccent): Rgb | undefined {
  switch (kind) {
    case 'teal':
      return palette.cityAccentTeal;
    case 'orange':
      return palette.cityAccentOrange;
    case 'magenta':
      return palette.cityAccentMagenta;
    case 'none':
      return undefined;
  }
}

/**
 * Futuristic night city skyline surrounding the floating arena.
 * Uses just two static InstancedMeshes (skyscraper bodies + glowing rooftop trims & signs)
 * with zero per-frame CPU updates, toggled on/off by `graphicsSettings.city`.
 */
export class CitySkyline {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly look;
  private readonly graphics;
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly buildingMaterial;
  private readonly accentMaterial: MeshBasicMaterial;

  private buildingsMesh: InstancedMesh | undefined;
  private accentsMesh: InstancedMesh | undefined;
  private accentColors: Rgb[] = [];

  constructor(settings: SettingsStore) {
    this.look = settings.values(citySettings);
    this.graphics = settings.values(graphicsSettings);
    this.group.name = 'City Skyline';

    const uniforms = settingUniforms(settings, citySettings);
    this.buildingMaterial = createCityBuildingMaterial({
      windowGlow: uniforms.windowGlow,
      fogBlend: uniforms.fogBlend,
    });
    this.accentMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      fog: false,
    });

    settings.changed.subscribe((change) => {
      if (change.groupId === graphicsSettings.id && change.key === 'city') {
        this.applyVisibility();
      } else if (change.groupId === citySettings.id && change.key === 'accentGlow') {
        this.syncAccentColors();
      }
    });
  }

  /** Rebuilds the skyline safely around the current arena size. */
  rebuild(dimensions: ArenaDimensions): void {
    this.clearMeshes();

    const buildings = generateCityBuildings(dimensions.length, dimensions.width);

    const buildingsMesh = new InstancedMesh(this.box, this.buildingMaterial, buildings.length);
    buildingsMesh.name = 'City Buildings';
    buildingsMesh.frustumCulled = false;

    const accentMatrices: Matrix4[] = [];
    this.accentColors = [];

    const pushAccent = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rgb: Rgb,
    ): void => {
      if (accentMatrices.length >= MAX_ACCENTS) {
        return;
      }
      const m = new Matrix4();
      tempPos.set(x, y, z);
      tempScale.set(sx, sy, sz);
      m.compose(tempPos, tempQuat, tempScale);
      accentMatrices.push(m);
      this.accentColors.push(rgb);
    };

    tempQuat.identity();
    buildings.forEach((b, index) => {
      const height = b.topY - b.bottomY;
      const centerY = (b.topY + b.bottomY) * 0.5;
      tempPos.set(b.x, centerY, b.z);
      tempScale.set(b.width, height, b.depth);
      tempMatrix.compose(tempPos, tempQuat, tempScale);
      buildingsMesh.setMatrixAt(index, tempMatrix);

      const rgb = accentRgb(b.accent);
      if (!rgb) {
        return;
      }

      const faceX = b.x > 0 ? -1 : 1;
      const faceZ = b.z > 0 ? -1 : 1;
      pushAccent(
        b.x,
        b.topY - 0.6,
        b.z + faceZ * (b.depth * 0.5 + 0.12),
        b.width + 0.25,
        0.55,
        0.24,
        rgb,
      );
      pushAccent(
        b.x + faceX * (b.width * 0.5 + 0.12),
        b.topY - 0.6,
        b.z,
        0.24,
        0.55,
        b.depth + 0.25,
        rgb,
      );

      if (b.hasSign) {
        const signHeight = Math.min(18, Math.max(7, (b.topY + 12) * 0.45));
        const signY = b.topY - signHeight * 0.5 - 3;
        if (Math.abs(b.x) > Math.abs(b.z)) {
          pushAccent(
            b.x + faceX * (b.width * 0.5 + 0.22),
            signY,
            b.z + b.signSide * b.depth * 0.22,
            0.22,
            signHeight,
            2.2,
            rgb,
          );
        } else {
          pushAccent(
            b.x + b.signSide * b.width * 0.22,
            signY,
            b.z + faceZ * (b.depth * 0.5 + 0.22),
            2.2,
            signHeight,
            0.22,
            rgb,
          );
        }
      }
    });
    buildingsMesh.instanceMatrix.needsUpdate = true;
    this.buildingsMesh = buildingsMesh;
    this.group.add(buildingsMesh);

    if (accentMatrices.length > 0) {
      const accentsMesh = new InstancedMesh(this.box, this.accentMaterial, accentMatrices.length);
      accentsMesh.name = 'City Accents';
      accentsMesh.frustumCulled = false;
      accentMatrices.forEach((matrix, i) => accentsMesh.setMatrixAt(i, matrix));
      accentsMesh.instanceMatrix.needsUpdate = true;
      this.accentsMesh = accentsMesh;
      this.syncAccentColors();
      this.group.add(accentsMesh);
    }

    this.applyVisibility();
  }

  private syncAccentColors(): void {
    if (!this.accentsMesh) {
      return;
    }
    const glow = this.look.accentGlow;
    this.accentColors.forEach((rgb, i) => {
      tempColor.setRGB(rgb[0] * glow, rgb[1] * glow, rgb[2] * glow);
      this.accentsMesh!.setColorAt(i, tempColor);
    });
    if (this.accentsMesh.instanceColor) {
      this.accentsMesh.instanceColor.needsUpdate = true;
    }
  }

  private applyVisibility(): void {
    this.group.visible = this.graphics.city >= 0.5;
  }

  private clearMeshes(): void {
    if (this.buildingsMesh) {
      this.group.remove(this.buildingsMesh);
      this.buildingsMesh.dispose();
      this.buildingsMesh = undefined;
    }
    if (this.accentsMesh) {
      this.group.remove(this.accentsMesh);
      this.accentsMesh.dispose();
      this.accentsMesh = undefined;
    }
  }
}
