import { describe, expect, it } from 'vitest';
import { pickClosest, pickInDirection } from './TargetPicking';

const at = (x: number, z: number) => ({ x, y: 0, z });

describe('pickInDirection', () => {
  it('picks the teammate the stick points at', () => {
    const mates = [at(10, 0), at(0, 10), at(-10, 0)];
    expect(pickInDirection(at(0, 0), at(0, 1), mates, 40)).toBe(1);
  });

  it('picks the one closest to the direction when several are within the angle', () => {
    const mates = [at(10, 5), at(10, 1)];
    expect(pickInDirection(at(0, 0), at(1, 0), mates, 40)).toBe(1);
  });

  it('finds nobody when everyone is too far off to the side', () => {
    expect(pickInDirection(at(0, 0), at(1, 0), [at(0, 10), at(-5, 0)], 40)).toBe(-1);
  });

  it('skips someone standing right next to the passer', () => {
    expect(pickInDirection(at(0, 0), at(1, 0), [at(0.5, 0)], 40)).toBe(-1);
  });

  it('finds nobody when the help angle is zero', () => {
    expect(pickInDirection(at(0, 0), at(1, 0), [at(10, 0)], 0)).toBe(-1);
  });

  it('finds nobody without a direction', () => {
    expect(pickInDirection(at(0, 0), at(0, 0), [at(10, 0)], 40)).toBe(-1);
  });
});

describe('pickClosest', () => {
  it('picks the point closest to the target', () => {
    expect(pickClosest(at(4, 0), [at(0, 0), at(5, 1), at(9, 0)])).toBe(1);
  });

  it('ignores height', () => {
    expect(pickClosest({ x: 0, y: 10, z: 0 }, [at(3, 0), at(1, 0)])).toBe(1);
  });

  it('finds nothing in an empty list', () => {
    expect(pickClosest(at(0, 0), [])).toBe(-1);
  });
});
