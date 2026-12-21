import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three/webgpu';
import { palette, type Rgb } from '../../content/palette';
import { particleSettings } from '../../content/settings/effects';
import { graphicsSettings } from '../../content/settings/look';
import { goalExplosionPush, ParticleSystem } from '../../core/effects/ParticleSystem';
import { attackDirectionOf } from '../../core/match/MatchFlow';
import type { Vec3 } from '../../core/math/Vec3';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import type { Ball } from '../ball/Ball';
import type { Match } from '../match/Match';

const MAX_PARTICLES = 512;
const SHOCKWAVE_DURATION = 0.85;
const FLASH_DURATION = 0.32;
const GOAL_PUSH_RADIUS = 20;
const DUST_INTERVAL = 0.085;

const UP = new Vector3(0, 1, 0);
const tempPos = new Vector3();
const tempScale = new Vector3();
const tempDir = new Vector3();
const tempQuat = new Quaternion();
const tempMatrix = new Matrix4();
const tempColor = new Color();

/** Event raised on a goal explosion so replays can play the exact same explosion again. */
export interface GoalExplosionEvent {
  readonly origin: Vec3;
  readonly inwardX: number;
  readonly color: Rgb;
}

/**
 * GPU-instanced arena particle effects and goal explosion shockwave:
 * - Big colored spark explosion + expanding energy ring + player push on goals
 * - Cyan energy sparks when the ball hits the cage
 * - Impact sparks on tackles, saves, charged shots and bicycle kicks
 * - Subtle turf dust puffs behind sprinting and diving players
 */
export class ArenaParticles {
  /** Add this to the scene. */
  readonly group = new Group();

  /** Raised when a goal explosion fires, so replays can recreate it in slow motion. */
  readonly goalExploded = new Signal<GoalExplosionEvent>();

  private readonly feel;
  private readonly graphics;
  private readonly match: Match;
  private readonly ball: Ball;
  private readonly system = new ParticleSystem(MAX_PARTICLES, 9001);
  private readonly sparksMesh: InstancedMesh;
  private readonly ringMesh: Mesh;
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly flashMesh: Mesh;
  private readonly flashMaterial: MeshBasicMaterial;

  private shockwaveAge = Infinity;
  private shockwaveColor: Rgb = palette.sparkCore;
  private shockwaveMaxRadius = 14;
  private readonly dustTimers = new Map<object, number>();

  constructor(settings: SettingsStore, match: Match, ball: Ball) {
    this.feel = settings.values(particleSettings);
    this.graphics = settings.values(graphicsSettings);
    this.match = match;
    this.ball = ball;
    this.group.name = 'Arena Particles';

    const sparkGeo = new OctahedronGeometry(1, 0);
    const sparkMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparksMesh = new InstancedMesh(sparkGeo, sparkMat, MAX_PARTICLES);
    this.sparksMesh.name = 'Particle Sparks';
    this.sparksMesh.frustumCulled = false;
    this.sparksMesh.renderOrder = 3;

    // Pre-initialize instanceColor and matrices so WebGPU and WebGL2 bind the color buffer from frame 0.
    tempMatrix.makeScale(0, 0, 0);
    tempColor.setRGB(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.sparksMesh.setMatrixAt(i, tempMatrix);
      this.sparksMesh.setColorAt(i, tempColor);
    }
    this.sparksMesh.instanceMatrix.needsUpdate = true;
    if (this.sparksMesh.instanceColor) {
      this.sparksMesh.instanceColor.needsUpdate = true;
    }
    this.sparksMesh.count = 0;

    this.ringMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    this.ringMesh = new Mesh(new TorusGeometry(1, 0.065, 10, 48), this.ringMaterial);
    this.ringMesh.name = 'Goal Shockwave Ring';
    this.ringMesh.visible = false;
    this.ringMesh.renderOrder = 3;

    this.flashMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.flashMesh = new Mesh(new SphereGeometry(1, 16, 12), this.flashMaterial);
    this.flashMesh.name = 'Goal Explosion Flash';
    this.flashMesh.visible = false;
    this.flashMesh.renderOrder = 3;

    this.group.add(this.sparksMesh, this.ringMesh, this.flashMesh);
    this.listen();
  }

  /** Removes every active particle and shockwave immediately (on kickoff or replay cut). */
  clear(): void {
    this.system.clear();
    this.shockwaveAge = Infinity;
    this.sparksMesh.count = 0;
    this.ringMesh.visible = false;
    this.flashMesh.visible = false;
    this.dustTimers.clear();
  }

  /** Fires a goal explosion visual burst at `origin` spraying into the pitch along `inwardX`. */
  triggerGoalExplosion(origin: Vec3, inwardX: number, teamColor: Rgb, applyPush = false): void {
    const qualityScale = this.particleScale();
    const scale = this.feel.strength * this.feel.goalExplosionSize * qualityScale;
    if (scale > 0.01) {
      const burstColor: Rgb = [teamColor[0] * 1.4, teamColor[1] * 1.4, teamColor[2] * 1.4];
      // Main blast of team-colored energy shards shooting out of the goal mouth.
      this.system.emit({
        origin,
        count: Math.min(180, Math.round(95 * scale)),
        direction: { x: inwardX, y: 0.35, z: 0 },
        spread: 0.58,
        minSpeed: 8 * Math.sqrt(scale),
        maxSpeed: 26 * Math.sqrt(scale),
        minLife: 0.55,
        maxLife: 1.35,
        minSize: 0.09,
        maxSize: 0.24 * Math.min(1.5, scale),
        color: burstColor,
        accentColor: palette.sparkCore,
        accentChance: 0.3,
        gravity: 12,
        drag: 1.15,
        bounce: 0.45,
        stretch: 1.6,
        lift: 3,
        spawnRadius: 1.1,
      });

      // Secondary wide halo ring of fast bright sparks radiating sideways across the goal mouth.
      this.system.emit({
        origin,
        count: Math.min(80, Math.round(40 * scale)),
        direction: { x: inwardX * 0.25, y: 0.55, z: 0 },
        spread: 0.92,
        minSpeed: 10,
        maxSpeed: 20,
        minLife: 0.35,
        maxLife: 0.85,
        minSize: 0.07,
        maxSize: 0.16,
        color: palette.sparkCore,
        accentColor: burstColor,
        accentChance: 0.45,
        gravity: 8,
        drag: 1.8,
        bounce: 0.3,
        stretch: 2.0,
        spawnRadius: 0.6,
      });

      this.shockwaveAge = 0;
      this.shockwaveColor = burstColor;
      this.shockwaveMaxRadius = 12 * Math.min(1.8, scale);
      this.ringMesh.position.set(origin.x, origin.y, origin.z);
      // Orient the torus to expand out of the goal mouth into the pitch.
      this.ringMesh.rotation.set(0, Math.PI * 0.5, 0);
      this.flashMesh.position.set(origin.x, origin.y, origin.z);
    }

    if (applyPush && this.feel.goalPush > 0) {
      for (const player of this.match.players) {
        const push = goalExplosionPush(origin, player.position, GOAL_PUSH_RADIUS, this.feel.goalPush);
        if (push.x !== 0 || push.y !== 0 || push.z !== 0) {
          player.push(push);
        }
      }
    }
  }

  /** Emits energy-field bounce sparks at `point` (also called during goal replays). */
  triggerFieldSparks(point: Vec3, strength: number): void {
    const scale = this.feel.strength * this.feel.sparks * this.particleScale();
    if (scale <= 0.01 || strength <= 0.08) {
      return;
    }
    const inward: Vec3 = {
      x: -point.x * 0.06,
      y: point.y > 8 ? -1 : 0.25,
      z: -point.z * 0.08,
    };
    this.system.emit({
      origin: point,
      count: Math.round((8 + strength * 18) * scale),
      direction: inward,
      spread: 0.65,
      minSpeed: 3 + strength * 4,
      maxSpeed: 7 + strength * 11,
      minLife: 0.22,
      maxLife: 0.55,
      minSize: 0.05,
      maxSize: 0.12,
      color: palette.fieldRipple,
      accentColor: palette.sparkCore,
      accentChance: 0.25,
      gravity: 11,
      drag: 2.2,
      bounce: 0.35,
      stretch: 1.8,
      spawnRadius: 0.25,
    });
  }

  /** Advances particles and shockwave by `deltaTime` seconds (in game time or replay time). */
  update(deltaTime: number, emitLiveDust = true): void {
    if (this.graphics.particles < 0.5) {
      if (this.system.count > 0 || this.shockwaveAge < SHOCKWAVE_DURATION) {
        this.clear();
      }
      return;
    }
    if (deltaTime > 0) {
      if (emitLiveDust) {
        this.emitSprintDust(deltaTime);
      }
      this.system.step(deltaTime);
      if (this.shockwaveAge < SHOCKWAVE_DURATION) {
        this.shockwaveAge += deltaTime;
      }
    }

    this.syncInstancedMesh();
    this.syncShockwave();
  }

  private listen(): void {
    this.match.flow.goalScored.subscribe((scorer) => {
      const side = attackDirectionOf(scorer);
      const origin: Vec3 = {
        x: side * (this.match.pitchLength * 0.5 - 0.2),
        y: 1.2,
        z: Math.max(-2.4, Math.min(2.4, this.ball.position.z)),
      };
      const teamColor = this.match.teamOf(scorer).color;
      this.triggerGoalExplosion(origin, -side, teamColor, true);
      this.goalExploded.emit({ origin, inwardX: -side, color: teamColor });
    });

    this.match.flow.kickoff.subscribe(() => this.clear());

    this.ball.energyFieldHit.subscribe(({ info, point }) => {
      this.triggerFieldSparks(point, info.strength);
    });

    this.match.saved.subscribe((keeper) => {
      const scale = this.feel.strength * this.feel.sparks * this.particleScale();
      if (scale <= 0.01) {
        return;
      }
      const teamColor = this.match.teamOf(keeper.team).color;
      this.system.emit({
        origin: { ...this.ball.position },
        count: Math.round(20 * scale),
        spread: 0.95,
        minSpeed: 4,
        maxSpeed: 12,
        minLife: 0.25,
        maxLife: 0.6,
        minSize: 0.06,
        maxSize: 0.14,
        color: [teamColor[0] * 1.4, teamColor[1] * 1.4, teamColor[2] * 1.4],
        accentColor: palette.sparkCore,
        accentChance: 0.4,
        gravity: 13,
        drag: 2.0,
        bounce: 0.35,
        stretch: 1.5,
        lift: 2,
      });
    });

    for (const player of this.match.players) {
      const teamColor = this.match.teamOf(player.team).color;

      player.shotFired.subscribe((charged) => {
        const scale = this.feel.strength * this.feel.sparks * this.particleScale();
        if (scale <= 0.01 || charged < 0.15) {
          return;
        }
        const pos = this.ball.position;
        this.system.emit({
          origin: { x: pos.x, y: Math.max(0.25, pos.y), z: pos.z },
          count: Math.round((8 + charged * 18) * scale),
          direction: this.ball.velocity,
          spread: 0.55,
          minSpeed: 4,
          maxSpeed: 11 + charged * 8,
          minLife: 0.18,
          maxLife: 0.45,
          minSize: 0.05,
          maxSize: 0.12,
          color: palette.ballTrailHot,
          accentColor: palette.sparkCore,
          accentChance: 0.4,
          gravity: 10,
          drag: 2.4,
          bounce: 0.25,
          stretch: 1.9,
        });
      });

      player.logic.bicycleKicked.subscribe(() => {
        const scale = this.feel.strength * this.feel.sparks * this.particleScale();
        if (scale <= 0.01) {
          return;
        }
        const pos = this.ball.position;
        this.system.emit({
          origin: { x: pos.x, y: pos.y, z: pos.z },
          count: Math.round(28 * scale),
          spread: 0.9,
          minSpeed: 5,
          maxSpeed: 15,
          minLife: 0.25,
          maxLife: 0.6,
          minSize: 0.06,
          maxSize: 0.15,
          color: palette.ballTrailHot,
          accentColor: palette.sparkCore,
          accentChance: 0.45,
          gravity: 10,
          drag: 2.0,
          bounce: 0.35,
          stretch: 2.0,
        });
      });

      player.logic.tackled.subscribe(() => {
        const scale = this.feel.strength * this.feel.sparks * this.particleScale();
        if (scale <= 0.01) {
          return;
        }
        const pos = player.position;
        this.system.emit({
          origin: { x: pos.x, y: pos.y + 0.7, z: pos.z },
          count: Math.round(22 * scale),
          spread: 0.95,
          minSpeed: 4,
          maxSpeed: 12,
          minLife: 0.24,
          maxLife: 0.55,
          minSize: 0.06,
          maxSize: 0.14,
          color: [teamColor[0] * 1.3, teamColor[1] * 1.3, teamColor[2] * 1.3],
          accentColor: palette.sparkCore,
          accentChance: 0.4,
          gravity: 15,
          drag: 2.1,
          bounce: 0.3,
          stretch: 1.5,
          lift: 2.5,
        });
      });

      const emitDustBurst = (count: number): void => {
        if (this.graphics.particles < 1.5) {
          return;
        }
        const scale = this.feel.strength * this.feel.turfDust;
        if (scale <= 0.01) {
          return;
        }
        const pos = player.position;
        this.system.emit({
          origin: { x: pos.x, y: 0.12, z: pos.z },
          count: Math.round(count * scale),
          direction: { x: 0, y: 1, z: 0 },
          spread: 0.75,
          minSpeed: 1.5,
          maxSpeed: 4.5,
          minLife: 0.25,
          maxLife: 0.55,
          minSize: 0.06,
          maxSize: 0.13,
          color: palette.turfDust,
          gravity: 8,
          drag: 3.0,
          bounce: 0.1,
          stretch: 0.4,
          spawnRadius: 0.35,
        });
      };

      player.logic.diveStarted.subscribe(() => emitDustBurst(10));
      player.logic.tackleStarted.subscribe(() => emitDustBurst(7));
    }
  }

  private emitSprintDust(deltaTime: number): void {
    if (this.graphics.particles < 1.5) {
      return;
    }
    const scale = this.feel.strength * this.feel.turfDust;
    if (scale <= 0.01 || !this.match.inPlay) {
      return;
    }

    for (const player of this.match.players) {
      if (!player.isSprinting) {
        this.dustTimers.set(player, 0);
        continue;
      }
      const next = (this.dustTimers.get(player) ?? 0) - deltaTime;
      if (next > 0) {
        this.dustTimers.set(player, next);
        continue;
      }
      this.dustTimers.set(player, DUST_INTERVAL / Math.max(0.4, scale));
      const pos = player.position;
      const vel = player.velocity;
      this.system.emit({
        origin: { x: pos.x, y: 0.08, z: pos.z },
        count: Math.max(1, Math.round(2 * scale)),
        direction: { x: -vel.x * 0.25, y: 1, z: -vel.z * 0.25 },
        spread: 0.65,
        minSpeed: 1.2,
        maxSpeed: 3.2,
        minLife: 0.2,
        maxLife: 0.42,
        minSize: 0.05,
        maxSize: 0.1,
        color: palette.turfDust,
        gravity: 7,
        drag: 3.4,
        bounce: 0.1,
        stretch: 0.3,
        spawnRadius: 0.25,
      });
    }
  }

  private particleScale(): number {
    const mode = Math.round(this.graphics.particles);
    if (mode <= 0) return 0;
    if (mode === 1) return 0.45;
    return 1;
  }

  private syncInstancedMesh(): void {
    const count = this.system.count;
    this.sparksMesh.count = count;
    if (count === 0) {
      return;
    }

    const glow = this.feel.glow;
    for (let i = 0; i < count; i++) {
      const p = this.system.at(i);
      const lifeLeft = Math.max(0, 1 - p.age / p.lifetime);
      const fade = lifeLeft * lifeLeft;
      const radius = p.size * (0.35 + 0.65 * lifeLeft);

      const speed = Math.hypot(p.vx, p.vy, p.vz);
      tempPos.set(p.x, p.y, p.z);
      if (speed > 0.3 && p.stretch > 0.05) {
        tempDir.set(p.vx / speed, p.vy / speed, p.vz / speed);
        tempQuat.setFromUnitVectors(UP, tempDir);
        const stretchLen = radius * (1 + Math.min(4.5, speed * 0.16 * p.stretch));
        tempScale.set(radius * 0.72, stretchLen, radius * 0.72);
      } else {
        tempQuat.identity();
        tempScale.set(radius, radius, radius);
      }

      tempMatrix.compose(tempPos, tempQuat, tempScale);
      this.sparksMesh.setMatrixAt(i, tempMatrix);

      const bright = fade * glow;
      tempColor.setRGB(p.r * bright, p.g * bright, p.b * bright);
      this.sparksMesh.setColorAt(i, tempColor);
    }

    this.sparksMesh.instanceMatrix.needsUpdate = true;
    if (this.sparksMesh.instanceColor) {
      this.sparksMesh.instanceColor.needsUpdate = true;
    }
  }

  private syncShockwave(): void {
    if (this.shockwaveAge >= SHOCKWAVE_DURATION) {
      this.ringMesh.visible = false;
      this.flashMesh.visible = false;
      return;
    }

    const glow = this.feel.glow;
    const t = this.shockwaveAge / SHOCKWAVE_DURATION;
    // Fast initial punch, slowing smoothly as the ring expands wide into the cage.
    const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
    const radius = 0.7 + easeOut * this.shockwaveMaxRadius;
    const ringFade = (1 - t) * (1 - t);

    this.ringMesh.visible = true;
    this.ringMesh.scale.set(radius, radius, 1 + easeOut * 1.4);
    this.ringMaterial.color.setRGB(
      this.shockwaveColor[0] * glow * 1.35 * ringFade,
      this.shockwaveColor[1] * glow * 1.35 * ringFade,
      this.shockwaveColor[2] * glow * 1.35 * ringFade,
    );
    this.ringMaterial.opacity = ringFade;

    if (this.shockwaveAge < FLASH_DURATION) {
      const ft = this.shockwaveAge / FLASH_DURATION;
      const fFade = (1 - ft) * (1 - ft);
      const flashRadius = 0.8 + ft * 4.8;
      this.flashMesh.visible = true;
      this.flashMesh.scale.setScalar(flashRadius);
      this.flashMaterial.color.setRGB(
        (this.shockwaveColor[0] * 0.6 + palette.sparkCore[0] * 0.4) * glow * fFade,
        (this.shockwaveColor[1] * 0.6 + palette.sparkCore[1] * 0.4) * glow * fFade,
        (this.shockwaveColor[2] * 0.6 + palette.sparkCore[2] * 0.4) * glow * fFade,
      );
      this.flashMaterial.opacity = fFade * 0.85;
    } else {
      this.flashMesh.visible = false;
    }
  }
}
