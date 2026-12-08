import RAPIER from '@dimforge/rapier3d-compat';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import { computeArenaBoxes } from '../../core/arena/ArenaLayout';
import type { ArenaSurfaceKind } from '../../core/arena/ArenaSurfaceKind';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/**
 * The invisible collision boxes of the arena: floor, boards, energy field and goals.
 * Core works out where they go, this class only puts them into the physics world.
 */
export class ArenaColliders {
  private readonly physics: PhysicsWorld;
  private readonly body: RAPIER.RigidBody;
  private readonly kinds = new Map<number, ArenaSurfaceKind>();

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  /** Which kind of arena surface a collider is, or undefined when it is not part of the arena. */
  surfaceOf(colliderHandle: number): ArenaSurfaceKind | undefined {
    return this.kinds.get(colliderHandle);
  }

  /** Throws away the old boxes and builds new ones for the given measurements. */
  rebuild(dimensions: ArenaDimensions): void {
    const world = this.physics.world;
    for (const handle of this.kinds.keys()) {
      const collider = world.getCollider(handle);
      if (collider) {
        world.removeCollider(collider, false);
      }
    }
    this.kinds.clear();

    for (const box of computeArenaBoxes(dimensions)) {
      const halfYaw = (box.yawDegrees * Math.PI) / 360;
      // Neutral surface: no bounce and friction 1, so the ball's own settings
      // alone decide how it bounces and slides.
      const description = RAPIER.ColliderDesc.cuboid(box.size.x / 2, box.size.y / 2, box.size.z / 2)
        .setTranslation(box.center.x, box.center.y, box.center.z)
        .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) })
        .setRestitution(0)
        .setFriction(1);
      const collider = world.createCollider(description, this.body);
      this.kinds.set(collider.handle, box.kind);
    }
  }
}
