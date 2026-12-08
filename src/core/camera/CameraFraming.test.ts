import { describe, expect, it } from 'vitest';
import { ZERO, vec3 } from '../math/Vec3';
import {
  cameraOffset,
  deltaAngle,
  easeSwing,
  mixFramings,
  smoothDamp,
  wantedFocus,
  type CameraFraming,
} from './CameraFraming';

const behindGoal: CameraFraming = {
  direction: 90,
  tilt: 42,
  distance: 17,
  fieldOfView: 50,
  lookHeight: 1,
  sideFollow: 0.6,
  depthFollow: 0.9,
  lookAhead: 0.25,
  endMargin: 6,
  nearEndMargin: 1,
};

const fromTheSide: CameraFraming = {
  ...behindGoal,
  direction: 0,
  distance: 27,
  sideFollow: 0.85,
  depthFollow: 0.45,
  endMargin: 12,
  nearEndMargin: 12,
};

const PITCH_LENGTH = 64;

describe('deltaAngle', () => {
  it('takes the shortest way around', () => {
    expect(deltaAngle(0, 90)).toBe(90);
    expect(deltaAngle(90, 0)).toBe(-90);
    expect(deltaAngle(170, -170)).toBe(20);
    expect(deltaAngle(-170, 170)).toBe(-20);
  });
});

describe('mixFramings', () => {
  it('gives the first view at 0 and the second at 1', () => {
    expect(mixFramings(behindGoal, fromTheSide, 0)).toEqual(behindGoal);
    expect(mixFramings(behindGoal, fromTheSide, 1)).toEqual(fromTheSide);
  });

  it('is halfway between the views at 0.5', () => {
    const middle = mixFramings(behindGoal, fromTheSide, 0.5);

    expect(middle.direction).toBeCloseTo(45);
    expect(middle.distance).toBeCloseTo(22);
  });
});

describe('easeSwing', () => {
  it('starts at 0 and ends at 1', () => {
    expect(easeSwing(0, 1)).toBe(0);
    expect(easeSwing(1, 1)).toBe(1);
  });

  it('moves evenly without softness and slowly at first with it', () => {
    expect(easeSwing(0.25, 0)).toBeCloseTo(0.25);
    expect(easeSwing(0.25, 1)).toBeLessThan(0.25);
    expect(easeSwing(0.5, 1)).toBeCloseTo(0.5);
  });
});

describe('wantedFocus', () => {
  it('is the center spot when the ball rests there', () => {
    expect(wantedFocus(behindGoal, ZERO, ZERO, PITCH_LENGTH)).toEqual(ZERO);
  });

  it('follows the ball less sideways than into the picture', () => {
    // Looking along X: X is into the picture, Z is sideways.
    const focus = wantedFocus(behindGoal, vec3(10, 0.3, 10), ZERO, PITCH_LENGTH);

    expect(focus.x).toBeCloseTo(9);
    expect(focus.z).toBeCloseTo(6);
    expect(focus.y).toBe(0);
  });

  it('aims ahead of a moving ball', () => {
    const still = wantedFocus(behindGoal, vec3(0, 0, 0), ZERO, PITCH_LENGTH);
    const moving = wantedFocus(behindGoal, vec3(0, 0, 0), vec3(8, 0, 0), PITCH_LENGTH);

    expect(moving.x).toBeGreaterThan(still.x);
  });

  it('stops earlier at the far end than at the end the camera stands at', () => {
    const farEnd = wantedFocus(behindGoal, vec3(32, 0, 0), ZERO, PITCH_LENGTH);
    const nearEnd = wantedFocus(behindGoal, vec3(-32, 0, 0), ZERO, PITCH_LENGTH);

    expect(farEnd.x).toBeCloseTo((32 - 6) * 0.9);
    expect(nearEnd.x).toBeCloseTo((-32 + 1) * 0.9);
  });
});

describe('cameraOffset', () => {
  it('stands behind and above the point it looks at', () => {
    const offset = cameraOffset(behindGoal);

    expect(offset.x).toBeLessThan(0);
    expect(offset.y).toBeGreaterThan(0);
    expect(offset.z).toBeCloseTo(0);
    expect(Math.hypot(offset.x, offset.y, offset.z)).toBeCloseTo(17);
  });

  it('is raised by the lift', () => {
    expect(cameraOffset(behindGoal, 3).y).toBeCloseTo(cameraOffset(behindGoal).y + 3);
  });
});

describe('smoothDamp', () => {
  it('moves towards the target without passing it', () => {
    let value = 0;
    let velocity = 0;
    const seen: number[] = [];

    for (let i = 0; i < 120; i++) {
      ({ value, velocity } = smoothDamp(value, 10, velocity, 0.25, 1 / 60));
      seen.push(value);
    }

    expect(seen[0]).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(10);
    expect(value).toBeCloseTo(10, 2);
  });

  it('stays put when no time passes', () => {
    expect(smoothDamp(3, 10, 2, 0.25, 0)).toEqual({ value: 3, velocity: 2 });
  });
});
