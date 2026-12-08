import { describe, expect, it } from 'vitest';
import {
  applyDeadzone,
  forwardOf,
  kickVelocity,
  moveTowards,
  stickToWorld,
  turnTowards,
  yawOf,
} from './PlayerMotion';

describe('PlayerMotion', () => {
  it('reads yaw 0 as looking along +Z and 90 as looking along +X', () => {
    expect(forwardOf(0).z).toBeCloseTo(1);
    expect(forwardOf(90).x).toBeCloseTo(1);
    expect(yawOf({ x: 1, y: 0, z: 0 })).toBeCloseTo(90);
    expect(yawOf(forwardOf(-135))).toBeCloseTo(-135);
  });

  it('changes velocity by at most the allowed amount', () => {
    const next = moveTowards({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, 1);
    expect(next.x).toBeCloseTo(1);
    expect(next.z).toBeCloseTo(0);
  });

  it('lands exactly on the wanted velocity when it is within reach', () => {
    const next = moveTowards({ x: 6.5, y: 0, z: 0 }, { x: 7, y: 0, z: 0 }, 1);
    expect(next).toEqual({ x: 7, y: 0, z: 0 });
  });

  it('turns the shortest way around', () => {
    expect(turnTowards(170, -170, 15)).toBeCloseTo(185);
    expect(turnTowards(10, -30, 15)).toBeCloseTo(-5);
  });

  it('stops turning exactly at the wanted yaw', () => {
    expect(turnTowards(80, 90, 15)).toBe(90);
  });

  it('kicks straight ahead with the given speed and lift', () => {
    const flat = kickVelocity(90, 18, 0);
    expect(flat.x).toBeCloseTo(18);
    expect(flat.y).toBeCloseTo(0);

    const lifted = kickVelocity(0, 30, 30);
    expect(lifted.y).toBeCloseTo(15);
    expect(Math.hypot(lifted.x, lifted.y, lifted.z)).toBeCloseTo(30);
  });

  it('ignores a stick inside the dead zone', () => {
    expect(applyDeadzone(0.1, -0.1, 0.2)).toEqual({ x: 0, y: 0 });
  });

  it('gives full length at the edge of the stick and keeps the direction', () => {
    const full = applyDeadzone(0, 1, 0.2);
    expect(full.y).toBeCloseTo(1);

    const half = applyDeadzone(0.6, 0, 0.2);
    expect(half.x).toBeCloseTo(0.5);
    expect(half.y).toBeCloseTo(0);
  });

  it('never returns a stick longer than 1', () => {
    const corner = applyDeadzone(1, 1, 0.2);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1);
  });

  it('moves away from the camera when the stick points up', () => {
    const world = stickToWorld(0, 1, { x: 1, y: -0.5, z: 0 });
    expect(world.x).toBeCloseTo(1);
    expect(world.z).toBeCloseTo(0);
  });

  it('moves to the right on the screen when the stick points right', () => {
    // A camera looking along -Z has +X to its right.
    const world = stickToWorld(1, 0, { x: 0, y: -0.5, z: -1 });
    expect(world.x).toBeCloseTo(1);
    expect(world.z).toBeCloseTo(0);
  });

  it('still steers when the camera looks straight down', () => {
    const world = stickToWorld(1, 1, { x: 0, y: -1, z: 0 });
    expect(world).toEqual({ x: 1, y: 0, z: -1 });
  });
});
