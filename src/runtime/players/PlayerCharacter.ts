import { AnimationMixer, LoopOnce, LoopRepeat, type AnimationAction } from 'three/webgpu';
import type { AnimationName } from '../../content/characters';
import type { Rgb } from '../../content/palette';
import { playerSettings, playerAnimationSettings } from '../../content/settings/player';
import { smoothDamp } from '../../core/camera/CameraFraming';
import { PlayerState } from '../../core/players/PlayerState';
import type { SettingsStore } from '../../core/settings/Settings';
import type { CharacterAssets } from './CharacterAssets';
import type { Player } from './Player';

/** What the character is showing. Running and standing still are one pose that blends by speed. */
type Pose = 'locomotion' | 'pass' | 'shoot' | 'tackle' | 'stunned';

const POSES: readonly Pose[] = ['locomotion', 'pass', 'shoot', 'tackle', 'stunned'];

/**
 * Shows the character for one player and plays its animations from what the player does:
 * running, pass, shot, tackle and getting knocked down.
 * It only shows things. It never changes how the player moves or plays.
 */
export class PlayerCharacter {
  private readonly player: Player;
  private readonly timing;
  private readonly feel;
  private readonly mixer: AnimationMixer;
  private readonly actions: Record<AnimationName, AnimationAction>;
  private readonly weights: Record<Pose, number> = {
    locomotion: 1,
    pass: 0,
    shoot: 0,
    tackle: 0,
    stunned: 0,
  };

  private pose: Pose = 'locomotion';
  private fadeTime = 0;
  private speed = 0;
  private speedChange = 0;

  constructor(assets: CharacterAssets, player: Player, settings: SettingsStore, teamColor: Rgb) {
    this.player = player;
    this.timing = settings.values(playerAnimationSettings);
    this.feel = settings.values(playerSettings);

    const model = assets.create(teamColor);
    player.root.add(model);
    this.mixer = new AnimationMixer(model);

    const action = (name: AnimationName, loops: boolean): AnimationAction => {
      const created = this.mixer.clipAction(assets.clips[name]);
      created.setLoop(loops ? LoopRepeat : LoopOnce, Infinity);
      // An action that has played to its end holds its last pose until something else takes over.
      created.clampWhenFinished = true;
      created.setEffectiveWeight(0);
      created.play();
      return created;
    };
    this.actions = {
      idle: action('idle', true),
      jog: action('jog', true),
      pass: action('pass', false),
      shoot: action('shoot', false),
      tackle: action('tackle', false),
      stunned: action('stunned', false),
    };

    const logic = player.logic;
    logic.passed.subscribe(() =>
      this.show('pass', this.timing.passFadeTime, this.timing.passStartOffset),
    );
    logic.shot.subscribe(() =>
      this.show('shoot', this.timing.shootFadeTime, this.timing.shootStartOffset),
    );
    logic.tackleStarted.subscribe(() =>
      this.show('tackle', this.timing.tackleFadeTime, this.timing.tackleStartOffset),
    );
    // There is no clip of its own for the goalkeeper's dive yet, so the tackle stands in.
    logic.diveStarted.subscribe(() =>
      this.show('tackle', this.timing.tackleFadeTime, this.timing.tackleStartOffset),
    );
    logic.diveEnded.subscribe(() => {
      if (logic.state === PlayerState.Ready) {
        this.show('locomotion', this.timing.tackleRecoverTime, 0);
      }
    });
    logic.tackled.subscribe(() => this.show('stunned', this.timing.stunFadeTime, 0));
    logic.tackleEnded.subscribe(() => {
      // A tackle can also end by being knocked down. Then the fall is already playing.
      if (logic.state === PlayerState.Ready) {
        this.show('locomotion', this.timing.tackleRecoverTime, 0);
      }
    });
    logic.recovered.subscribe(() => this.show('locomotion', this.timing.stunRecoverTime, 0));
  }

  /** Call once per drawn frame. */
  update(deltaTime: number): void {
    const timing = this.timing;
    const velocity = this.player.velocity;
    const smoothed = smoothDamp(
      this.speed,
      Math.hypot(velocity.x, velocity.z),
      this.speedChange,
      timing.speedSmoothTime,
      deltaTime,
    );
    this.speed = smoothed.value;
    this.speedChange = smoothed.velocity;

    this.actions.pass.timeScale = timing.passPlaySpeed;
    this.actions.shoot.timeScale = timing.shootPlaySpeed;
    this.actions.tackle.timeScale = timing.tacklePlaySpeed;
    this.actions.stunned.timeScale = timing.stunPlaySpeed;

    // Faster steps the closer to full sprint the player runs.
    const walk = this.feel.walkSpeed;
    const sprint = Math.max(walk + 0.01, this.feel.sprintSpeed);
    const sprinting = Math.min(1, Math.max(0, (this.speed - walk) / (sprint - walk)));
    this.actions.jog.timeScale = 1 + (timing.sprintStepSpeed - 1) * sprinting;

    // Pass and shot go back to running by themselves, a bit before the movement is over.
    if (this.pose === 'pass' || this.pose === 'shoot') {
      const kick = this.actions[this.pose];
      if (kick.time >= kick.getClip().duration * timing.kickExitPoint) {
        this.show('locomotion', timing.kickExitTime, 0);
      }
    }

    this.fade(deltaTime);
    this.mixer.update(deltaTime);
  }

  private show(pose: Pose, fadeTime: number, startOffset: number): void {
    this.pose = pose;
    this.fadeTime = fadeTime;
    if (pose !== 'locomotion') {
      const action = this.actions[pose];
      action.reset();
      action.time = Math.min(startOffset, action.getClip().duration);
    }
  }

  /** Moves the weights toward the pose that should show, and hands them to the animations. */
  private fade(deltaTime: number): void {
    const change = this.fadeTime > 0 ? deltaTime / this.fadeTime : 1;
    let total = 0;
    for (const pose of POSES) {
      const wanted = pose === this.pose ? 1 : 0;
      const weight = this.weights[pose];
      this.weights[pose] =
        wanted > weight ? Math.min(wanted, weight + change) : Math.max(wanted, weight - change);
      total += this.weights[pose];
    }

    const scale = total > 0 ? 1 / total : 1;
    const jog = Math.min(1, this.speed / this.timing.jogBlendSpeed);
    const locomotion = this.weights.locomotion * scale;
    this.actions.idle.setEffectiveWeight(locomotion * (1 - jog));
    this.actions.jog.setEffectiveWeight(locomotion * jog);
    this.actions.pass.setEffectiveWeight(this.weights.pass * scale);
    this.actions.shoot.setEffectiveWeight(this.weights.shoot * scale);
    this.actions.tackle.setEffectiveWeight(this.weights.tackle * scale);
    this.actions.stunned.setEffectiveWeight(this.weights.stunned * scale);
  }
}
