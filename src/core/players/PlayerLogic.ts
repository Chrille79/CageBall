import { Signal } from '../Signal';
import { PlayerState } from './PlayerState';
import type { PlayerTimings } from './PlayerTimings';

/**
 * The rules for one player: when they can take the ball, pass, shoot and tackle,
 * and what happens when they get tackled. Knows nothing about physics or input.
 */
export class PlayerLogic {
  private stateTimeLeft = 0;
  private tackleCooldownLeft = 0;
  private diveCooldownLeft = 0;
  private pickupCooldownLeft = 0;
  private currentState: PlayerState = PlayerState.Ready;
  private holdsBall = false;

  readonly ballTaken = new Signal<void>();

  /** Raised whenever the player stops having the ball, for any reason. */
  readonly ballLost = new Signal<void>();

  readonly passed = new Signal<void>();

  readonly shot = new Signal<void>();

  readonly tackleStarted = new Signal<void>();

  readonly tackleEnded = new Signal<void>();

  /** Raised when a goalkeeper throws themselves to save a shot. */
  readonly diveStarted = new Signal<void>();

  readonly diveEnded = new Signal<void>();

  /** Raised when the player heads the ball. */
  readonly headed = new Signal<void>();

  /** Raised when the player throws themselves backwards and kicks the ball over their head. */
  readonly bicycleKicked = new Signal<void>();

  /** Raised when the player is back on their feet after a bicycle kick. */
  readonly bicycleKickEnded = new Signal<void>();

  /** Raised when the player stops a shot: takes a fast ball, or takes the ball in a dive. */
  readonly saved = new Signal<void>();

  /** Raised when this player gets knocked down by a tackle. */
  readonly tackled = new Signal<void>();

  /** Raised when the player gets back up after being tackled. */
  readonly recovered = new Signal<void>();

  /** Can be swapped while the game runs, so the settings panel takes effect at once. */
  timings: PlayerTimings;

  constructor(timings: PlayerTimings) {
    this.timings = timings;
  }

  get state(): PlayerState {
    return this.currentState;
  }

  get hasBall(): boolean {
    return this.holdsBall;
  }

  get canMove(): boolean {
    return this.currentState === PlayerState.Ready;
  }

  get canTakeBall(): boolean {
    const onTheirFeet =
      this.currentState === PlayerState.Ready || this.currentState === PlayerState.Diving;
    return onTheirFeet && !this.holdsBall && this.pickupCooldownLeft <= 0;
  }

  get canDive(): boolean {
    return this.currentState === PlayerState.Ready && !this.holdsBall && this.diveCooldownLeft <= 0;
  }

  /**
   * Can head a ball or kick it over their head: on their feet, free and without the ball,
   * and not just after playing it, so that the same ball is not played twice.
   */
  get canPlayHighBall(): boolean {
    return (
      this.currentState === PlayerState.Ready && !this.holdsBall && this.pickupCooldownLeft <= 0
    );
  }

  get canTackle(): boolean {
    return this.currentState === PlayerState.Ready && !this.holdsBall && this.tackleCooldownLeft <= 0;
  }

  get canKick(): boolean {
    return this.currentState === PlayerState.Ready && this.holdsBall;
  }

  /** Moves time forward. Call once per physics step. */
  tick(deltaTime: number): void {
    this.pickupCooldownLeft = Math.max(0, this.pickupCooldownLeft - deltaTime);

    if (this.currentState === PlayerState.Ready) {
      this.tackleCooldownLeft = Math.max(0, this.tackleCooldownLeft - deltaTime);
      this.diveCooldownLeft = Math.max(0, this.diveCooldownLeft - deltaTime);
      return;
    }

    this.stateTimeLeft -= deltaTime;
    if (this.stateTimeLeft > 0) {
      return;
    }

    const finished = this.currentState;
    this.currentState = PlayerState.Ready;
    if (finished === PlayerState.Tackling) {
      this.tackleCooldownLeft = this.timings.tackleCooldown;
      this.tackleEnded.emit();
    } else if (finished === PlayerState.Diving) {
      this.diveCooldownLeft = this.timings.diveCooldown;
      this.diveEnded.emit();
    } else if (finished === PlayerState.BicycleKick) {
      this.bicycleKickEnded.emit();
    } else {
      this.recovered.emit();
    }
  }

  /** Takes the ball. Say `fastBall` when the ball came flying, so that it counts as a save. */
  tryTakeBall(fastBall = false): boolean {
    if (!this.canTakeBall) {
      return false;
    }

    this.holdsBall = true;
    this.ballTaken.emit();
    if (fastBall || this.currentState === PlayerState.Diving) {
      this.saved.emit();
    }
    return true;
  }

  tryPass(): boolean {
    if (!this.canKick) {
      return false;
    }

    this.loseBall();
    this.passed.emit();
    return true;
  }

  tryShoot(): boolean {
    if (!this.canKick) {
      return false;
    }

    this.loseBall();
    this.shot.emit();
    return true;
  }

  /** Lets go of the ball without kicking it, for example when it gets stuck behind something. */
  dropBall(): void {
    if (this.holdsBall) {
      this.loseBall();
    }
  }

  /** Heads the ball. The caller sends the ball away. */
  tryHeader(): boolean {
    if (!this.canPlayHighBall) {
      return false;
    }

    // The ball must get away from the head before the same player can take it.
    this.pickupCooldownLeft = this.timings.ballPickupCooldown;
    this.headed.emit();
    return true;
  }

  /** Kicks the ball over the head and lands on the ground. The caller sends the ball away. */
  tryBicycleKick(): boolean {
    if (!this.canPlayHighBall) {
      return false;
    }

    this.currentState = PlayerState.BicycleKick;
    this.stateTimeLeft = this.timings.bicycleKickDuration;
    this.pickupCooldownLeft = this.timings.ballPickupCooldown;
    this.bicycleKicked.emit();
    return true;
  }

  tryStartTackle(): boolean {
    if (!this.canTackle) {
      return false;
    }

    this.currentState = PlayerState.Tackling;
    this.stateTimeLeft = this.timings.tackleDuration;
    this.tackleStarted.emit();
    return true;
  }

  tryStartDive(): boolean {
    if (!this.canDive) {
      return false;
    }

    this.currentState = PlayerState.Diving;
    this.stateTimeLeft = this.timings.diveDuration;
    this.diveStarted.emit();
    return true;
  }

  /** Knocks this player down. Returns false if they are already down. */
  receiveTackle(): boolean {
    if (this.currentState === PlayerState.Stunned) {
      return false;
    }

    const wasTackling = this.currentState === PlayerState.Tackling;
    const wasDiving = this.currentState === PlayerState.Diving;
    const wasKicking = this.currentState === PlayerState.BicycleKick;
    this.currentState = PlayerState.Stunned;
    this.stateTimeLeft = this.timings.stunDuration;
    if (wasTackling) {
      this.tackleCooldownLeft = this.timings.tackleCooldown;
      this.tackleEnded.emit();
    }
    if (wasDiving) {
      this.diveCooldownLeft = this.timings.diveCooldown;
      this.diveEnded.emit();
    }
    if (wasKicking) {
      this.bicycleKickEnded.emit();
    }

    if (this.holdsBall) {
      this.loseBall();
    }

    this.tackled.emit();
    return true;
  }

  private loseBall(): void {
    this.holdsBall = false;
    this.pickupCooldownLeft = this.timings.ballPickupCooldown;
    this.ballLost.emit();
  }
}
