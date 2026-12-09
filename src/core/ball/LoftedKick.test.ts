import { describe, expect, it } from 'vitest';
import { vec3, type Vec3 } from '../math/Vec3';
import { loftedKick, type BallFlight } from './LoftedKick';

const flight: BallFlight = { gravity: 9.81 * 1.6, drag: 0.15, step: 1 / 60 };

/** Moves a ball the way the physics does, and gives where it is after `time` and how high it got. */
function fly(from: Vec3, velocity: Vec3, time: number): { at: Vec3; top: number } {
  const kept = 1 / (1 + flight.step * flight.drag);
  const position = { ...from };
  const speed = { ...velocity };
  let top = from.y;
  for (let t = 0; t < time - 1e-9; t += flight.step) {
    speed.y -= flight.gravity * flight.step;
    speed.x *= kept;
    speed.y *= kept;
    speed.z *= kept;
    position.x += speed.x * flight.step;
    position.y += speed.y * flight.step;
    position.z += speed.z * flight.step;
    top = Math.max(top, position.y);
  }
  return { at: position, top };
}

describe('loftedKick', () => {
  it('lands the ball on the target at the wanted height', () => {
    const from = vec3(0, 0.11, 0);
    const to = vec3(18, 1.7, 7);
    const kick = loftedKick(from, to, 4, flight);
    const { at } = fly(from, kick.velocity, kick.time);

    expect(at.x).toBeCloseTo(to.x, 2);
    expect(at.y).toBeCloseTo(to.y, 2);
    expect(at.z).toBeCloseTo(to.z, 2);
  });

  it('rises about as high as asked on the way', () => {
    const from = vec3(0, 0.11, 0);
    const kick = loftedKick(from, vec3(20, 0.11, 0), 4, flight);
    const { top } = fly(from, kick.velocity, kick.time);

    expect(top - from.y).toBeGreaterThan(3.5);
    expect(top - from.y).toBeLessThan(4.5);
  });

  it('takes the same time whatever the distance, and goes faster for a longer pass', () => {
    const from = vec3(0, 0.11, 0);
    const short = loftedKick(from, vec3(8, 1.7, 0), 4, flight);
    const long = loftedKick(from, vec3(25, 1.7, 0), 4, flight);

    expect(long.time).toBeCloseTo(short.time, 5);
    expect(long.velocity.x).toBeGreaterThan(short.velocity.x * 2.5);
  });

  it('flies higher than the target even when asked for a low arc', () => {
    const from = vec3(0, 0.11, 0);
    const to = vec3(10, 2, 0);
    const kick = loftedKick(from, to, 0.5, flight);
    const { at } = fly(from, kick.velocity, kick.time);

    expect(at.y).toBeCloseTo(to.y, 2);
    expect(kick.velocity.y).toBeGreaterThan(0);
  });

  it('goes straight up and down for a target right above the start', () => {
    const kick = loftedKick(vec3(3, 0.11, 3), vec3(3, 0.11, 3), 4, flight);

    expect(kick.velocity.x).toBe(0);
    expect(kick.velocity.z).toBe(0);
    expect(kick.velocity.y).toBeGreaterThan(0);
  });
});
