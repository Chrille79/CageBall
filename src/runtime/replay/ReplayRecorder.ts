import { Quaternion, type Object3D } from 'three/webgpu';
import type { Rgb } from '../../content/palette';
import type { SoundName } from '../../content/sounds';
import type { Vec3 } from '../../core/math/Vec3';
import type { PlayerCharacter } from '../players/PlayerCharacter';

/** How many recordings per second of game time. Replays blend between them, so this is plenty. */
const FRAMES_PER_SECOND = 60;

/** How many seconds back the recording reaches. Enough for the longest replay the settings allow. */
const KEPT_SECONDS = 16;

/** Position (3) and rotation as a quaternion (4). */
const TRANSFORM_SIZE = 7;

const scratch = new Quaternion();

/** Something that happened that a replay shows again: a sound, a field hit, a trail change, or a goal explosion. */
export type ReplayEvent =
  | { readonly time: number; readonly kind: 'sound'; readonly name: SoundName; readonly loudness: number }
  | { readonly time: number; readonly kind: 'fieldHit'; readonly point: Vec3; readonly strength: number }
  | { readonly time: number; readonly kind: 'trail'; readonly color: Rgb; readonly heat: number }
  | { readonly time: number; readonly kind: 'goalExplosion'; readonly origin: Vec3; readonly inwardX: number; readonly color: Rgb };

/**
 * Remembers how everything looked during the last seconds of play: where the ball and every
 * player were, how they were turned, and how far each animation had come. A replay shows these
 * recordings again instead of running the physics a second time. Time here is game time, which
 * runs slower during slow motion.
 */
export class ReplayRecorder {
  /** The game time of the latest recording, in seconds. */
  clock = 0;

  /** While paused, nothing is recorded. A replay pauses it so that it does not record itself. */
  paused = false;

  private readonly ball: Object3D;
  private readonly figures: readonly PlayerCharacter[];
  private readonly frameSize: number;
  private readonly capacity = FRAMES_PER_SECOND * KEPT_SECONDS;
  private readonly data: Float32Array;
  private readonly times: Float64Array;
  /** Where the oldest recording is in the ring, and how many there are. */
  private start = 0;
  private count = 0;
  private events: ReplayEvent[] = [];

  constructor(ball: Object3D, figures: readonly PlayerCharacter[]) {
    this.ball = ball;
    this.figures = figures;
    let size = TRANSFORM_SIZE;
    for (const figure of figures) {
      size += TRANSFORM_SIZE + figure.poseSize;
    }
    this.frameSize = size;
    this.data = new Float32Array(this.capacity * size);
    this.times = new Float64Array(this.capacity);
  }

  /** How many recordings there are. */
  get frameCount(): number {
    return this.count;
  }

  /** The game time of a recording. 0 is the oldest one. */
  timeOf(frame: number): number {
    return this.times[this.slot(frame)] ?? 0;
  }

  /** Every remembered sound and energy field hit, oldest first. */
  get recordedEvents(): readonly ReplayEvent[] {
    return this.events;
  }

  /** Forgets everything. Called at a kickoff, so a replay never shows the teams lining up. */
  clear(): void {
    this.start = 0;
    this.count = 0;
    this.events = [];
  }

  /** Moves the game clock on. Call once per drawn frame, before the physics. */
  advance(gameDeltaTime: number): void {
    if (!this.paused) {
      this.clock += gameDeltaTime;
    }
  }

  /** Records how everything looks now. Call once per drawn frame, after everything has moved. */
  capture(): void {
    if (this.paused) {
      return;
    }
    const newest = this.count > 0 ? this.timeOf(this.count - 1) : -Infinity;
    if (this.clock - newest < 1 / FRAMES_PER_SECOND) {
      return;
    }

    let frame: number;
    if (this.count < this.capacity) {
      frame = this.slot(this.count);
      this.count++;
    } else {
      frame = this.start;
      this.start = (this.start + 1) % this.capacity;
    }
    this.times[frame] = this.clock;

    let offset = frame * this.frameSize;
    offset = this.writeTransform(this.ball, offset);
    for (const figure of this.figures) {
      offset = this.writeTransform(figure.player.root, offset);
      figure.recordPose(this.data, offset);
      offset += figure.poseSize;
    }

    // Events older than the oldest recording can never be shown again.
    const oldest = this.timeOf(0);
    if (this.events.length > 0 && (this.events[0]?.time ?? oldest) < oldest) {
      this.events = this.events.filter((event) => event.time >= oldest);
    }
  }

  /** Remembers a sound, unless recording is paused. */
  recordSound(name: SoundName, loudness: number): void {
    if (!this.paused) {
      this.events.push({ time: this.clock, kind: 'sound', name, loudness });
    }
  }

  /** Remembers a hit on the energy field, unless recording is paused. */
  recordFieldHit(point: Vec3, strength: number): void {
    if (!this.paused) {
      this.events.push({ time: this.clock, kind: 'fieldHit', point: { ...point }, strength });
    }
  }

  /** Remembers a change in the ball trail's color or heat, unless recording is paused. */
  recordTrail(color: Rgb, heat: number): void {
    if (!this.paused) {
      this.events.push({ time: this.clock, kind: 'trail', color, heat });
    }
  }

  /** Remembers a goal explosion so the replay plays the same burst and shockwave in slow motion. */
  recordGoalExplosion(origin: Vec3, inwardX: number, color: Rgb): void {
    if (!this.paused) {
      this.events.push({
        time: this.clock,
        kind: 'goalExplosion',
        origin: { ...origin },
        inwardX,
        color,
      });
    }
  }

  /** Shows the recording `blend` of the way from frame `from` to frame `to` (0 is the oldest). */
  show(from: number, to: number, blend: number): void {
    let a = this.slot(from) * this.frameSize;
    let b = this.slot(to) * this.frameSize;
    this.readTransform(this.ball, a, b, blend);
    a += TRANSFORM_SIZE;
    b += TRANSFORM_SIZE;
    for (const figure of this.figures) {
      this.readTransform(figure.player.root, a, b, blend);
      a += TRANSFORM_SIZE;
      b += TRANSFORM_SIZE;
      figure.showRecordedPose(this.data, a, this.data, b, blend);
      a += figure.poseSize;
      b += figure.poseSize;
    }
  }

  private slot(frame: number): number {
    return (this.start + frame) % this.capacity;
  }

  private writeTransform(object: Object3D, offset: number): number {
    const { position, quaternion } = object;
    this.data.set(
      [position.x, position.y, position.z, quaternion.x, quaternion.y, quaternion.z, quaternion.w],
      offset,
    );
    return offset + TRANSFORM_SIZE;
  }

  private readTransform(object: Object3D, a: number, b: number, blend: number): void {
    const d = this.data;
    const mix = (i: number): number => (d[a + i] ?? 0) + ((d[b + i] ?? 0) - (d[a + i] ?? 0)) * blend;
    object.position.set(mix(0), mix(1), mix(2));
    object.quaternion.set(d[a + 3] ?? 0, d[a + 4] ?? 0, d[a + 5] ?? 0, d[a + 6] ?? 1);
    if (blend > 0) {
      const x = d[b + 3] ?? 0;
      const y = d[b + 4] ?? 0;
      const z = d[b + 5] ?? 0;
      const w = d[b + 6] ?? 1;
      object.quaternion.slerp(scratch.set(x, y, z, w), blend);
    }
  }
}
