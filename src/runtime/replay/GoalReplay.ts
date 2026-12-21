import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { replayCameraSettings, replaySettings } from '../../content/settings/replay';
import { smoothDamp } from '../../core/camera/CameraFraming';
import { attackDirectionOf, MatchPhase } from '../../core/match/MatchFlow';
import { replayCameraPosition } from '../../core/replay/ReplayCamera';
import { pickFrame, replayRate } from '../../core/replay/ReplayPlayback';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import { Team } from '../../core/Team';
import type { EnergyFieldEffects } from '../arena/EnergyFieldEffects';
import type { SoundEffects } from '../audio/SoundEffects';
import type { Ball } from '../ball/Ball';
import type { BallTrail } from '../ball/BallTrail';
import type { ArenaParticles } from '../effects/ArenaParticles';
import { cssColor } from '../hud/cssColor';
import type { Match } from '../match/Match';
import type { ReplayRecorder } from './ReplayRecorder';
import type { ReplayWipe } from './ReplayWipe';

type State =
  /** No replay. */
  | 'idle'
  /** The sign sweeps in. The match stands still underneath. */
  | 'intro'
  /** The replay plays. */
  | 'playing'
  /** The sign sweeps in again to hide the jump back to the match. */
  | 'outro';

/**
 * Shows the goal again after it is scored: a sign in the scorer's color sweeps over the screen,
 * the last seconds before the goal play again from the recording, slower and from a camera that
 * sweeps in around the goal, and another sweep hides the jump to the kickoff.
 * The match flow in Core decides when the replay starts; this ends it.
 */
export class GoalReplay {
  /** Raised when the replay itself starts to show, behind the sweeping sign. */
  readonly playbackStarted = new Signal<void>();

  private readonly pace;
  private readonly sweep;
  private readonly match: Match;
  private readonly ball: Ball;
  private readonly recorder: ReplayRecorder;
  private readonly camera: PerspectiveCamera;
  private readonly wipe: ReplayWipe;
  private readonly sounds: SoundEffects;
  private readonly fieldEffects: EnergyFieldEffects;
  private readonly ballTrail: BallTrail;
  private readonly particles: ArenaParticles;

  private state: State = 'idle';
  private skipRequested = false;
  private scorer: Team | undefined;
  /** When the ball went in, in the recorder's game time. */
  private goalTime = 0;
  private startTime = 0;
  private endTime = 0;
  /** Where in the recording the replay is. */
  private time = 0;
  private nextEvent = 0;
  private readonly look = new Vector3();
  private readonly lookVelocity = new Vector3();

  constructor(
    settings: SettingsStore,
    match: Match,
    recorder: ReplayRecorder,
    camera: PerspectiveCamera,
    wipe: ReplayWipe,
    sounds: SoundEffects,
    fieldEffects: EnergyFieldEffects,
    ballTrail: BallTrail,
    particles: ArenaParticles,
  ) {
    this.pace = settings.values(replaySettings);
    this.sweep = settings.values(replayCameraSettings);
    this.match = match;
    this.ball = match.ball;
    this.recorder = recorder;
    this.camera = camera;
    this.wipe = wipe;
    this.sounds = sounds;
    this.fieldEffects = fieldEffects;
    this.ballTrail = ballTrail;
    this.particles = particles;

    const flow = match.flow;
    flow.goalScored.subscribe((team) => {
      this.scorer = team;
      this.goalTime = recorder.clock;
    });
    flow.replayStarted.subscribe((team) => this.start(team));
    flow.kickoff.subscribe(() => {
      // A kickoff that did not come from the replay itself, for example a new match.
      if (this.state === 'intro' || this.state === 'playing') {
        this.cancel();
      }
      recorder.clear();
    });
  }

  /** True while the match should stand still: from the first sweep until the last one covers the screen. */
  get freezesMatch(): boolean {
    return this.state !== 'idle';
  }

  /** True while the replay is on the screen and owns the camera. */
  get showsReplay(): boolean {
    return this.state === 'playing' || this.state === 'outro';
  }

  /** Skips the rest of the replay. The sign still sweeps over, so the cut is hidden. */
  skip(): void {
    if (this.state === 'intro') {
      this.skipRequested = true;
    } else if (this.state === 'playing') {
      this.startOutro();
    }
  }

  /** Call once per drawn frame with real seconds. Returns how much recorded game time passed. */
  update(realDeltaTime: number): number {
    this.wipe.update(realDeltaTime, this.pace.wipeTime);

    // Someone left the match, for example to pick teams again.
    if (
      (this.state === 'intro' || this.state === 'playing') &&
      this.match.flow.phase !== MatchPhase.Replay
    ) {
      this.cancel();
      return 0;
    }

    if (!this.showsReplay) {
      return 0;
    }

    const before = this.time;
    if (this.time < this.endTime) {
      const rate = replayRate(this.time, this.goalTime, this.pace);
      this.time = Math.min(this.endTime, this.time + realDeltaTime * rate);
    }
    const stepped = this.time - before;
    this.showFrame(realDeltaTime);

    if (this.state === 'playing' && this.time >= this.endTime) {
      this.startOutro();
    }
    return stepped;
  }

  private start(team: Team): void {
    const recorder = this.recorder;
    const count = recorder.frameCount;
    const first = recorder.timeOf(0);
    const last = recorder.timeOf(count - 1);
    this.startTime = Math.max(first, this.goalTime - this.pace.before);
    this.endTime = Math.min(last, this.goalTime + this.pace.after);
    if (count < 2 || this.endTime - this.startTime < 0.2) {
      // Nothing worth showing, for example a goal straight from the kickoff in a test.
      this.match.flow.endReplay();
      return;
    }

    this.scorer = team;
    this.state = 'intro';
    this.skipRequested = false;
    recorder.paused = true;
    this.wipe.sweep(this.color(), () => this.beginPlayback());
  }

  private beginPlayback(): void {
    if (this.skipRequested) {
      this.finish();
      return;
    }

    this.state = 'playing';
    this.time = this.startTime;
    this.ballTrail.clear();
    this.particles.clear();
    const events = this.recorder.recordedEvents;
    for (const event of events) {
      if (event.time >= this.startTime) {
        break;
      }
      if (event.kind === 'trail') {
        this.ballTrail.setStyle(event.color, event.heat);
      }
    }
    this.nextEvent = events.findIndex((event) => event.time >= this.startTime);
    if (this.nextEvent < 0) {
      this.nextEvent = events.length;
    }
    this.camera.fov = this.sweep.fieldOfView;
    this.camera.updateProjectionMatrix();
    this.showFrame(0);
    // Starts looking straight at the ball, then follows it softly.
    this.look.copy(this.ball.mesh.position);
    this.lookVelocity.set(0, 0, 0);
    this.placeCamera(0);
    this.wipe.showBadge(true);
    this.playbackStarted.emit();
  }

  private startOutro(): void {
    this.state = 'outro';
    this.wipe.sweep(this.color(), () => this.finish());
  }

  /** Behind the covering sign: back to the match, which kicks off. */
  private finish(): void {
    this.state = 'idle';
    this.recorder.paused = false;
    this.wipe.showBadge(false);
    this.match.flow.endReplay();
  }

  /** Ends the replay at once, without a sweep. */
  private cancel(): void {
    this.state = 'idle';
    this.recorder.paused = false;
    this.wipe.stop();
  }

  private showFrame(realDeltaTime: number): void {
    const recorder = this.recorder;
    const pick = pickFrame(recorder.frameCount, (index) => recorder.timeOf(index), this.time);
    recorder.show(pick.index, pick.next, pick.blend);
    this.playEventsUpTo(this.time);
    if (realDeltaTime > 0) {
      this.placeCamera(realDeltaTime);
    }
  }

  private playEventsUpTo(time: number): void {
    const events = this.recorder.recordedEvents;
    while (this.nextEvent < events.length) {
      const event = events[this.nextEvent];
      if (!event || event.time > time) {
        return;
      }
      this.nextEvent++;
      if (event.kind === 'sound') {
        this.sounds.play(event.name, event.loudness);
      } else if (event.kind === 'fieldHit') {
        this.fieldEffects.showHit(event.point, event.strength);
        this.particles.triggerFieldSparks(event.point, event.strength);
      } else if (event.kind === 'goalExplosion') {
        this.particles.triggerGoalExplosion(event.origin, event.inwardX, event.color, false);
      } else {
        this.ballTrail.setStyle(event.color, event.heat);
      }
    }
  }

  private placeCamera(realDeltaTime: number): void {
    const progress = (this.time - this.startTime) / Math.max(0.001, this.endTime - this.startTime);
    const goalX = attackDirectionOf(this.scorer ?? Team.Home) * this.match.pitchLength * 0.5;
    const position = replayCameraPosition(progress, goalX, this.sweep);

    const ball = this.ball.mesh.position;
    const smoothTime = this.sweep.followSmoothTime;
    if (smoothTime > 0 && realDeltaTime > 0) {
      const x = smoothDamp(this.look.x, ball.x, this.lookVelocity.x, smoothTime, realDeltaTime);
      const y = smoothDamp(this.look.y, ball.y, this.lookVelocity.y, smoothTime, realDeltaTime);
      const z = smoothDamp(this.look.z, ball.z, this.lookVelocity.z, smoothTime, realDeltaTime);
      this.look.set(x.value, y.value, z.value);
      this.lookVelocity.set(x.velocity, y.velocity, z.velocity);
    } else {
      this.look.copy(ball);
    }

    this.camera.position.set(position.x, position.y, position.z);
    this.camera.lookAt(this.look);
  }

  private color(): string {
    return this.scorer === undefined ? '#fff' : cssColor(this.match.teamOf(this.scorer).color);
  }
}
