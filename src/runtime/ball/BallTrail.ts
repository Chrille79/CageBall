import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  type Vector3,
} from 'three/webgpu';
import { abs, attribute, color, float, mix, saturate, smoothstep, uv } from 'three/tsl';
import { palette, type Rgb } from '../../content/palette';
import { ballTrailSettings } from '../../content/settings/effects';
import { graphicsSettings } from '../../content/settings/look';
import { BallTrailHistory, ribbonSide } from '../../core/effects/BallTrail';
import type { Vec3 } from '../../core/math/Vec3';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import type { Match } from '../match/Match';
import { glowColor, settingUniforms } from '../settings/settingUniforms';
import type { Ball } from './Ball';

/** Maximum number of spine points kept along the trail. */
const MAX_SAMPLES = 64;

/** Minimum distance between stored spine points, in meters. */
const MIN_SPACING = 0.08;

/** A jump larger than this in one frame (e.g. kickoff) clears the trail instead of stretching it. */
const TELEPORT_DISTANCE = 4;

/** How fast fiery shot heat cools while the ball flies freely, per second. */
const FREE_HEAT_COOL_RATE = 0.55;

/** How fast fiery shot heat cools once someone traps the ball, per second. */
const HELD_HEAT_COOL_RATE = 4;

/** A burst of trail color and heat, raised so replays can show the same trail again. */
export interface BallTrailStyle {
  readonly color: Rgb;
  readonly heat: number;
}

/**
 * Draws a glowing, camera-facing comet ribbon behind the ball.
 * Speed naturally brings the trail out in the kicking team's color;
 * charged shots and bicycle kicks ignite a hotter, brighter fiery core.
 */
export class BallTrail {
  /** Add this to the scene. */
  readonly mesh: Mesh;

  /** Raised when a kick or bounce gives the trail a new color or fiery heat. */
  readonly styled = new Signal<BallTrailStyle>();

  private readonly feel;
  private readonly graphics;
  private readonly ball: Ball;
  private readonly history = new BallTrailHistory(MAX_SAMPLES, MIN_SPACING, TELEPORT_DISTANCE);
  private readonly geometry: BufferGeometry;
  private readonly positions: Float32BufferAttribute;
  private readonly uvs: Float32BufferAttribute;
  private readonly colors: Float32BufferAttribute;
  private readonly strengths: Float32BufferAttribute;
  private readonly heats: Float32BufferAttribute;

  private currentColor: Rgb = palette.ballTrail;
  private currentHeat = 0;

  constructor(settings: SettingsStore, match: Match, ball: Ball) {
    this.feel = settings.values(ballTrailSettings);
    this.graphics = settings.values(graphicsSettings);
    this.ball = ball;

    const maxVertices = MAX_SAMPLES * 2;
    this.positions = new Float32BufferAttribute(new Float32Array(maxVertices * 3), 3);
    this.uvs = new Float32BufferAttribute(new Float32Array(maxVertices * 2), 2);
    this.colors = new Float32BufferAttribute(new Float32Array(maxVertices * 3), 3);
    this.strengths = new Float32BufferAttribute(new Float32Array(maxVertices), 1);
    this.heats = new Float32BufferAttribute(new Float32Array(maxVertices), 1);

    const indices: number[] = [];
    for (let i = 0; i < MAX_SAMPLES - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('uv', this.uvs);
    this.geometry.setAttribute('aColor', this.colors);
    this.geometry.setAttribute('aStrength', this.strengths);
    this.geometry.setAttribute('aHeat', this.heats);
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.mesh = new Mesh(this.geometry, createTrailMaterial(settings));
    this.mesh.name = 'Ball Trail';
    this.mesh.frustumCulled = false;

    for (const player of match.players) {
      const teamColor = match.teamOf(player.team).color;
      player.logic.ballTaken.subscribe(() => {
        this.applyStyle(teamColor, 0);
      });
      player.shotFired.subscribe((charged) => {
        this.applyStyle(teamColor, Math.max(0.25, charged));
      });
      player.logic.bicycleKicked.subscribe(() => {
        this.applyStyle(teamColor, 1);
      });
      player.logic.passed.subscribe(() => {
        this.applyStyle(teamColor, Math.max(this.currentHeat * 0.4, 0.15));
      });
      player.logic.headed.subscribe(() => {
        this.applyStyle(teamColor, Math.max(this.currentHeat * 0.5, 0.25));
      });
    }

    ball.energyFieldHit.subscribe(({ info }) => {
      if (info.strength > 0.35) {
        this.applyStyle(this.currentColor, Math.max(this.currentHeat, info.strength * 0.6));
      }
    });

    match.flow.kickoff.subscribe(() => this.clear());
  }

  /** Sets the trail color and fiery heat directly. Used by replays. */
  setStyle(trailColor: Rgb, heat: number): void {
    this.currentColor = trailColor;
    this.currentHeat = Math.max(0, Math.min(1, heat));
  }

  /** Removes the trail immediately, for example at a kickoff or when a replay begins. */
  clear(): void {
    this.history.clear();
    this.currentColor = palette.ballTrail;
    this.currentHeat = 0;
    this.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }

  /**
   * Advances the trail and rebuilds the camera-facing ribbon around `ball.mesh.position`.
   * `gameDeltaTime` is how far game time moved this frame (including slow motion or replay rate).
   */
  update(gameDeltaTime: number, cameraPosition: Vector3, allowHoldCool = true): void {
    if (this.feel.glow <= 0 || this.graphics.ballTrail < 0.5) {
      this.mesh.visible = false;
      this.geometry.setDrawRange(0, 0);
      return;
    }

    if (gameDeltaTime > 0) {
      const coolRate =
        allowHoldCool && this.ball.holder ? HELD_HEAT_COOL_RATE : FREE_HEAT_COOL_RATE;
      this.currentHeat = Math.max(0, this.currentHeat - gameDeltaTime * coolRate);

      const pos = this.ball.mesh.position;
      this.history.update(
        { x: pos.x, y: pos.y, z: pos.z },
        gameDeltaTime,
        {
          lifetime: this.feel.length,
          minSpeed: this.feel.minSpeed,
          fullSpeed: this.feel.fullSpeed,
          color: this.currentColor,
          heat: this.currentHeat,
        },
      );
    }

    const samples = this.history.samples;
    const count = samples.length;
    if (count < 2) {
      this.mesh.visible = false;
      this.geometry.setDrawRange(0, 0);
      return;
    }

    const lifetime = Math.max(0.01, this.feel.length);
    const baseHalfWidth = this.ball.radius * this.feel.width;
    const chargedBoost = this.feel.chargedBoost;
    const posArray = this.positions.array as Float32Array;
    const uvArray = this.uvs.array as Float32Array;
    const colArray = this.colors.array as Float32Array;
    const strArray = this.strengths.array as Float32Array;
    const heatArray = this.heats.array as Float32Array;

    let anyVisible = false;
    let lastTangent: Vec3 = { x: 1, y: 0, z: 0 };

    for (let i = 0; i < count; i++) {
      const sample = samples[i]!;
      const prev = samples[Math.max(0, i - 1)]!;
      const next = samples[Math.min(count - 1, i + 1)]!;
      let tx = prev.x - next.x;
      let ty = prev.y - next.y;
      let tz = prev.z - next.z;
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-5) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
        lastTangent = { x: tx, y: ty, z: tz };
      } else {
        tx = lastTangent.x;
        ty = lastTangent.y;
        tz = lastTangent.z;
      }

      const toCamera: Vec3 = {
        x: cameraPosition.x - sample.x,
        y: cameraPosition.y - sample.y,
        z: cameraPosition.z - sample.z,
      };
      const side = ribbonSide({ x: tx, y: ty, z: tz }, toCamera);

      const u = i / (count - 1);
      const ageFade = Math.max(0, 1 - sample.age / lifetime);
      const strength = sample.strength * ageFade;
      if (strength > 0.005) {
        anyVisible = true;
      }

      // Comet shape: widest just behind the ball, tapering down cleanly to a point at the tail.
      const heatWiden = 1 + sample.heat * 0.28 * chargedBoost;
      const taper = Math.pow(1 - u, 1.15);
      const halfWidth = baseHalfWidth * heatWiden * taper * (0.35 + 0.65 * Math.min(1, strength));

      const vLeft = i * 2;
      const vRight = vLeft + 1;

      const pLeft = vLeft * 3;
      posArray[pLeft] = sample.x - side.x * halfWidth;
      posArray[pLeft + 1] = sample.y - side.y * halfWidth;
      posArray[pLeft + 2] = sample.z - side.z * halfWidth;

      const pRight = vRight * 3;
      posArray[pRight] = sample.x + side.x * halfWidth;
      posArray[pRight + 1] = sample.y + side.y * halfWidth;
      posArray[pRight + 2] = sample.z + side.z * halfWidth;

      const uLeft = vLeft * 2;
      uvArray[uLeft] = u;
      uvArray[uLeft + 1] = 0;
      const uRight = vRight * 2;
      uvArray[uRight] = u;
      uvArray[uRight + 1] = 1;

      colArray[pLeft] = sample.r;
      colArray[pLeft + 1] = sample.g;
      colArray[pLeft + 2] = sample.b;
      colArray[pRight] = sample.r;
      colArray[pRight + 1] = sample.g;
      colArray[pRight + 2] = sample.b;

      strArray[vLeft] = strength;
      strArray[vRight] = strength;
      heatArray[vLeft] = sample.heat;
      heatArray[vRight] = sample.heat;
    }

    this.mesh.visible = anyVisible;
    if (!anyVisible) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    this.positions.needsUpdate = true;
    this.uvs.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.strengths.needsUpdate = true;
    this.heats.needsUpdate = true;
    this.geometry.setDrawRange(0, (count - 1) * 6);
  }

  private applyStyle(trailColor: Rgb, heat: number): void {
    this.setStyle(trailColor, heat);
    this.styled.emit({ color: this.currentColor, heat: this.currentHeat });
  }
}

function createTrailMaterial(settings: SettingsStore): MeshBasicNodeMaterial {
  const look = settingUniforms(settings, ballTrailSettings);
  const trailColor = attribute('aColor', 'vec3');
  const trailStrength = attribute('aStrength', 'float');
  const trailHeat = attribute('aHeat', 'float');
  const coord = uv();

  // 0 at the ribbon center line, 1 at the left and right edges.
  const edge = abs(coord.y.sub(0.5)).mul(2);
  const across = saturate(float(1).sub(edge));

  // Soft outer glow around a bright, hot core (multiplications avoid pow(0, ...) issues in WGSL).
  const outer = across.mul(across);
  const core = outer.mul(outer);

  // Softly emerge from behind the ball and fade cleanly into nothing at the tail.
  const headFade = smoothstep(0.0, 0.08, coord.x);
  const tail = saturate(float(1).sub(coord.x));
  const tailFade = tail.mul(float(0.35).add(tail.mul(0.65)));
  const envelope = headFade.mul(tailFade).mul(trailStrength);

  const hotColor = color(glowColor(palette.ballTrailHot));
  const coreColor = color(glowColor(palette.ballTrailCore));
  const heatMix = saturate(trailHeat.mul(look.chargedBoost));
  const bodyColor = mix(trailColor, hotColor, heatMix.mul(0.65));

  const glow = bodyColor
    .mul(outer)
    .add(coreColor.mul(core).mul(float(0.45).add(heatMix.mul(0.85))))
    .mul(envelope)
    .mul(look.glow);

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
