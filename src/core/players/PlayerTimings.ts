/** The durations that drive a player's actions. All values are in seconds. */
export interface PlayerTimings {
  /** How long a tackle lunge lasts. */
  readonly tackleDuration: number;
  /** Wait after a tackle ends before the next one can start. */
  readonly tackleCooldown: number;
  /** How long a goalkeeper's dive lasts. */
  readonly diveDuration: number;
  /** Wait after a dive ends before the next one can start. */
  readonly diveCooldown: number;
  /** How long a bicycle kick keeps the player on the ground, getting up included. */
  readonly bicycleKickDuration: number;
  /** How long a tackled player stays down. */
  readonly stunDuration: number;
  /** Wait after losing the ball before the same player can take it again. */
  readonly ballPickupCooldown: number;
}
