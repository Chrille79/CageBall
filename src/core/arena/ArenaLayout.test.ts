import { describe, expect, it } from 'vitest';
import { vec3, type Vec3 } from '../math/Vec3';
import { ArenaDimensions } from './ArenaDimensions';
import { computeArenaBoxes, distanceToEdge, goalAt } from './ArenaLayout';
import { ArenaSurfaceKind } from './ArenaSurfaceKind';
import { GoalSide } from './GoalSide';

const LENGTH = 40;
const WIDTH = 24;
const BOARD_HEIGHT = 1.2;
const FIELD_HEIGHT = 12;
const THICKNESS = 2;

const base = {
  length: LENGTH,
  width: WIDTH,
  boardHeight: BOARD_HEIGHT,
  fieldHeight: FIELD_HEIGHT,
  wallThickness: THICKNESS,
};

const sharp = new ArenaDimensions(base);

function rounded(cornerRadius = 4, cornerSegments = 6): ArenaDimensions {
  return new ArenaDimensions({ ...base, cornerRadius, cornerSegments });
}

const allShapes: [string, ArenaDimensions][] = [
  ['sharp corners', sharp],
  ['radius 4 in 6 pieces', rounded()],
  ['radius 8 in 3 pieces', rounded(8, 3)],
  ['radius 1 in 1 piece', rounded(1, 1)],
];

const withGoals = rounded().withGoals(6, 2.4, 1.5);

function countOfKind(dimensions: ArenaDimensions, kind: ArenaSurfaceKind): number {
  return computeArenaBoxes(dimensions).filter((box) => box.kind === kind).length;
}

function blocked(dimensions: ArenaDimensions, x: number, y: number, z: number): boolean {
  return computeArenaBoxes(dimensions).some((box) => box.contains(vec3(x, y, z)));
}

function show(point: Vec3): string {
  return `(${point.x}, ${point.y}, ${point.z})`;
}

function* gridPoints(dimensions: ArenaDimensions, minY: number, maxY: number): Generator<Vec3> {
  const step = 0.5;
  const maxX = dimensions.length * 0.5 + 1.75;
  const maxZ = dimensions.width * 0.5 + 1.75;
  const heights =
    minY === maxY
      ? [minY]
      : [minY, (minY + maxY) * 0.5, maxY, BOARD_HEIGHT - 0.05, BOARD_HEIGHT + 0.05];

  for (let x = -maxX; x <= maxX; x += step) {
    for (let z = -maxZ; z <= maxZ; z += step) {
      for (const y of heights) {
        yield vec3(x, y, z);
      }
    }
  }
}

describe('computeArenaBoxes', () => {
  it('returns floor, roof, four boards and four field walls for sharp corners', () => {
    expect(computeArenaBoxes(sharp)).toHaveLength(10);
    expect(countOfKind(sharp, ArenaSurfaceKind.Floor)).toBe(1);
    expect(countOfKind(sharp, ArenaSurfaceKind.Board)).toBe(4);
    expect(countOfKind(sharp, ArenaSurfaceKind.EnergyField)).toBe(5);
  });

  it('adds one piece for every segment in every rounded corner', () => {
    const dimensions = rounded(4, 6);

    expect(computeArenaBoxes(dimensions)).toHaveLength(10 + 2 * 4 * 6);
    expect(countOfKind(dimensions, ArenaSurfaceKind.Board)).toBe(4 + 4 * 6);
  });

  it.each(allShapes)('gives every box its own name (%s)', (_, dimensions) => {
    const names = computeArenaBoxes(dimensions).map((box) => box.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it.each(allShapes)('leaves the play area empty (%s)', (_, dimensions) => {
    const boxes = computeArenaBoxes(dimensions);
    const wronglyBlocked: string[] = [];

    for (const point of gridPoints(dimensions, 0.01, FIELD_HEIGHT - 0.01)) {
      if (distanceToEdge(dimensions, point.x, point.z) < -0.05 && boxes.some((b) => b.contains(point))) {
        wronglyBlocked.push(show(point));
      }
    }

    expect(wronglyBlocked).toEqual([]);
  });

  it.each(allShapes)('closes the walls all the way around (%s)', (_, dimensions) => {
    const boxes = computeArenaBoxes(dimensions);
    const gaps: string[] = [];

    // Every point between 0.3 and 1.5 meters outside the edge must be inside a wall, at every height.
    for (const point of gridPoints(dimensions, 0.05, FIELD_HEIGHT - 0.05)) {
      const distance = distanceToEdge(dimensions, point.x, point.z);
      if (distance > 0.3 && distance < 1.5 && !boxes.some((b) => b.contains(point))) {
        gaps.push(show(point));
      }
    }

    expect(gaps).toEqual([]);
  });

  it.each(allShapes)('closes floor and roof (%s)', (_, dimensions) => {
    const boxes = computeArenaBoxes(dimensions);
    const gaps: string[] = [];

    for (const y of [-0.5, FIELD_HEIGHT + 0.5]) {
      for (const point of gridPoints(dimensions, y, y)) {
        if (!boxes.some((b) => b.contains(point))) {
          gaps.push(show(point));
        }
      }
    }

    expect(gaps).toEqual([]);
  });

  it('has low boards with the energy field starting above them', () => {
    const boxes = computeArenaBoxes(rounded());
    const lowPoint = vec3(LENGTH * 0.5 + 0.5, BOARD_HEIGHT * 0.5, 0);
    const highPoint = vec3(LENGTH * 0.5 + 0.5, BOARD_HEIGHT + 1, 0);

    expect(boxes.filter((b) => b.contains(lowPoint)).map((b) => b.kind)).toEqual([
      ArenaSurfaceKind.Board,
    ]);
    expect(boxes.filter((b) => b.contains(highPoint)).map((b) => b.kind)).toEqual([
      ArenaSurfaceKind.EnergyField,
    ]);
  });

  it('keeps the field above the boards even with bad values', () => {
    const boxes = computeArenaBoxes(
      new ArenaDimensions({ ...base, boardHeight: 5, fieldHeight: 1, cornerRadius: 4, cornerSegments: 0 }),
    );

    expect(boxes.every((b) => b.size.x > 0 && b.size.y > 0 && b.size.z > 0)).toBe(true);
  });

  describe.each([
    ['east', 1],
    ['west', -1],
  ])('with goals, %s end', (_, side) => {
    const line = side * LENGTH * 0.5;

    it('leaves the goal mouth and the inside of the goal open', () => {
      expect(blocked(withGoals, line + side * 0.5, 1, 0)).toBe(false);
      expect(blocked(withGoals, line + side * 1.3, 0.2, 2.8)).toBe(false);
      expect(blocked(withGoals, line + side * 1.3, 2.3, -2.8)).toBe(false);
    });

    it('closes the goal behind, beside, above and below', () => {
      expect(blocked(withGoals, line + side * 2, 1, 0), 'behind the net').toBe(true);
      expect(blocked(withGoals, line + side * 0.5, 0.5, 3.5), 'beside the post, board height').toBe(true);
      expect(blocked(withGoals, line + side * 0.5, 2, -3.5), 'beside the post, above the board').toBe(true);
      expect(blocked(withGoals, line + side * 0.5, 3, 0), 'above the crossbar').toBe(true);
      expect(blocked(withGoals, line + side * 1.3, 2.6, 0), 'above the net').toBe(true);
      expect(blocked(withGoals, line + side * 1.3, -0.5, 0), 'under the goal').toBe(true);
    });
  });

  it('marks the goal parts as goal, each with its own name', () => {
    const names = computeArenaBoxes(withGoals).map((box) => box.name);

    expect(countOfKind(withGoals, ArenaSurfaceKind.Goal)).toBe(8);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('ArenaDimensions', () => {
  it('never lets the corner radius exceed what the pitch allows', () => {
    const dimensions = new ArenaDimensions({ ...base, cornerRadius: 100, cornerSegments: 6 });

    expect(dimensions.effectiveCornerRadius).toBeLessThan(WIDTH * 0.5);
    expect(rounded(-3).effectiveCornerRadius).toBe(0);
  });
});

describe('distanceToEdge', () => {
  it('is negative inside and positive outside', () => {
    const dimensions = rounded(4);

    expect(distanceToEdge(dimensions, 0, 0)).toBeCloseTo(-12, 3);
    expect(distanceToEdge(dimensions, LENGTH * 0.5 + 1, 0)).toBeCloseTo(1, 3);

    // The sharp corner of the rectangle is cut off by the rounding, so it is outside.
    expect(distanceToEdge(dimensions, LENGTH * 0.5 - 0.1, WIDTH * 0.5 - 0.1)).toBeGreaterThan(0);
  });
});

describe('goalAt', () => {
  it('needs the whole ball over the line, between the posts and under the bar', () => {
    const radius = 0.3;
    const line = LENGTH * 0.5;

    expect(goalAt(withGoals, line + 0.4, 0.3, 1, radius)).toBe(GoalSide.East);
    expect(goalAt(withGoals, -line - 0.4, 0.3, -1, radius)).toBe(GoalSide.West);
    expect(goalAt(withGoals, line + 0.2, 0.3, 1, radius), 'not all over the line').toBe(GoalSide.None);
    expect(goalAt(withGoals, line + 0.4, 0.3, 3.5, radius), 'outside the post').toBe(GoalSide.None);
    expect(goalAt(withGoals, line + 0.4, 3, 0, radius), 'over the bar').toBe(GoalSide.None);
    expect(goalAt(rounded(), line + 0.4, 0.3, 0, radius), 'arena without goals').toBe(GoalSide.None);
  });
});
