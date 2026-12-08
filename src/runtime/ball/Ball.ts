import RAPIER from '@dimforge/rapier3d-compat';
import { Mesh, MeshStandardNodeMaterial, SphereGeometry, Vector3, type Node } from 'three/webgpu';
import {
  color,
  dot,
  float,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  smoothstep,
  step,
  vec3,
} from 'three/tsl';
import { palette } from '../../content/palette';
import { ballLookSettings, ballSettings } from '../../content/settings/ball';
import type { ArenaSurfaceKind } from '../../core/arena/ArenaSurfaceKind';
import { BallBounceTracker } from '../../core/ball/BallBounceTracker';
import type { BounceInfo } from '../../core/ball/BounceInfo';
import type { Vec3 } from '../../core/math/Vec3';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import { BALL_COLLISION_GROUPS } from '../physics/collisionGroups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { glowColor, settingUniforms, surfaceColor } from '../settings/settingUniforms';

/** One bounce of the ball: how hard it was, where it happened and which way the surface faces. */
export interface BallBounce {
  readonly info: BounceInfo;
  readonly point: Vec3;
  readonly normal: Vec3;
}

/** Something that can have the ball at its feet. The ball passes through it while it does. */
export interface BallHolder {
  /** Turns collisions between this holder's body and the ball on or off. */
  setBallCollision(collides: boolean): void;
}

/** After a touch begins, the bounce must show up within this many physics steps to count. */
const STEPS_TO_WAIT_FOR_BOUNCE = 3;

/** A change of speed smaller than this, in meters per second, is not a bounce. */
const MIN_SPEED_CHANGE = 0.3;

/**
 * The match ball. Reads its feel from the ball settings and reports bounces,
 * so sound, camera shake and effects can be hooked up without touching this class.
 */
export class Ball {
  /** Raised for every bounce that counts, on any arena surface. */
  readonly bounced = new Signal<BallBounce>();

  /** Raised in addition to `bounced` when the ball bounces on the energy field. */
  readonly energyFieldHit = new Signal<BallBounce>();

  /** Add this to the scene. */
  readonly mesh: Mesh;

  private readonly feel;
  private readonly physics: PhysicsWorld;
  private readonly body: RAPIER.RigidBody;
  private readonly tracker = new BallBounceTracker();
  private readonly surfaceOf: (colliderHandle: number) => ArenaSurfaceKind | undefined;
  private collider: RAPIER.Collider;
  private currentHolder: BallHolder | undefined;

  private readonly previousPosition = new Vector3();
  private readonly currentPosition = new Vector3();
  private velocityBeforeStep: Vec3 = { x: 0, y: 0, z: 0 };
  private touchedSurface: ArenaSurfaceKind | undefined;
  private stepsLeftToBounce = 0;
  private lastPoint: Vec3 = { x: 0, y: 0, z: 0 };
  private lastNormal: Vec3 = { x: 0, y: 1, z: 0 };

  constructor(
    settings: SettingsStore,
    physics: PhysicsWorld,
    surfaceOf: (colliderHandle: number) => ArenaSurfaceKind | undefined,
  ) {
    this.feel = settings.values(ballSettings);
    this.physics = physics;
    this.surfaceOf = surfaceOf;

    this.mesh = new Mesh(new SphereGeometry(1, 32, 20), createBallMaterial(settings));
    this.mesh.name = 'Ball';
    this.mesh.castShadow = true;

    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false),
    );
    this.collider = this.createCollider();
    this.applySettings();
    this.place({ x: 0, y: this.feel.radius, z: 0 });

    this.tracker.bounced.subscribe((info) =>
      this.bounced.emit({ info, point: this.lastPoint, normal: this.lastNormal }),
    );
    this.tracker.energyFieldHit.subscribe((info) =>
      this.energyFieldHit.emit({ info, point: this.lastPoint, normal: this.lastNormal }),
    );

    settings.changed.subscribe((change) => {
      if (change.groupId === ballSettings.id) {
        this.applySettings();
      }
    });
    physics.beforeStep.subscribe(() => this.beforeStep());
    physics.afterStep.subscribe(() => this.afterStep());
    physics.collisionStarted.subscribe(({ colliderA, colliderB }) => {
      const other =
        colliderA === this.collider.handle
          ? colliderB
          : colliderB === this.collider.handle
            ? colliderA
            : undefined;
      const surface = other === undefined ? undefined : this.surfaceOf(other);
      if (surface) {
        this.touchedSurface = surface;
        this.stepsLeftToBounce = STEPS_TO_WAIT_FOR_BOUNCE;
      }
    });
  }

  /** The ball's radius in meters. */
  get radius(): number {
    return this.feel.radius;
  }

  get position(): Vec3 {
    return this.body.translation();
  }

  get velocity(): Vec3 {
    return this.body.linvel();
  }

  /** Whoever has the ball right now, or undefined when it is free. */
  get holder(): BallHolder | undefined {
    return this.currentHolder;
  }

  /** Gives the ball to a holder. The ball stops colliding with that holder while held. */
  setHolder(holder: BallHolder): void {
    if (this.currentHolder === holder) {
      return;
    }

    this.currentHolder?.setBallCollision(true);
    this.currentHolder = holder;
    holder.setBallCollision(false);
  }

  /** Frees the ball if the given holder is the one who has it. */
  releaseFrom(holder: BallHolder): void {
    if (this.currentHolder !== holder) {
      return;
    }

    holder.setBallCollision(true);
    this.currentHolder = undefined;
  }

  /** Puts the ball at rest at a new place. Used at kickoff. */
  place(position: Vec3): void {
    this.body.setTranslation(position, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.currentPosition.set(position.x, position.y, position.z);
    this.previousPosition.copy(this.currentPosition);
    this.stepsLeftToBounce = 0;
  }

  /** Sends the ball off with the given velocity, in meters per second. */
  kick(velocity: Vec3): void {
    this.body.setLinvel(velocity, true);
  }

  /** Takes speed off the ball. 0 stops it, 1 leaves it as it is. Used when the net catches it. */
  slowDown(speedKept: number): void {
    const velocity = this.body.linvel();
    this.body.setLinvel(
      { x: velocity.x * speedKept, y: velocity.y * speedKept, z: velocity.z * speedKept },
      true,
    );
  }

  /** Steers the ball while a player runs with it. Call every physics step. */
  carry(velocity: Vec3): void {
    this.body.setLinvel(velocity, true);
  }

  /**
   * Moves the drawn ball to where the physics ball is. `blend` is how far between the
   * last two physics steps the picture is, from 0 to 1, which keeps the motion smooth.
   */
  updateVisual(blend: number): void {
    this.mesh.position.lerpVectors(this.previousPosition, this.currentPosition, blend);
    const rotation = this.body.rotation();
    this.mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
  }

  private createCollider(): RAPIER.Collider {
    const description = RAPIER.ColliderDesc.ball(this.feel.radius)
      // Max bounce means the ball's own value wins against surfaces without bounce.
      // Multiply friction means the ball's own value is used as-is against the arena (friction 1).
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply)
      .setCollisionGroups(BALL_COLLISION_GROUPS)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    return this.physics.world.createCollider(description, this.body);
  }

  private applySettings(): void {
    const feel = this.feel;
    if (this.collider.radius() !== feel.radius) {
      this.physics.world.removeCollider(this.collider, false);
      this.collider = this.createCollider();
    }

    this.collider.setMass(feel.mass);
    this.collider.setRestitution(feel.bounciness);
    this.collider.setFriction(feel.friction);
    this.body.setLinearDamping(feel.airDrag);
    this.body.setAngularDamping(feel.spinDrag);
    this.body.setGravityScale(feel.gravityScale, true);
    this.mesh.scale.setScalar(feel.radius);

    this.tracker.minImpactSpeed = feel.minBounceSpeed;
    this.tracker.fullStrengthSpeed = feel.fullStrengthSpeed;
  }

  private beforeStep(): void {
    const velocity = this.body.linvel();
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (speed > this.feel.maxSpeed) {
      const scale = this.feel.maxSpeed / speed;
      velocity.x *= scale;
      velocity.y *= scale;
      velocity.z *= scale;
      this.body.setLinvel(velocity, true);
    }

    this.velocityBeforeStep = { x: velocity.x, y: velocity.y, z: velocity.z };
  }

  private afterStep(): void {
    const position = this.body.translation();
    this.previousPosition.copy(this.currentPosition);
    this.currentPosition.set(position.x, position.y, position.z);

    if (this.stepsLeftToBounce <= 0 || !this.touchedSurface) {
      return;
    }
    this.stepsLeftToBounce--;

    // The surface pushed the ball: the change of velocity points straight out of the surface.
    const before = this.velocityBeforeStep;
    const after = this.body.linvel();
    const change = { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z };
    const size = Math.hypot(change.x, change.y, change.z);
    if (size < MIN_SPEED_CHANGE) {
      return;
    }

    const normal = { x: change.x / size, y: change.y / size, z: change.z / size };
    const impactSpeed = -(before.x * normal.x + before.y * normal.y + before.z * normal.z);
    const radius = this.feel.radius;
    this.lastNormal = normal;
    this.lastPoint = {
      x: position.x - normal.x * radius,
      y: position.y - normal.y * radius,
      z: position.z - normal.z * radius,
    };
    this.stepsLeftToBounce = 0;
    this.tracker.report(this.touchedSurface, impactSpeed);
  }
}

/**
 * A ball of hexagons and pentagons, like a classic football: white hexagons, dark pentagons
 * and a seam between them that can glow like the energy field. Drawn by a shader, so the
 * pattern is sharp at any size and turns with the ball.
 */
function createBallMaterial(settings: SettingsStore): MeshStandardNodeMaterial {
  const look = settingUniforms(settings, ballLookSettings);

  // The twelve corners of an icosahedron are the middles of the pentagons,
  // and the middles of its twenty sides are the middles of the hexagons.
  const t = (1 + Math.sqrt(5)) / 2;
  const corners: (readonly [number, number, number])[] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const unit = ([x, y, z]: readonly [number, number, number]) => {
    const size = Math.hypot(x, y, z);
    return vec3(x / size, y / size, z / size);
  };
  const areNeighbors = (a: number, b: number): boolean => {
    const [ax, ay, az] = corners[a] ?? [0, 0, 0];
    const [bx, by, bz] = corners[b] ?? [0, 0, 0];
    return Math.abs(Math.hypot(ax - bx, ay - by, az - bz) - 2) < 0.001;
  };

  const pentagons = corners.map(unit);
  const hexagons: Node<'vec3'>[] = [];
  for (let a = 0; a < corners.length; a++) {
    for (let b = a + 1; b < corners.length; b++) {
      for (let c = b + 1; c < corners.length; c++) {
        if (areNeighbors(a, b) && areNeighbors(b, c) && areNeighbors(a, c)) {
          const [ax, ay, az] = corners[a] ?? [0, 0, 0];
          const [bx, by, bz] = corners[b] ?? [0, 0, 0];
          const [cx, cy, cz] = corners[c] ?? [0, 0, 0];
          hexagons.push(unit([ax + bx + cx, ay + by + cy, az + bz + cz]));
        }
      }
    }
  }

  // Every point of the ball belongs to the closest middle. Where the closest
  // and the second closest are equally near, two patches meet: that is the seam.
  const direction = normalize(positionLocal);
  let closest: Node<'float'> = float(-1);
  let second: Node<'float'> = float(-1);
  let closestPentagon: Node<'float'> = float(-1);
  const consider = (middle: Node<'vec3'>): Node<'float'> => {
    const nearness = dot(direction, middle);
    second = max(second, min(closest, nearness));
    closest = max(closest, nearness);
    return nearness;
  };
  for (const middle of pentagons) {
    closestPentagon = max(closestPentagon, consider(middle));
  }
  for (const middle of hexagons) {
    consider(middle);
  }

  const gap = (closest as Node<'float'>).sub(second);
  const seam = float(1).sub(smoothstep(look.seamWidth, look.seamWidth.add(0.004), gap));
  const pentagon = step((closest as Node<'float'>).sub(0.0001), closestPentagon);

  const material = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0 });
  const patches = mix(
    color(surfaceColor(palette.ball)),
    color(surfaceColor(palette.ballPatch)),
    pentagon,
  );
  material.colorNode = mix(patches, color(surfaceColor(palette.ballSeam)), seam);
  material.emissiveNode = color(glowColor(palette.ballSeamGlow)).mul(seam).mul(look.seamGlow);
  return material;
}
