import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { arenaSettings } from '../../content/settings/arena';
import { cameraSwingSettings, cameraViews, type CameraViewKey } from '../../content/settings/camera';
import {
  cameraOffset,
  easeSwing,
  mixFramings,
  smoothDamp,
  wantedFocus,
  type CameraFraming,
} from '../../core/camera/CameraFraming';
import type { Vec3 } from '../../core/math/Vec3';
import type { SettingsStore, SettingsValues } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';

/** What the camera follows. */
export interface CameraTarget {
  readonly position: Vec3;
  readonly velocity: Vec3;
}

/**
 * Match camera in classic arcade football style: raised behind the play, looking along the pitch
 * towards one goal (or from the long side, depending on the view) and following the ball.
 * It holds several views and swings smoothly around the pitch from one to another.
 */
export class MatchCamera {
  /** Raised when the camera begins to swing to another view. The value is the view number, 1 for the first. */
  readonly viewChanged = new Signal<number>();

  readonly camera = new PerspectiveCamera(50, 1, 0.1, 2000);

  private readonly views: readonly SettingsValues<CameraViewKey>[];
  private readonly swing;
  private readonly arena;
  private readonly target: CameraTarget;

  private view: number;
  private from: CameraFraming;
  private swingProgress = 1;
  private hasFocus = false;
  private readonly focus = new Vector3();
  private readonly focusVelocity = new Vector3();
  private readonly lookAt = new Vector3();

  constructor(settings: SettingsStore, target: CameraTarget) {
    this.views = cameraViews.map((view) => settings.values(view));
    this.swing = settings.values(cameraSwingSettings);
    this.arena = settings.values(arenaSettings);
    this.target = target;
    this.view = Math.max(0, Math.min(this.views.length - 1, Math.round(this.swing.startView) - 1));
    this.from = this.viewAt(this.view);
  }

  /** How many views there are to choose from. */
  get viewCount(): number {
    return this.views.length;
  }

  /** The view the camera shows or is on its way to. 1 is the first one. */
  get currentView(): number {
    return this.view + 1;
  }

  /** True while the camera is on its way from one view to another. */
  get isSwinging(): boolean {
    return this.swingProgress < 1;
  }

  /** Where the match camera is currently looking, in world coordinates. */
  get lookTarget(): Vec3 {
    return this.lookAt;
  }

  /** Swings the camera over to another view. 1 is the first one. */
  showView(viewNumber: number): void {
    const index = viewNumber - 1;
    if (!Number.isInteger(index) || index < 0 || index >= this.views.length || index === this.view) {
      return;
    }

    // Start from wherever the camera is right now, also in the middle of another swing.
    this.from = this.currentFraming();
    this.view = index;
    this.swingProgress = this.swing.swingTime > 0 ? 0 : 1;
    this.viewChanged.emit(viewNumber);
  }

  /** Swings on to the next view, and around to the first one after the last. */
  showNextView(): void {
    this.showView((this.currentView % this.viewCount) + 1);
  }

  /** Tells the camera the shape of the picture: width divided by height. */
  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Call once per drawn frame, after the ball has moved. */
  update(deltaTime: number): void {
    if (this.swingProgress < 1) {
      const swingTime = this.swing.swingTime;
      this.swingProgress = swingTime > 0 ? Math.min(1, this.swingProgress + deltaTime / swingTime) : 1;
    }

    const framing = this.currentFraming();
    const wanted = wantedFocus(
      framing,
      this.target.position,
      this.target.velocity,
      this.arena.pitchLength,
      this.camera.aspect,
    );

    const smoothTime = this.viewAt(this.view).followSmoothTime;
    if (this.hasFocus && smoothTime > 0) {
      const x = smoothDamp(this.focus.x, wanted.x, this.focusVelocity.x, smoothTime, deltaTime);
      const z = smoothDamp(this.focus.z, wanted.z, this.focusVelocity.z, smoothTime, deltaTime);
      this.focus.set(x.value, 0, z.value);
      this.focusVelocity.set(x.velocity, 0, z.velocity);
    } else {
      this.focus.set(wanted.x, 0, wanted.z);
      this.focusVelocity.set(0, 0, 0);
    }
    this.hasFocus = true;

    // Step back from the focus point and up, then look down at it.
    // Halfway through a swing the camera is at its highest.
    const lift = this.swing.swingLift * Math.sin(this.swingProgress * Math.PI);
    const offset = cameraOffset(framing, lift);
    this.lookAt.set(this.focus.x, framing.lookHeight, this.focus.z);
    this.camera.position.set(
      this.lookAt.x + offset.x,
      this.lookAt.y + offset.y,
      this.lookAt.z + offset.z,
    );
    this.camera.lookAt(this.lookAt);

    if (this.camera.fov !== framing.fieldOfView) {
      this.camera.fov = framing.fieldOfView;
      this.camera.updateProjectionMatrix();
    }
  }

  private viewAt(index: number): SettingsValues<CameraViewKey> {
    const view = this.views[index] ?? this.views[0];
    if (!view) {
      throw new Error('The match camera needs at least one view.');
    }
    return view;
  }

  private currentFraming(): CameraFraming {
    const target = this.viewAt(this.view);
    if (this.swingProgress >= 1) {
      return target;
    }

    return mixFramings(this.from, target, easeSwing(this.swingProgress, this.swing.swingSoftness));
  }
}
