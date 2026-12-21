import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type BufferGeometry,
} from 'three/webgpu';
import { palette } from '../../content/palette';
import { arenaLookSettings, floodlightSettings, graphicsSettings } from '../../content/settings/look';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import type { SettingsStore } from '../../core/settings/Settings';
import { glowColor, settingUniforms, surfaceColor } from '../settings/settingUniforms';
import { createLightConeMaterial } from './materials/lightConeMaterial';

const UP = new Vector3(0, 1, 0);
const PLATFORM_TOP = -0.02;

/**
 * Four stylized stadium floodlight towers anchored to the four corners of the platform,
 * each topped with a warm glowing lamp head and a soft volumetric light cone aimed onto the pitch.
 */
export class FloodlightTowers {
  /** Add this to the scene. */
  readonly group = new Group();

  private readonly arenaLook;
  private readonly look;
  private readonly graphics;
  private readonly steelMaterial: MeshStandardMaterial;
  private readonly headMaterial: MeshStandardMaterial;
  private readonly lampMaterial: MeshStandardMaterial;
  private readonly accentOrange: MeshStandardMaterial;
  private readonly accentTeal: MeshStandardMaterial;
  private readonly coneMaterial;

  private readonly geometries: BufferGeometry[] = [];
  private readonly cones: Mesh[] = [];

  constructor(settings: SettingsStore) {
    this.arenaLook = settings.values(arenaLookSettings);
    this.look = settings.values(floodlightSettings);
    this.graphics = settings.values(graphicsSettings);
    this.group.name = 'Floodlight Towers';

    this.steelMaterial = new MeshStandardMaterial({
      color: surfaceColor(palette.platform),
      metalness: 0.35,
      roughness: 0.42,
    });
    this.headMaterial = new MeshStandardMaterial({
      color: surfaceColor(palette.board),
      metalness: 0.3,
      roughness: 0.38,
    });
    this.lampMaterial = new MeshStandardMaterial({
      color: surfaceColor(palette.floodlight),
      emissive: glowColor(palette.floodlightLamp),
      roughness: 0.2,
    });
    this.accentOrange = new MeshStandardMaterial({
      color: surfaceColor(palette.panelOrange),
      emissive: glowColor(palette.panelOrangeGlow),
      roughness: 0.35,
    });
    this.accentTeal = new MeshStandardMaterial({
      color: surfaceColor(palette.panelTeal),
      emissive: glowColor(palette.panelTealGlow),
      roughness: 0.35,
    });

    const uniforms = settingUniforms(settings, floodlightSettings);
    this.coneMaterial = createLightConeMaterial({
      color: glowColor(palette.floodlightCone),
      intensity: uniforms.beamIntensity,
      lengthFade: uniforms.beamFade,
      edgeSoftness: uniforms.edgeSoftness,
    });

    this.applyGlow();
    settings.changed.subscribe((change) => {
      if (
        change.groupId === floodlightSettings.id &&
        (change.key === 'lampGlow' || change.key === 'beamIntensity')
      ) {
        this.applyGlow();
      } else if (change.groupId === arenaLookSettings.id && change.key === 'panelGlow') {
        this.applyGlow();
      } else if (change.groupId === graphicsSettings.id && change.key === 'floodlights') {
        this.applyGlow();
      }
    });
  }

  /** Rebuilds the four towers to match the current arena dimensions and tower settings. */
  rebuild(dimensions: ArenaDimensions): void {
    this.clear();

    const halfLength = dimensions.length * 0.5;
    const halfWidth = dimensions.width * 0.5;
    const cornerRadius = Math.min(dimensions.cornerRadius, Math.min(halfLength, halfWidth) * 0.45);
    const diagRadius =
      cornerRadius + this.arenaLook.boardThickness + Math.max(0.7, this.arenaLook.platformMargin * 0.55);

    const height = this.look.height;
    const beamLength = this.look.beamLength;
    const beamSpread = this.look.beamSpread;

    const baseGeo = this.track(new CylinderGeometry(0.65, 0.92, 1.35, 8));
    const headGeo = this.track(new BoxGeometry(3.4, 1.25, 0.65));
    const visorGeo = this.track(new BoxGeometry(3.6, 0.16, 0.9));
    const bulbGeo = this.track(new BoxGeometry(0.72, 0.42, 0.12));
    const coneGeo = this.track(new CylinderGeometry(1.35, beamSpread, beamLength, 24, 1, true));
    // Shift cone so its narrow lamp end sits at local origin and opens along -Y.
    coneGeo.translate(0, -beamLength * 0.5, 0);

    const corners: readonly (readonly [1 | -1, 1 | -1])[] = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];

    for (const [sx, sz] of corners) {
      const baseX = sx * (halfLength - cornerRadius + diagRadius * Math.SQRT1_2);
      const baseZ = sz * (halfWidth - cornerRadius + diagRadius * Math.SQRT1_2);
      const basePos = new Vector3(baseX, PLATFORM_TOP, baseZ);

      // Lean the mast gently inward toward the pitch so the lamp overhangs the corner.
      const lean = 1.4;
      const topPos = new Vector3(
        baseX - sx * lean * Math.SQRT1_2,
        height,
        baseZ - sz * lean * Math.SQRT1_2,
      );

      // Chunky base pedestal anchored on the platform.
      const pedestal = new Mesh(baseGeo, this.steelMaterial);
      pedestal.position.set(basePos.x, PLATFORM_TOP + 0.65, basePos.z);
      pedestal.receiveShadow = true;
      this.group.add(pedestal);

      // Tapered angled pylon shaft.
      const shaftVec = topPos.clone().sub(basePos);
      const shaftLen = shaftVec.length();
      const shaftGeo = this.track(new CylinderGeometry(0.28, 0.5, shaftLen, 8));
      const shaft = new Mesh(shaftGeo, this.steelMaterial);
      shaft.position.copy(basePos).addScaledVector(shaftVec, 0.5);
      shaft.quaternion.setFromUnitVectors(UP, shaftVec.clone().normalize());
      this.group.add(shaft);

      // Glowing accent stripe on the inner face of the pylon (orange on home side, teal on away side).
      const accentMat = sx < 0 ? this.accentOrange : this.accentTeal;
      const stripeGeo = this.track(new BoxGeometry(0.14, shaftLen * 0.72, 0.14));
      const stripe = new Mesh(stripeGeo, accentMat);
      const inwardDir = new Vector3(-sx, 0, -sz).normalize();
      stripe.position
        .copy(basePos)
        .addScaledVector(shaftVec, 0.52)
        .addScaledVector(inwardDir, 0.36);
      stripe.quaternion.copy(shaft.quaternion);
      this.group.add(stripe);

      // Lamp head aimed down onto the pitch (crossing over the penalty box and midfield).
      const aimTarget = new Vector3(sx * halfLength * 0.3, 0, 0);
      const headGroup = new Group();
      headGroup.position.copy(topPos);
      headGroup.lookAt(aimTarget);

      const housing = new Mesh(headGeo, this.headMaterial);
      headGroup.add(housing);

      // Top brow visor for a chunky, stylized floodlight silhouette.
      const visor = new Mesh(visorGeo, this.steelMaterial);
      visor.position.set(0, 0.65, 0.12);
      headGroup.add(visor);

      // 3x2 cluster of glowing stadium lamp pods (matching the arena concept art).
      for (const col of [-0.95, 0, 0.95]) {
        for (const row of [-0.28, 0.28]) {
          const bulb = new Mesh(bulbGeo, this.lampMaterial);
          bulb.position.set(col, row, 0.34);
          headGroup.add(bulb);
        }
      }

      // Volumetric light cone pointing from the lamp face along +Z (rotate -Y to +Z via -PI/2 around X).
      const cone = new Mesh(coneGeo, this.coneMaterial);
      cone.position.set(0, 0, 0.36);
      cone.rotation.x = -Math.PI * 0.5;
      cone.renderOrder = 2;
      cone.frustumCulled = false;
      headGroup.add(cone);
      this.cones.push(cone);

      this.group.add(headGroup);
    }

    this.applyGlow();
  }

  private applyGlow(): void {
    const mode = Math.round(this.graphics.floodlights);
    this.group.visible = mode >= 1;
    this.lampMaterial.emissiveIntensity = this.look.lampGlow;
    const panelGlow = this.arenaLook.panelGlow;
    this.accentOrange.emissiveIntensity = panelGlow;
    this.accentTeal.emissiveIntensity = panelGlow;
    const showCones = mode >= 2 && this.look.beamIntensity > 0.001;
    for (const cone of this.cones) {
      cone.visible = showCones;
    }
  }

  private track<T extends BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private clear(): void {
    this.group.clear();
    this.cones.length = 0;
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    this.geometries.length = 0;
  }
}
