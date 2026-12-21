import { Vector3 } from 'three/webgpu';
import { goalCelebrationSettings } from '../../content/settings/effects';
import {
  celebrationCameraFrame,
  DEFAULT_CELEBRATION_CAMERA,
  type CelebrationCameraConfig,
} from '../../core/camera/CelebrationCamera';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Match } from '../match/Match';
import { playerSize } from '../players/bodySize';
import type { MatchCamera } from './MatchCamera';

/**
 * Swoops smoothly out of the match camera into a sweeping close-up around the dancing
 * goal scorer after a goal, then yields cleanly to the replay or next kickoff.
 */
export class CelebrationCamera {
  private readonly celebration;
  private readonly size: () => number;
  private readonly match: Match;
  private readonly matchCamera: MatchCamera;
  private readonly blendedLook = new Vector3();

  private active = false;
  private elapsed = 0;
  private sweepDirection: 1 | -1 = 1;
  private blend = 0;

  constructor(settings: SettingsStore, match: Match, matchCamera: MatchCamera) {
    this.celebration = settings.values(goalCelebrationSettings);
    this.size = playerSize(settings);
    this.match = match;
    this.matchCamera = matchCamera;

    match.flow.goalScored.subscribe(() => {
      this.active = true;
      this.elapsed = 0;
      this.blend = 0;
      // Alternate left-to-right and right-to-left sweeps between goals for variety.
      this.sweepDirection = this.sweepDirection === 1 ? -1 : 1;
    });
    match.flow.replayStarted.subscribe(() => this.stop());
    match.flow.kickoff.subscribe(() => this.stop());
    match.flow.lineupRequested.subscribe(() => this.stop());
  }

  /** True once the close-up has swooped in enough that gameplay overlays should stay hidden. */
  get isActive(): boolean {
    return this.active && this.blend > 0.15;
  }

  /**
   * Call once per frame right after `MatchCamera.update(frameTime)` with real seconds.
   * Smoothly blends the camera into the sweeping close-up around the goal scorer.
   */
  apply(realDeltaTime: number): void {
    if (!this.active || !this.match.isCelebrating || this.celebration.closeUp < 0.5) {
      this.active = false;
      this.blend = 0;
      return;
    }

    const scorer = this.match.lastScorerPlayer;
    if (!scorer) {
      this.active = false;
      this.blend = 0;
      return;
    }

    this.elapsed += realDeltaTime;
    const distScale = this.celebration.closeUpDistance / 3.8;
    const sweepDuration = Math.max(3, this.match.celebrationDuration + 0.4);
    const sweepArc = Math.min(140, DEFAULT_CELEBRATION_CAMERA.sweepArc + Math.max(0, sweepDuration - 4) * 5.5);
    const config: CelebrationCameraConfig = {
      ...DEFAULT_CELEBRATION_CAMERA,
      sweepDuration,
      sweepArc,
      startDistance: DEFAULT_CELEBRATION_CAMERA.startDistance * distScale,
      endDistance: DEFAULT_CELEBRATION_CAMERA.endDistance * distScale,
    };

    const frame = celebrationCameraFrame(
      scorer.root.position,
      this.match.celebrationYaw,
      this.elapsed,
      this.size(),
      { pitchLength: this.match.pitchLength, pitchWidth: this.match.pitchWidth },
      config,
      this.sweepDirection,
    );
    this.blend = frame.blend;
    if (frame.blend <= 0) {
      return;
    }

    const cam = this.matchCamera.camera;
    const matchLook = this.matchCamera.lookTarget;
    const t = frame.blend;

    cam.position.set(
      cam.position.x + (frame.position.x - cam.position.x) * t,
      cam.position.y + (frame.position.y - cam.position.y) * t,
      cam.position.z + (frame.position.z - cam.position.z) * t,
    );
    this.blendedLook.set(
      matchLook.x + (frame.lookAt.x - matchLook.x) * t,
      matchLook.y + (frame.lookAt.y - matchLook.y) * t,
      matchLook.z + (frame.lookAt.z - matchLook.z) * t,
    );
    cam.lookAt(this.blendedLook);

    const nextFov = cam.fov + (frame.fieldOfView - cam.fov) * t;
    if (Math.abs(cam.fov - nextFov) > 0.01) {
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
    }
  }

  private stop(): void {
    this.active = false;
    this.blend = 0;
  }
}
