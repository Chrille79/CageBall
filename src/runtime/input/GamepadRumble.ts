import { rumbleSettings } from '../../content/settings/effects';
import { RumbleChannel, type RumblePulse } from '../../core/effects/Rumble';
import { PlayerState } from '../../core/players/PlayerState';
import type { SettingsStore } from '../../core/settings/Settings';
import type { Ball } from '../ball/Ball';
import type { Match } from '../match/Match';
import type { HumanController } from '../players/HumanController';
import type { Player } from '../players/Player';
import { gamepadAt, padIndexOf, type InputDevice } from './InputDevice';

/** How often we refresh an active vibration slice, in seconds. */
const SEND_INTERVAL = 0.04;

/** Each slice outlives one refresh interval slightly so rumble stays seamless without getting stuck. */
const SLICE_DURATION_MS = 90;

/** Minimal browser API surface for dual-motor gamepad vibration (Chrome, Edge, Safari, Firefox). */
interface DualRumbleActuator {
  playEffect?(
    type: 'dual-rumble',
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    },
  ): Promise<unknown>;
  reset?(): Promise<unknown>;
}

/** One person playing with a device and their controller. */
export interface RumbleParticipant {
  readonly device: InputDevice;
  readonly controller: HumanController;
}

interface PadEntry {
  readonly padIndex: number;
  readonly controller: HumanController;
  readonly channel: RumbleChannel;
  wasVibrating: boolean;
  sendCooldown: number;
}

/**
 * Drives dual-motor vibration on connected gamepads in response to match events.
 * Personal actions (shots, passes, tackles) rumble only the person involved;
 * big arena moments (goals, saves, energy field slams) rumble every active gamepad.
 */
export class GamepadRumble {
  private readonly feel;
  private entries: PadEntry[] = [];

  constructor(settings: SettingsStore, match: Match, ball: Ball) {
    this.feel = settings.values(rumbleSettings);

    for (const player of match.players) {
      player.shotFired.subscribe((charged) => {
        const scale = this.feel.shot * (0.45 + 0.55 * charged);
        this.rumbleSteerer(player, {
          strong: scale,
          weak: scale * 0.7,
          duration: 0.14 + 0.16 * charged,
        });
      });

      player.logic.bicycleKicked.subscribe(() => {
        const scale = this.feel.shot;
        this.rumbleSteerer(player, {
          strong: scale,
          weak: scale * 0.85,
          duration: 0.28,
        });
      });

      player.logic.passed.subscribe(() => {
        const scale = this.feel.pass;
        this.rumbleSteerer(player, {
          strong: scale * 0.4,
          weak: scale,
          duration: 0.1,
        });
      });

      player.logic.headed.subscribe(() => {
        const scale = this.feel.pass * 1.25;
        this.rumbleSteerer(player, {
          strong: scale * 0.7,
          weak: scale * 0.8,
          duration: 0.13,
        });
      });

      player.logic.tackled.subscribe(() => {
        const scale = this.feel.tackle;
        this.rumbleSteerer(player, {
          strong: scale,
          weak: scale * 0.85,
          duration: 0.26,
        });
        // Whoever landed the tackle also feels a sharp crunch.
        for (const entry of this.entries) {
          const steerer = entry.controller.player;
          if (steerer.team !== player.team && steerer.logic.state === PlayerState.Tackling) {
            this.trigger(entry, {
              strong: scale * 0.8,
              weak: scale * 0.9,
              duration: 0.18,
            });
          }
        }
      });
    }

    match.saved.subscribe(() => {
      const scale = this.feel.save;
      this.rumbleAll({
        strong: scale * 0.85,
        weak: scale * 0.6,
        duration: 0.22,
      });
    });

    ball.energyFieldHit.subscribe(({ info }) => {
      const scale = this.feel.energyField * info.strength * info.strength;
      this.rumbleAll({
        strong: scale * 0.35,
        weak: scale,
        duration: 0.16,
      });
    });

    match.flow.goalScored.subscribe(() => {
      const scale = this.feel.goal;
      this.rumbleAll({
        strong: scale,
        weak: scale * 0.75,
        duration: 0.65,
      });
    });

    match.flow.kickoff.subscribe(() => this.stopAll());
  }

  /** Updates which gamepads are playing right now. Stops vibration on anyone leaving. */
  setParticipants(participants: readonly RumbleParticipant[]): void {
    this.stopAll();
    this.entries = [];
    for (const participant of participants) {
      const padIndex = padIndexOf(participant.device);
      if (padIndex === undefined) {
        continue;
      }
      this.entries.push({
        padIndex,
        controller: participant.controller,
        channel: new RumbleChannel(),
        wasVibrating: false,
        sendCooldown: 0,
      });
    }
  }

  /** Call once per drawn frame with real seconds. */
  update(realDeltaTime: number): void {
    const master = this.feel.strength;
    for (const entry of this.entries) {
      entry.channel.step(realDeltaTime);
      entry.sendCooldown -= realDeltaTime;

      const motor = entry.channel.output(master);
      const isVibrating = motor.strong > 0.005 || motor.weak > 0.005;

      if (isVibrating) {
        if (!entry.wasVibrating || entry.sendCooldown <= 0) {
          this.send(entry.padIndex, motor.strong, motor.weak, SLICE_DURATION_MS);
          entry.wasVibrating = true;
          entry.sendCooldown = SEND_INTERVAL;
        }
      } else if (entry.wasVibrating) {
        this.stopPad(entry.padIndex);
        entry.wasVibrating = false;
        entry.sendCooldown = 0;
      }
    }
  }

  /** Stops every gamepad immediately. */
  stopAll(): void {
    for (const entry of this.entries) {
      entry.channel.clear();
      if (entry.wasVibrating) {
        this.stopPad(entry.padIndex);
        entry.wasVibrating = false;
      }
      entry.sendCooldown = 0;
    }
  }

  private rumbleSteerer(player: Player, pulse: RumblePulse): void {
    for (const entry of this.entries) {
      if (entry.controller.player === player) {
        this.trigger(entry, pulse);
      }
    }
  }

  private rumbleAll(pulse: RumblePulse): void {
    for (const entry of this.entries) {
      this.trigger(entry, pulse);
    }
  }

  private trigger(entry: PadEntry, pulse: RumblePulse): void {
    entry.channel.trigger(pulse);
    // Send right away on the next update instead of waiting for the previous cooldown.
    entry.sendCooldown = 0;
  }

  private send(padIndex: number, strong: number, weak: number, durationMs: number): void {
    const actuator = this.actuatorAt(padIndex);
    if (!actuator?.playEffect) {
      return;
    }
    try {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          strongMagnitude: strong,
          weakMagnitude: weak,
        })
        ?.catch(() => {});
    } catch {
      // Some browsers throw synchronously on unsupported effects or disconnected pads.
    }
  }

  private stopPad(padIndex: number): void {
    const actuator = this.actuatorAt(padIndex);
    if (!actuator) {
      return;
    }
    try {
      if (actuator.reset) {
        void actuator.reset()?.catch(() => {});
      } else if (actuator.playEffect) {
        void actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: 0,
            strongMagnitude: 0,
            weakMagnitude: 0,
          })
          ?.catch(() => {});
      }
    } catch {
      // Ignore disconnected pad errors.
    }
  }

  private actuatorAt(padIndex: number): DualRumbleActuator | undefined {
    const pad = gamepadAt(padIndex) as (Gamepad & { vibrationActuator?: DualRumbleActuator }) | undefined;
    return pad?.vibrationActuator;
  }
}
