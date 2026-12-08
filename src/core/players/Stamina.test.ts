import { describe, expect, it } from 'vitest';
import { Stamina } from './Stamina';

const SPRINT_TIME = 3;
const REFILL_TIME = 6;
const REFILL_DELAY = 0.5;
const RESTART_LEVEL = 0.3;

function create(): Stamina {
  return new Stamina({
    sprintTime: SPRINT_TIME,
    refillTime: REFILL_TIME,
    refillDelay: REFILL_DELAY,
    restartLevel: RESTART_LEVEL,
  });
}

/** Runs many small steps, the way the physics does. Returns how many of them sprinted. */
function run(stamina: Stamina, seconds: number, wantsToSprint: boolean): number {
  const step = 1 / 60;
  let sprinted = 0;
  for (let time = 0; time < seconds - 1e-9; time += step) {
    if (stamina.tick(step, wantsToSprint)) {
      sprinted++;
    }
  }
  return sprinted;
}

describe('Stamina', () => {
  it('starts full', () => {
    const stamina = create();

    expect(stamina.level).toBe(1);
    expect(stamina.exhausted).toBe(false);
  });

  it('lets the player sprint while there is energy left', () => {
    const stamina = create();

    expect(stamina.tick(0.1, true)).toBe(true);
    expect(stamina.level).toBeCloseTo(1 - 0.1 / SPRINT_TIME);
  });

  it('runs dry after the sprint time and then stops the sprint', () => {
    const stamina = create();
    let ranOut = 0;
    stamina.ranOut.subscribe(() => ranOut++);

    run(stamina, SPRINT_TIME + 0.05, true);

    expect(stamina.level).toBeLessThan(0.05);
    expect(stamina.exhausted).toBe(true);
    expect(ranOut).toBe(1);
    expect(stamina.tick(0.1, true)).toBe(false);
  });

  it('waits a moment after a sprint before filling up', () => {
    const stamina = create();
    stamina.tick(1, true);
    const afterSprint = stamina.level;

    stamina.tick(REFILL_DELAY * 0.9, false);
    expect(stamina.level).toBe(afterSprint);

    stamina.tick(REFILL_DELAY * 0.1 + 1, false);
    expect(stamina.level).toBeCloseTo(afterSprint + 1 / REFILL_TIME);
  });

  it('fills up from empty in the refill time, and never above full', () => {
    const stamina = create();
    run(stamina, SPRINT_TIME + 0.05, true);

    run(stamina, REFILL_DELAY + REFILL_TIME + 1, false);

    expect(stamina.level).toBe(1);
  });

  it('keeps the player from sprinting until the bar reaches the restart level', () => {
    const stamina = create();
    let restored = 0;
    stamina.restored.subscribe(() => restored++);
    run(stamina, SPRINT_TIME + 0.05, true);

    // Holding sprint the whole time still fills the bar, without sprinting.
    const almost = REFILL_DELAY + RESTART_LEVEL * REFILL_TIME - 0.1;
    expect(run(stamina, almost, true)).toBe(0);
    expect(stamina.exhausted).toBe(true);

    run(stamina, 0.2, true);
    expect(stamina.exhausted).toBe(false);
    expect(restored).toBe(1);
    expect(stamina.tick(0.1, true)).toBe(true);
  });

  it('can be filled at once', () => {
    const stamina = create();
    run(stamina, SPRINT_TIME + 0.05, true);

    stamina.refill();

    expect(stamina.level).toBe(1);
    expect(stamina.exhausted).toBe(false);
    expect(stamina.tick(0.1, true)).toBe(true);
  });

  it('follows new timings at once', () => {
    const stamina = create();

    stamina.timings = { ...stamina.timings, sprintTime: 1 };
    stamina.tick(0.5, true);

    expect(stamina.level).toBeCloseTo(0.5);
  });
});
