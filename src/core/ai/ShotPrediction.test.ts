import { describe, expect, it } from 'vitest';
import { vec3 } from '../math/Vec3';
import { predictCrossing } from './ShotPrediction';

describe('predictCrossing', () => {
  it('finds where and when a ball passes the line', () => {
    const crossing = predictCrossing(vec3(10, 0, 1), vec3(20, 0, 4), 20);
    expect(crossing?.time).toBeCloseTo(0.5);
    expect(crossing?.z).toBeCloseTo(3);
  });

  it('works towards the west goal too', () => {
    const crossing = predictCrossing(vec3(-10, 0, 0), vec3(-10, 0, -2), -20);
    expect(crossing?.time).toBeCloseTo(1);
    expect(crossing?.z).toBeCloseTo(-2);
  });

  it('gives nothing for a ball that moves away from the line', () => {
    expect(predictCrossing(vec3(10, 0, 0), vec3(-20, 0, 0), 20)).toBeUndefined();
  });

  it('gives nothing for a ball that does not move along the pitch', () => {
    expect(predictCrossing(vec3(10, 0, 0), vec3(0, 0, 5), 20)).toBeUndefined();
  });
});
