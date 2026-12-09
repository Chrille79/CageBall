import type { PerspectiveCamera } from 'three/webgpu';
import { cameraShakeSettings, goalCelebrationSettings } from '../../content/settings/effects';
import { shakeOffset } from '../../core/effects/CameraShake';
import { Pulse } from '../../core/effects/Pulse';
import { SlowMotion } from '../../core/effects/SlowMotion';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Ball } from '../ball/Ball';
import type { Match } from '../match/Match';

/** What the goal flash does to the picture, see `Picture.setBoost`. */
export interface PictureBoost {
  setBoost(brightness: number, extraGlow: number): void;
}

/**
 * Camera shake, the goal flash and slow motion after a goal. It only listens to events,
 * so nothing in the game logic knows that the camera shakes or the picture flashes.
 */
export class MatchEffects {
  private readonly shake;
  private readonly celebration;
  private readonly trauma = new Pulse();
  private readonly flash = new Pulse();
  private readonly slowMotion = new SlowMotion();
  private readonly picture: PictureBoost;
  private time = 0;

  constructor(settings: SettingsStore, match: Match, ball: Ball, picture: PictureBoost) {
    this.shake = settings.values(cameraShakeSettings);
    this.celebration = settings.values(goalCelebrationSettings);
    this.picture = picture;

    for (const player of match.players) {
      player.shotFired.subscribe((charged) => this.addShake(this.shake.hardShot * charged));
      player.logic.tackled.subscribe(() => this.addShake(this.shake.tackle));
    }
    match.saved.subscribe(() => this.addShake(this.shake.save));
    ball.energyFieldHit.subscribe(({ info }) =>
      this.addShake(this.shake.energyField * info.strength * info.strength),
    );

    match.flow.goalScored.subscribe(() => {
      this.addShake(this.shake.goal);
      this.flash.raiseTo(1);
      this.slowMotion.start();
    });
    // A new kickoff, or a new match, starts at normal speed with a calm camera.
    match.flow.kickoff.subscribe(() => this.slowMotion.stop());
  }

  /** How fast the game should run right now. 1 is normal speed, lower during slow motion. */
  get timeScale(): number {
    return this.slowMotion.timeScale({
      speed: this.celebration.slowMotionSpeed,
      holdTime: this.celebration.slowMotionTime,
      recoverTime: this.celebration.slowMotionRecover,
    });
  }

  /** Call once per drawn frame with the real time since the last frame, before the camera moves. */
  update(realDeltaTime: number): void {
    this.time += realDeltaTime;
    this.slowMotion.step(realDeltaTime);
    this.trauma.step(realDeltaTime, this.shake.fadeTime);
    this.flash.step(realDeltaTime, this.celebration.flashFadeTime);

    // Eases out, so the flash is bright at once and fades softly.
    const flash = this.flash.value * this.flash.value;
    this.picture.setBoost(
      1 + flash * this.celebration.flash,
      flash * this.celebration.flashGlow,
    );
  }

  /** Call after the camera has placed itself for the frame. Pushes it away by the shake. */
  shakeCamera(camera: PerspectiveCamera): void {
    const offset = shakeOffset(this.trauma.value, this.time, this.shake);
    if (offset.x === 0 && offset.y === 0 && offset.roll === 0) {
      return;
    }
    camera.translateX(offset.x);
    camera.translateY(offset.y);
    camera.rotateZ(offset.roll);
  }

  private addShake(amount: number): void {
    this.trauma.add(amount * this.shake.strength);
  }
}
