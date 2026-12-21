import {
  AnimationMixer,
  Group,
  LoopOnce,
  LoopRepeat,
  type AnimationAction,
  type AnimationClip,
} from 'three/webgpu';
import { characterAnimations, type AnimationName, type CharacterId } from '../../content/characters';
import type { Rgb } from '../../content/palette';
import {
  highBallSettings,
  playerAnimationSettings,
  playerSettings,
} from '../../content/settings/player';
import { soundSettings } from '../../content/settings/sound';
import { PlayerRole } from '../../core/ai/AiTypes';
import { smoothDamp } from '../../core/camera/CameraFraming';
import { forwardOf } from '../../core/players/PlayerMotion';
import { PlayerState } from '../../core/players/PlayerState';
import type { SettingsStore } from '../../core/settings/Settings';
import { bodySized, isPlayerSizeChange, playerSize } from './bodySize';
import type { CharacterAssets } from './CharacterAssets';
import type { Player } from './Player';

/** What the character is showing. Standing and running every way is one pose that blends by speed. */
type Pose =
  | 'locomotion'
  | 'pass'
  | 'shoot'
  | 'tackle'
  | 'header'
  | 'bicycleKick'
  | 'dive'
  | 'keeperCatch'
  | 'keeperDirecting'
  | 'keeperMiss'
  | 'celebrate'
  | 'victory'
  | 'stunned'
  | 'standUp';

/** The poses that play one movement from start to end. */
type MovePose = Exclude<Pose, 'locomotion'>;

const POSES: readonly Pose[] = [
  'locomotion',
  'pass',
  'shoot',
  'tackle',
  'header',
  'bicycleKick',
  'dive',
  'keeperCatch',
  'keeperDirecting',
  'keeperMiss',
  'celebrate',
  'victory',
  'stunned',
  'standUp',
];

/** The running steps, one for each way the player can run compared to where it looks. */
type Step = 'jog' | 'jogBackward' | 'jogLeft' | 'jogRight';

/** Named goal-scorer celebration dances that can be chosen at random or forced in debug mode. */
export type CelebrateDance = 'breakdance' | 'snake' | 'gangnam' | 'macarena';

const STEPS: readonly Step[] = ['jog', 'jogBackward', 'jogLeft', 'jogRight'];

/**
 * In a replay, two recorded frames whose clip times are further apart than this, in seconds,
 * are not blended: the clip has started over or looped in between.
 */
const MAX_BLENDED_TIME_JUMP = 0.25;

/** When a movement this far through its clip has played, it hands over to standing and running. */
const CATCH_EXIT_POINT = 0.9;

/** The goalkeeper stops looking sad and starts running when moving this part of full jog speed. */
const MISS_BREAK_SPEED = 0.5;

/** A header clip, and where in it the head meets the ball, in seconds. */
interface HeaderVariant {
  readonly action: AnimationAction;
  readonly contact: number;
}

/** A tackle clip, and how much later in it than in the first one the body reaches the ground. */
interface TackleVariant {
  readonly action: AnimationAction;
  readonly delay: number;
}

/**
 * Shows the character for one player and plays its animations from what the player does:
 * running every way, pass, shot, tackle, headers, bicycle kicks, the goalkeeper's dive,
 * catch and conceded goals, and getting knocked down and up again.
 * It only shows things. It never changes how the player moves or plays.
 */
export class PlayerCharacter {
  readonly player: Player;
  private readonly timing;
  private readonly feel;
  private readonly highBall;
  private readonly sound;
  private readonly mixer: AnimationMixer;
  /** Every clip the figure can show, in the order they were made. Used to record the pose for replays. */
  private readonly actions: AnimationAction[] = [];
  private readonly idle: AnimationAction;
  private readonly steps: Record<Step, AnimationAction>;
  private readonly moves: Record<MovePose, AnimationAction>;
  private readonly dives: { left: AnimationAction; right: AnimationAction };
  private readonly passClips: readonly AnimationAction[];
  private readonly loftedPassClip: AnimationAction;
  private readonly normalShotClip: AnimationAction;
  private readonly hardShotClip: AnimationAction;
  private readonly keeperThrowClip: AnimationAction;
  private readonly keeperDropKickClip: AnimationAction;
  private readonly keeperSaveClips: readonly AnimationAction[];
  private readonly keeperScoopClip: AnimationAction;
  private readonly celebrateClips: Readonly<Record<CelebrateDance, AnimationAction>>;
  private readonly celebrateOrder: readonly CelebrateDance[] = [
    'breakdance',
    'snake',
    'gangnam',
    'macarena',
  ];
  private readonly victoryClips: readonly AnimationAction[];
  private readonly tackles: readonly TackleVariant[];
  private readonly headers: readonly HeaderVariant[];
  /** Where in the playing header clip the head meets the ball. */
  private headerContact = 0;
  private readonly isKeeper: boolean;
  private readonly weights = Object.fromEntries(POSES.map((pose) => [pose, 0])) as Record<
    Pose,
    number
  >;

  /** How much of each running step shows, from where the player runs compared to where it looks. */
  private readonly stepWeights: Record<Step, number> = {
    jog: 1,
    jogBackward: 0,
    jogLeft: 0,
    jogRight: 0,
  };

  private pose: Pose = 'locomotion';
  private fadeTime = 0;
  private speed = 0;
  private speedChange = 0;
  private timeOnGround = 0;
  /** Seconds until a calm goalkeeper waves to direct their teammates. */
  private directingCooldown = 6;
  /** A goal went in while the goalkeeper was down or diving. Shown once they are up again. */
  private missPending = false;
  /** A celebration queued while this player finishes a fall, dive or bicycle kick. */
  private celebrationPending: 'celebrate' | 'victory' | undefined;

  constructor(
    assets: CharacterAssets,
    characterId: CharacterId,
    player: Player,
    settings: SettingsStore,
    teamColor: Rgb,
  ) {
    this.player = player;
    this.timing = bodySized(settings, playerAnimationSettings);
    this.feel = settings.values(playerSettings);
    this.highBall = settings.values(highBallSettings);
    this.sound = settings.values(soundSettings);
    this.weights.locomotion = 1;

    const model = assets.create(characterId, teamColor);
    const clips = assets.clipsOf(characterId);
    // The model grows and shrinks with the player size, from the feet.
    const sized = new Group();
    sized.add(model);
    player.root.add(sized);
    const size = playerSize(settings);
    sized.scale.setScalar(size());
    settings.changed.subscribe((change) => {
      if (isPlayerSizeChange(change)) {
        sized.scale.setScalar(size());
      }
    });
    this.mixer = new AnimationMixer(model);

    const action = (name: AnimationName, loops: boolean): AnimationAction => {
      const created = this.mixer.clipAction(clips[name]);
      created.setLoop(loops ? LoopRepeat : LoopOnce, Infinity);
      // An action that has played to its end holds its last pose until something else takes over.
      created.clampWhenFinished = true;
      created.setEffectiveWeight(0);
      created.play();
      this.actions.push(created);
      return created;
    };

    const isKeeper = player.role === PlayerRole.Goalkeeper;
    this.isKeeper = isKeeper;
    this.idle = action(isKeeper ? 'keeperIdle' : 'idle', true);
    this.steps = {
      jog: action('jog', true),
      jogBackward: action('jogBackward', true),
      jogLeft: action('jogLeft', true),
      jogRight: action('jogRight', true),
    };
    this.dives = { left: action('diveLeft', false), right: action('diveRight', false) };

    // The tackles take different time to reach the ground. Each one starts that much later,
    // so that they all hit the ground at the same moment and the timing settings fit all three.
    const tackleClips: AnimationName[] = ['tackle', 'tackle2', 'tackle3'];
    const groundTimes = tackleClips.map((name) => timeToGround(clips[name]));
    const firstGroundTime = groundTimes[0] ?? 0;
    this.tackles = tackleClips.map((name, index) => ({
      action: action(name, false),
      delay: (groundTimes[index] ?? firstGroundTime) - firstGroundTime,
    }));

    this.headers = [
      { action: action('header', false), contact: characterAnimations.contactTimes.header },
      { action: action('header2', false), contact: characterAnimations.contactTimes.header2 },
    ];
    this.passClips = [action('pass', false), action('pass2', false)];
    this.loftedPassClip = action('loftedPass', false);
    this.normalShotClip = action('shoot', false);
    this.hardShotClip = action('hardShot', false);
    this.keeperThrowClip = action('keeperThrow', false);
    this.keeperDropKickClip = action('keeperDropKick', false);
    this.keeperSaveClips = [action('keeperCatch', false), action('keeperBlock', false)];
    this.keeperScoopClip = action('keeperScoop', false);
    this.celebrateClips = {
      breakdance: action('celebrateBreakdance', false),
      snake: action('celebrateSnake', false),
      gangnam: action('celebrateGangnam', false),
      macarena: action('celebrateMacarena', false),
    };
    this.victoryClips = [action('victory1', true), action('victory2', true)];
    this.moves = {
      pass: this.passClips[0]!,
      shoot: this.normalShotClip,
      tackle: this.tackles[0]!.action,
      header: this.headers[0]!.action,
      bicycleKick: action('bicycleKick', false),
      dive: this.dives.left,
      keeperCatch: this.keeperSaveClips[0]!,
      keeperDirecting: action('keeperDirecting', false),
      keeperMiss: action('keeperMiss', false),
      celebrate: this.celebrateClips.breakdance,
      victory: this.victoryClips[0]!,
      stunned: action('stunned', false),
      standUp: action('standUp', false),
    };

    const logic = player.logic;
    logic.passed.subscribe(() => {
      const clip = this.isKeeper
        ? this.keeperThrowClip
        : player.wasLoftedPass
          ? this.loftedPassClip
          : (this.passClips[Math.floor(Math.random() * this.passClips.length)] ?? this.passClips[0]!);
      this.useMove('pass', clip);
      this.show('pass', this.timing.passFadeTime, this.isKeeper ? 0.15 : this.timing.passStartOffset);
    });
    player.shotFired.subscribe((charged) => {
      const isHard = charged >= this.sound.hardShotFrom;
      const clip = this.isKeeper
        ? this.keeperDropKickClip
        : isHard
          ? this.hardShotClip
          : this.normalShotClip;
      this.useMove('shoot', clip);
      this.show('shoot', this.timing.shootFadeTime, this.timing.shootStartOffset);
    });
    logic.tackleStarted.subscribe(() => {
      const tackle = this.pickTackle();
      this.useMove('tackle', tackle.action);
      this.show('tackle', this.timing.tackleFadeTime, this.timing.tackleStartOffset + tackle.delay);
    });
    logic.tackleEnded.subscribe(() => {
      // A tackle can also end by being knocked down. Then the fall is already playing.
      if (logic.state === PlayerState.Ready) {
        this.show('locomotion', this.timing.tackleRecoverTime, 0);
      }
    });
    logic.headed.subscribe(() => {
      const header = this.headers[Math.floor(Math.random() * this.headers.length)] ?? this.headers[0]!;
      this.useMove('header', header.action);
      this.headerContact = header.contact;
      this.show(
        'header',
        this.timing.headerFadeTime,
        Math.max(0, header.contact - this.timing.headerLead),
      );
    });
    logic.bicycleKicked.subscribe(() =>
      this.show('bicycleKick', this.timing.bicycleFadeTime, this.bicycleStart()),
    );
    logic.bicycleKickEnded.subscribe(() => {
      if (logic.state === PlayerState.Ready) {
        this.backOnFeet(this.timing.bicycleRecoverTime);
      }
    });
    logic.diveStarted.subscribe(() => {
      this.useMove('dive', player.diveSide === 'left' ? this.dives.left : this.dives.right);
      this.show('dive', this.timing.diveFadeTime, this.timing.diveStartOffset);
    });
    logic.diveEnded.subscribe(() => {
      if (logic.state === PlayerState.Ready) {
        this.backOnFeet(this.timing.diveRecoverTime);
      }
    });
    logic.saved.subscribe(() => {
      // A ball caught in the middle of a dive is shown by the dive itself.
      if (logic.state === PlayerState.Ready) {
        const clip =
          player.ballHeight < 0.65
            ? this.keeperScoopClip
            : (this.keeperSaveClips[Math.floor(Math.random() * this.keeperSaveClips.length)] ??
              this.keeperSaveClips[0]!);
        this.useMove('keeperCatch', clip);
        this.show('keeperCatch', this.timing.catchFadeTime, 0);
      }
    });
    logic.tackled.subscribe(() => {
      this.timeOnGround = 0;
      this.show('stunned', this.timing.stunFadeTime, 0);
    });
    logic.recovered.subscribe(() => this.backOnFeet(this.timing.stunRecoverTime));
  }

  /** The goalkeeper hangs their head when the other team scores. Field players carry on. */
  showGoalConceded(): void {
    if (!this.isKeeper) {
      return;
    }

    if (this.player.logic.state === PlayerState.Ready) {
      this.show('keeperMiss', this.timing.missFadeTime, 0);
    } else {
      this.missPending = true;
    }
  }

  /**
   * The goal scorer breaks into a celebration dance (random unless `dance` is specified).
   * Returns the dance's duration in seconds.
   */
  showGoalScored(dance?: CelebrateDance): number {
    const picked =
      dance ??
      this.celebrateOrder[Math.floor(Math.random() * this.celebrateOrder.length)] ??
      'breakdance';
    const clip = this.celebrateClips[picked];
    this.useMove('celebrate', clip);
    const duration = clip.getClip().duration;
    if (this.player.logic.state === PlayerState.Ready) {
      this.show('celebrate', 0.22, 0);
      return duration;
    }
    this.celebrationPending = 'celebrate';
    return duration + 0.5;
  }

  /** Teammates of the scorer cheer with a random victory pose. */
  showTeamGoal(): void {
    if (this.player.logic.state === PlayerState.Ready) {
      this.startCelebration('victory', 0.25);
    } else {
      this.celebrationPending = 'victory';
    }
  }

  /** How many numbers `recordPose` writes. */
  get poseSize(): number {
    return this.actions.length * 2;
  }

  /** Writes how far every clip has played and how much it shows, so the pose can be shown again in a replay. */
  recordPose(target: Float32Array, offset: number): void {
    this.actions.forEach((action, index) => {
      target[offset + index * 2] = action.time;
      target[offset + index * 2 + 1] = action.getEffectiveWeight();
    });
  }

  /** Shows a pose from a replay, `blend` of the way from one recorded pose to the next. */
  showRecordedPose(
    from: Float32Array,
    fromOffset: number,
    to: Float32Array,
    toOffset: number,
    blend: number,
  ): void {
    this.actions.forEach((action, index) => {
      const fromTime = from[fromOffset + index * 2] ?? 0;
      const toTime = to[toOffset + index * 2] ?? fromTime;
      const fromWeight = from[fromOffset + index * 2 + 1] ?? 0;
      const toWeight = to[toOffset + index * 2 + 1] ?? fromWeight;
      const time =
        Math.abs(toTime - fromTime) <= MAX_BLENDED_TIME_JUMP
          ? fromTime + (toTime - fromTime) * blend
          : fromTime;
      action.time = time;
      action.setEffectiveWeight(fromWeight + (toWeight - fromWeight) * blend);
    });
    this.mixer.update(0);
  }

  /** Goes straight back to standing, without any blending. Used when everyone lines up. */
  stand(): void {
    this.missPending = false;
    this.celebrationPending = undefined;
    this.directingCooldown = 5 + Math.random() * 5;
    this.speed = 0;
    this.speedChange = 0;
    // Replays write weights directly onto every clip in `this.actions`, including alternate
    // variants (pass2, tackle2, hardShot, etc.). Clear all of them so none stay stuck.
    for (const action of this.actions) {
      action.setEffectiveWeight(0);
    }
    for (const pose of POSES) {
      this.weights[pose] = pose === 'locomotion' ? 1 : 0;
    }
    this.stepWeights.jog = 1;
    this.stepWeights.jogBackward = 0;
    this.stepWeights.jogLeft = 0;
    this.stepWeights.jogRight = 0;
    this.idle.setEffectiveWeight(1);
    this.show('locomotion', 0, 0);
  }

  /** After a dive or a fall: back to running, or into a pending celebration/miss pose. */
  private backOnFeet(fadeTime: number): void {
    if (this.celebrationPending) {
      const pending = this.celebrationPending;
      this.celebrationPending = undefined;
      this.startCelebration(pending, fadeTime);
    } else if (this.missPending) {
      this.missPending = false;
      this.show('keeperMiss', fadeTime, 0);
    } else {
      this.show('locomotion', fadeTime, 0);
    }
  }

  private startCelebration(kind: 'celebrate' | 'victory', fadeTime: number): void {
    if (kind === 'victory') {
      const clip =
        this.victoryClips[Math.floor(Math.random() * this.victoryClips.length)] ??
        this.victoryClips[0]!;
      this.useMove('victory', clip);
    }
    // Offset teammate victory loops slightly so teammates don't move in robotic sync.
    const offset = kind === 'victory' ? Math.random() * 0.35 : 0;
    this.show(kind, fadeTime, offset);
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

    this.moves.pass.timeScale = timing.passPlaySpeed;
    this.moves.shoot.timeScale = timing.shootPlaySpeed;
    this.moves.tackle.timeScale = timing.tacklePlaySpeed;
    this.moves.dive.timeScale = timing.divePlaySpeed;
    this.moves.header.timeScale = timing.headerPlaySpeed;
    // The rest of the bicycle kick, getting up included, fits the time the player stays down.
    const kick = this.moves.bicycleKick.getClip().duration;
    this.moves.bicycleKick.timeScale =
      (kick - this.bicycleStart()) / Math.max(this.highBall.bicycleDuration, 0.05);
    this.moves.keeperCatch.timeScale = timing.catchPlaySpeed;
    this.moves.keeperMiss.timeScale = timing.missPlaySpeed;
    this.moves.celebrate.timeScale = 1;
    this.moves.victory.timeScale = 1;
    this.moves.stunned.timeScale = timing.stunPlaySpeed;
    this.moves.standUp.timeScale = timing.standUpPlaySpeed;

    this.updateSteps(deltaTime);

    // Pass and shot go back to running by themselves, a bit before the movement is over.
    if (this.pose === 'pass' || this.pose === 'shoot') {
      if (this.hasPlayed(this.moves[this.pose], timing.kickExitPoint)) {
        this.show('locomotion', timing.kickExitTime, 0);
      }
    } else if (this.pose === 'header') {
      const header = this.moves.header;
      const doneAt = this.headerContact + timing.headerHoldTime * timing.headerPlaySpeed;
      if (header.time >= Math.min(doneAt, header.getClip().duration)) {
        this.show('locomotion', timing.headerFadeTime, 0);
      }
    } else if (this.pose === 'keeperCatch') {
      if (this.hasPlayed(this.moves.keeperCatch, CATCH_EXIT_POINT)) {
        this.show('locomotion', timing.catchExitTime, 0);
      }
    } else if (this.pose === 'keeperDirecting') {
      const running = this.speed > timing.jogBlendSpeed * MISS_BREAK_SPEED;
      const ballNear = this.player.distanceToBall < 16;
      if (running || ballNear || this.hasPlayed(this.moves.keeperDirecting, CATCH_EXIT_POINT)) {
        this.show('locomotion', timing.missExitTime, 0);
      }
    } else if (this.pose === 'keeperMiss') {
      // Over when the movement is, or as soon as the goalkeeper has to run again.
      const running = this.speed > timing.jogBlendSpeed * MISS_BREAK_SPEED;
      if (running || this.hasPlayed(this.moves.keeperMiss, CATCH_EXIT_POINT)) {
        this.show('locomotion', timing.missExitTime, 0);
      }
    } else if (this.pose === 'locomotion' && this.isKeeper) {
      if (this.speed < 0.35 && this.player.distanceToBall > 18) {
        this.directingCooldown -= deltaTime;
        if (this.directingCooldown <= 0) {
          this.directingCooldown = 8 + Math.random() * 6;
          this.show('keeperDirecting', 0.25, 0);
        }
      }
    } else if (this.pose === 'stunned') {
      this.timeOnGround += deltaTime;
      // Start getting up so that the player is on their feet just as they may run again.
      const standUp = this.moves.standUp;
      const offset = Math.min(timing.standUpStartOffset, standUp.getClip().duration);
      const standUpTime = (standUp.getClip().duration - offset) / timing.standUpPlaySpeed;
      if (this.timeOnGround >= this.feel.stunDuration - standUpTime) {
        this.show('standUp', timing.standUpFadeTime, offset);
      }
    }

    this.fade(deltaTime);
    this.mixer.update(deltaTime);
  }

  private hasPlayed(action: AnimationAction, part: number): boolean {
    return action.time >= action.getClip().duration * part;
  }

  /**
   * Shares out the running steps from which way the player runs compared to where it looks.
   * All steps keep the same rhythm, so that the feet stay in time when they blend.
   */
  private updateSteps(deltaTime: number): void {
    const timing = this.timing;

    // Faster steps the closer to full sprint the player runs.
    const walk = this.feel.walkSpeed;
    const sprint = Math.max(walk + 0.01, this.feel.sprintSpeed);
    const sprinting = Math.min(1, Math.max(0, (this.speed - walk) / (sprint - walk)));
    const rhythm = 1 + (timing.sprintStepSpeed - 1) * sprinting;
    const stepLength = this.steps.jog.getClip().duration;
    for (const step of STEPS) {
      this.steps[step].timeScale = (rhythm * this.steps[step].getClip().duration) / stepLength;
    }

    const velocity = this.player.velocity;
    const size = Math.hypot(velocity.x, velocity.z);
    if (size < 0.2 && this.player.facingBall) {
      // Goalkeeper standing still: keep the last step blend, it fades out with speed anyway.
      return;
    }

    let wanted: Record<Step, number>;
    if (!this.player.facingBall) {
      // Outfield players always turn into their run, so they only use the forward jog clip.
      wanted = { jog: 1, jogBackward: 0, jogLeft: 0, jogRight: 0 };
    } else {
      const forward = forwardOf(this.player.yaw);
      const left = forwardOf(this.player.yaw + 90);
      const ahead = (velocity.x * forward.x + velocity.z * forward.z) / size;
      const aside = (velocity.x * left.x + velocity.z * left.z) / size;
      const total = Math.abs(ahead) + Math.abs(aside);
      wanted = {
        jog: Math.max(0, ahead) / total,
        jogBackward: Math.max(0, -ahead) / total,
        jogLeft: Math.max(0, aside) / total,
        jogRight: Math.max(0, -aside) / total,
      };
    }

    const follow =
      timing.speedSmoothTime > 0 ? 1 - Math.exp(-deltaTime / timing.speedSmoothTime) : 1;
    for (const step of STEPS) {
      this.stepWeights[step] += (wanted[step] - this.stepWeights[step]) * follow;
    }
  }

  /** Where in the clip the bicycle kick starts, a little before the foot meets the ball. */
  private bicycleStart(): number {
    return Math.max(0, characterAnimations.contactTimes.bicycleKick - this.timing.bicycleLead);
  }

  /** Which tackle to show: the one set in the settings, or a random one. */
  private pickTackle(): TackleVariant {
    const chosen = Math.round(this.timing.tackleVariant);
    const index =
      chosen >= 1 && chosen <= this.tackles.length
        ? chosen - 1
        : Math.floor(Math.random() * this.tackles.length);
    return this.tackles[index] ?? this.tackles[0]!;
  }

  /** Lets a pose show another clip, such as the dive to the other side or another tackle. */
  private useMove(pose: MovePose, action: AnimationAction): void {
    const previous = this.moves[pose];
    if (previous !== action) {
      previous.setEffectiveWeight(0);
      this.moves[pose] = action;
    }
  }

  private show(pose: Pose, fadeTime: number, startOffset: number): void {
    this.pose = pose;
    this.fadeTime = fadeTime;
    if (pose !== 'locomotion') {
      const action = this.moves[pose];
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
    const running = Math.min(1, this.speed / this.timing.jogBlendSpeed);
    const locomotion = this.weights.locomotion * scale;
    this.idle.setEffectiveWeight(locomotion * (1 - running));

    let stepTotal = 0;
    for (const step of STEPS) {
      stepTotal += this.stepWeights[step];
    }
    const stepScale = stepTotal > 0 ? 1 / stepTotal : 0;
    for (const step of STEPS) {
      this.steps[step].setEffectiveWeight(
        locomotion * running * this.stepWeights[step] * stepScale,
      );
    }

    for (const pose of POSES) {
      if (pose !== 'locomotion') {
        this.moves[pose].setEffectiveWeight(this.weights[pose] * scale);
      }
    }
  }
}

/**
 * How far into a clip the body first gets close to its lowest point, in seconds.
 * Used to line up movements that end on the ground, such as tackles.
 */
function timeToGround(clip: AnimationClip): number {
  const track = clip.tracks.find((candidate) => candidate.name === `${characterAnimations.rootBone}.position`);
  if (!track || track.times.length === 0) {
    return 0;
  }

  const heights: number[] = [];
  for (let i = 1; i < track.values.length; i += 3) {
    heights.push(track.values[i] ?? 0);
  }
  const start = heights[0] ?? 0;
  const lowest = Math.min(...heights);
  // Close to the ground: most of the way down from the starting height.
  const nearGround = lowest + (start - lowest) * 0.15;
  const index = heights.findIndex((height) => height <= nearGround);
  return track.times[Math.max(0, index)] ?? 0;
}
