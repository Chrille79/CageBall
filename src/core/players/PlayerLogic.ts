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
    return this.currentState === PlayerState.Ready && !this.holdsBall && this.pickupCooldownLeft <= 0;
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
    } else {
      this.recovered.emit();
    }
  }

  tryTakeBall(): boolean {
    if (!this.canTakeBall) {
      return false;
    }

    this.holdsBall = true;
    this.ballTaken.emit();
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

  tryStartTackle(): boolean {
    if (!this.canTackle) {
      return false;
    }

    this.currentState = PlayerState.Tackling;
    this.stateTimeLeft = this.timings.tackleDuration;
    this.tackleStarted.emit();
    return true;
  }

  /** Knocks this player down. Returns false if they are already down. */
  receiveTackle(): boolean {
    if (this.currentState === PlayerState.Stunned) {
      return false;
    }

    const wasTackling = this.currentState === PlayerState.Tackling;
    this.currentState = PlayerState.Stunned;
    this.stateTimeLeft = this.timings.stunDuration;
    if (wasTackling) {
      this.tackleCooldownLeft = this.timings.tackleCooldown;
      this.tackleEnded.emit();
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
