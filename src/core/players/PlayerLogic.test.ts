import { describe, expect, it } from 'vitest';
import type { Signal } from '../Signal';
import { PlayerLogic } from './PlayerLogic';
import { PlayerState } from './PlayerState';

const TACKLE_DURATION = 0.25;
const TACKLE_COOLDOWN = 0.8;
const DIVE_DURATION = 0.3;
const DIVE_COOLDOWN = 1;
const STUN_DURATION = 1;
const BICYCLE_KICK_DURATION = 1.2;
const PICKUP_COOLDOWN = 0.5;

function create(): PlayerLogic {
  return new PlayerLogic({
    tackleDuration: TACKLE_DURATION,
    tackleCooldown: TACKLE_COOLDOWN,
    diveDuration: DIVE_DURATION,
    diveCooldown: DIVE_COOLDOWN,
    stunDuration: STUN_DURATION,
    bicycleKickDuration: BICYCLE_KICK_DURATION,
    ballPickupCooldown: PICKUP_COOLDOWN,
  });
}

/** Counts how many times the given signals are raised, all together. */
function counter(...signals: Signal<void>[]): { count: number } {
  const result = { count: 0 };
  for (const signal of signals) {
    signal.subscribe(() => result.count++);
  }
  return result;
}

describe('PlayerLogic', () => {
  it('gives the ball once', () => {
    const player = create();
    const taken = counter(player.ballTaken);

    expect(player.tryTakeBall()).toBe(true);
    expect(player.tryTakeBall()).toBe(false);
    expect(player.hasBall).toBe(true);
    expect(taken.count).toBe(1);
  });

  it('does nothing when passing without the ball', () => {
    const player = create();
    const passes = counter(player.passed);

    expect(player.tryPass()).toBe(false);
    expect(passes.count).toBe(0);
  });

  it('loses the ball and raises passed when passing with the ball', () => {
    const player = create();
    const passes = counter(player.passed);
    const lost = counter(player.ballLost);
    player.tryTakeBall();

    expect(player.tryPass()).toBe(true);
    expect(player.hasBall).toBe(false);
    expect(passes.count).toBe(1);
    expect(lost.count).toBe(1);
  });

  it('loses the ball and raises shot when shooting with the ball', () => {
    const player = create();
    const shots = counter(player.shot);
    player.tryTakeBall();

    expect(player.tryShoot()).toBe(true);
    expect(player.hasBall).toBe(false);
    expect(shots.count).toBe(1);
  });

  it('cannot take the ball again after a kick until the pickup cooldown is over', () => {
    const player = create();
    player.tryTakeBall();
    player.tryPass();

    expect(player.tryTakeBall()).toBe(false);
    player.tick(PICKUP_COOLDOWN * 0.5);
    expect(player.tryTakeBall()).toBe(false);
    player.tick(PICKUP_COOLDOWN * 0.6);
    expect(player.tryTakeBall()).toBe(true);
  });

  it('is not allowed to tackle with the ball', () => {
    const player = create();
    player.tryTakeBall();

    expect(player.tryStartTackle()).toBe(false);
    expect(player.state).toBe(PlayerState.Ready);
  });

  it('tackles for the duration and then needs a cooldown', () => {
    const player = create();
    const started = counter(player.tackleStarted);
    const ended = counter(player.tackleEnded);

    expect(player.tryStartTackle()).toBe(true);
    expect(player.state).toBe(PlayerState.Tackling);
    expect(player.canMove).toBe(false);

    player.tick(TACKLE_DURATION + 0.01);
    expect(player.state).toBe(PlayerState.Ready);
    expect(started.count).toBe(1);
    expect(ended.count).toBe(1);

    expect(player.tryStartTackle()).toBe(false);
    player.tick(TACKLE_COOLDOWN + 0.01);
    expect(player.tryStartTackle()).toBe(true);
  });

  it('is stunned and loses the ball when tackled', () => {
    const player = create();
    const tackled = counter(player.tackled);
    const lost = counter(player.ballLost);
    player.tryTakeBall();

    expect(player.receiveTackle()).toBe(true);

    expect(player.state).toBe(PlayerState.Stunned);
    expect(player.hasBall).toBe(false);
    expect(player.canTakeBall).toBe(false);
    expect(tackled.count).toBe(1);
    expect(lost.count).toBe(1);
  });

  it('ignores a tackle while already down', () => {
    const player = create();
    player.receiveTackle();

    expect(player.receiveTackle()).toBe(false);
  });

  it('gets back up after the stun duration and raises recovered', () => {
    const player = create();
    const recovered = counter(player.recovered);
    player.receiveTackle();

    player.tick(STUN_DURATION * 0.5);
    expect(player.state).toBe(PlayerState.Stunned);

    player.tick(STUN_DURATION * 0.6);
    expect(player.state).toBe(PlayerState.Ready);
    expect(recovered.count).toBe(1);
  });

  it('ends its own tackle when tackled in the middle of it', () => {
    const player = create();
    const ended = counter(player.tackleEnded);
    player.tryStartTackle();

    player.receiveTackle();

    expect(player.state).toBe(PlayerState.Stunned);
    expect(ended.count).toBe(1);
  });

  it('drops the ball without a pass or a shot', () => {
    const player = create();
    const kicks = counter(player.passed, player.shot);
    player.tryTakeBall();

    player.dropBall();

    expect(player.hasBall).toBe(false);
    expect(kicks.count).toBe(0);
  });

  it('dives for the duration and then needs a cooldown', () => {
    const player = create();
    const started = counter(player.diveStarted);
    const ended = counter(player.diveEnded);

    expect(player.tryStartDive()).toBe(true);
    expect(player.state).toBe(PlayerState.Diving);
    expect(player.tryStartDive()).toBe(false);

    player.tick(DIVE_DURATION + 0.01);
    expect(player.state).toBe(PlayerState.Ready);
    expect(player.canDive).toBe(false);

    player.tick(DIVE_COOLDOWN + 0.01);
    expect(player.canDive).toBe(true);
    expect(started.count).toBe(1);
    expect(ended.count).toBe(1);
  });

  it('is not allowed to dive with the ball', () => {
    const player = create();
    player.tryTakeBall();
    expect(player.tryStartDive()).toBe(false);
  });

  it('counts a ball taken in a dive as a save', () => {
    const player = create();
    const saves = counter(player.saved);
    player.tryStartDive();

    expect(player.tryTakeBall()).toBe(true);

    expect(saves.count).toBe(1);
    expect(player.hasBall).toBe(true);
  });

  it('counts a fast ball as a save, but not a slow one', () => {
    const slow = create();
    const fast = create();
    const saves = counter(slow.saved, fast.saved);

    slow.tryTakeBall();
    expect(saves.count).toBe(0);

    fast.tryTakeBall(true);
    expect(saves.count).toBe(1);
  });

  it('ends its own dive when tackled in the middle of it', () => {
    const player = create();
    const ended = counter(player.diveEnded);
    player.tryStartDive();

    player.receiveTackle();

    expect(player.state).toBe(PlayerState.Stunned);
    expect(ended.count).toBe(1);
  });

  describe('high balls', () => {
    it('heads the ball when free, and not while holding the ball', () => {
      const player = create();
      const headers = counter(player.headed);

      expect(player.tryHeader()).toBe(true);
      expect(headers.count).toBe(1);
      expect(player.state).toBe(PlayerState.Ready);

      player.tick(PICKUP_COOLDOWN + 0.01);
      player.tryTakeBall();
      expect(player.tryHeader()).toBe(false);
      expect(headers.count).toBe(1);
    });

    it('cannot take or head the ball again right after heading it', () => {
      const player = create();
      player.tryHeader();

      expect(player.tryTakeBall()).toBe(false);
      expect(player.tryHeader()).toBe(false);
      player.tick(PICKUP_COOLDOWN + 0.01);
      expect(player.tryHeader()).toBe(true);
    });

    it('lies on the ground after a bicycle kick and gets up when it is over', () => {
      const player = create();
      const kicks = counter(player.bicycleKicked);
      const ended = counter(player.bicycleKickEnded);
      const recovered = counter(player.recovered);

      expect(player.tryBicycleKick()).toBe(true);
      expect(kicks.count).toBe(1);
      expect(player.state).toBe(PlayerState.BicycleKick);
      expect(player.canMove).toBe(false);
      expect(player.canTakeBall).toBe(false);
      expect(player.tryHeader()).toBe(false);
      expect(player.tryBicycleKick()).toBe(false);

      player.tick(BICYCLE_KICK_DURATION - 0.01);
      expect(player.state).toBe(PlayerState.BicycleKick);
      player.tick(0.02);
      expect(player.state).toBe(PlayerState.Ready);
      expect(ended.count).toBe(1);
      expect(recovered.count).toBe(0);
    });

    it('ends the bicycle kick when tackled on the ground', () => {
      const player = create();
      const ended = counter(player.bicycleKickEnded);
      player.tryBicycleKick();

      expect(player.receiveTackle()).toBe(true);
      expect(player.state).toBe(PlayerState.Stunned);
      expect(ended.count).toBe(1);
    });

    it('cannot play a high ball while tackling, diving or knocked down', () => {
      const tackling = create();
      tackling.tryStartTackle();
      const diving = create();
      diving.tryStartDive();
      const down = create();
      down.receiveTackle();

      for (const player of [tackling, diving, down]) {
        expect(player.tryHeader()).toBe(false);
        expect(player.tryBicycleKick()).toBe(false);
      }
    });
  });
});
