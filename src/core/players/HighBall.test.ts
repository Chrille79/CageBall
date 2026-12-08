import { describe, expect, it } from 'vitest';
import { vec3 } from '../math/Vec3';
import { BufferedPress, inHighBallZone } from './HighBall';

const zone = { minHeight: 1.2, maxHeight: 2.5, reach: 1.3 };

describe('inHighBallZone', () => {
  it('takes a ball at head height within reach', () => {
    expect(inHighBallZone(vec3(0, 0, 0), vec3(1, 1.8, 0.5), zone)).toBe(true);
  });

  it('leaves a ball that is too low, too high or too far away', () => {
    const feet = vec3(0, 0, 0);
    expect(inHighBallZone(feet, vec3(0.5, 1.1, 0), zone)).toBe(false);
    expect(inHighBallZone(feet, vec3(0.5, 2.6, 0), zone)).toBe(false);
    expect(inHighBallZone(feet, vec3(1, 1.8, 1), zone)).toBe(false);
  });

  it('measures the height from the feet, not from the ground', () => {
    expect(inHighBallZone(vec3(0, 1, 0), vec3(0, 1.8, 0), zone)).toBe(false);
    expect(inHighBallZone(vec3(0, 1, 0), vec3(0, 2.8, 0), zone)).toBe(true);
  });
});

describe('BufferedPress', () => {
  it('remembers a press for the waiting time and then forgets it', () => {
    const press = new BufferedPress(0.25);
    press.press();

    press.tick(0.2);
    expect(press.waiting).toBe(true);
    press.tick(0.1);
    expect(press.waiting).toBe(false);
  });

  it('starts the wait over on a new press', () => {
    const press = new BufferedPress(0.25);
    press.press();
    press.tick(0.2);
    press.press();
    press.tick(0.2);

    expect(press.waiting).toBe(true);
  });

  it('can be used up', () => {
    const press = new BufferedPress(0.25);
    press.press();
    press.clear();

    expect(press.waiting).toBe(false);
  });

  it('still counts on the frame of the press with no waiting time', () => {
    const press = new BufferedPress(0);
    press.press();

    expect(press.waiting).toBe(true);
    press.tick(1 / 60);
    expect(press.waiting).toBe(false);
  });
});
