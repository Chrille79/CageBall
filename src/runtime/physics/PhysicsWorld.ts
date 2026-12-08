import RAPIER from '@dimforge/rapier3d-compat';
import { Signal } from '../../core/Signal';

export interface CollisionStart {
  readonly colliderA: number;
  readonly colliderB: number;
}

/** Physics runs in fixed steps of this length, however fast the screen draws. */
export const FIXED_TIME_STEP = 1 / 60;

/** More steps than this in one frame are dropped, so a long pause does not freeze the game. */
const MAX_STEPS_PER_FRAME = 5;

/**
 * The physics world. Steps the simulation at a fixed rate and tells listeners
 * before and after every step and when two colliders start touching.
 */
export class PhysicsWorld {
  /** Raised right before each physics step. The value is the step length in seconds. */
  readonly beforeStep = new Signal<number>();

  /** Raised right after each physics step. The value is the step length in seconds. */
  readonly afterStep = new Signal<number>();

  /** Raised when two colliders that report collisions start touching. */
  readonly collisionStarted = new Signal<CollisionStart>();

  readonly world: RAPIER.World;

  private readonly events: RAPIER.EventQueue;
  private accumulator = 0;

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_TIME_STEP;
    this.events = new RAPIER.EventQueue(true);
  }

  /** Loads the physics engine and creates an empty world. */
  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld();
  }

  /**
   * Moves the simulation forward by the time of one drawn frame.
   * Returns how far between the last two steps the picture is, from 0 to 1, for smooth drawing.
   */
  advance(frameTime: number): number {
    this.accumulator = Math.min(
      this.accumulator + frameTime,
      FIXED_TIME_STEP * MAX_STEPS_PER_FRAME,
    );

    while (this.accumulator >= FIXED_TIME_STEP) {
      this.accumulator -= FIXED_TIME_STEP;
      this.beforeStep.emit(FIXED_TIME_STEP);
      this.world.step(this.events);
      this.events.drainCollisionEvents((colliderA, colliderB, started) => {
        if (started) {
          this.collisionStarted.emit({ colliderA, colliderB });
        }
      });
      this.afterStep.emit(FIXED_TIME_STEP);
    }

    return this.accumulator / FIXED_TIME_STEP;
  }
}
