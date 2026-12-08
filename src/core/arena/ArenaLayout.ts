import { vec3 } from '../math/Vec3';
import { ArenaBox } from './ArenaBox';
import { ArenaDimensions } from './ArenaDimensions';
import { ArenaSurfaceKind } from './ArenaSurfaceKind';
import { GoalSide } from './GoalSide';

const MIN_SIZE = 0.1;
const CORNER_NAMES = ['NE', 'NW', 'SW', 'SE'] as const;

/**
 * Works out the collision boxes that close the arena: floor, boards, energy field walls and roof.
 * The grass is at y = 0, the pitch is centered on the origin, X runs goal to goal and Z sideline to sideline.
 * With a corner radius the corners are closed by a fan of short, turned wall pieces.
 */
export function computeArenaBoxes(dimensions: ArenaDimensions): ArenaBox[] {
  const length = Math.max(dimensions.length, MIN_SIZE);
  const width = Math.max(dimensions.width, MIN_SIZE);
  const thickness = Math.max(dimensions.wallThickness, MIN_SIZE);
  const boardHeight = Math.max(dimensions.boardHeight, MIN_SIZE);
  const fieldHeight = Math.max(dimensions.fieldHeight, boardHeight + MIN_SIZE);

  // The same arena with bad values repaired, so that corners and goals are fitted to the real size.
  const shape = new ArenaDimensions({
    length,
    width,
    boardHeight,
    fieldHeight,
    wallThickness: thickness,
    cornerRadius: dimensions.cornerRadius,
    cornerSegments: dimensions.cornerSegments,
    goalWidth: dimensions.goalWidth,
    goalHeight: dimensions.goalHeight,
    goalDepth: dimensions.goalDepth,
  });
  const radius = shape.effectiveCornerRadius;
  const segments = Math.max(1, dimensions.cornerSegments);
  const rounded = radius > 0.001;

  const hasGoals = shape.hasGoals;
  const goalWidth = shape.effectiveGoalWidth;
  const goalHeight = Math.min(shape.goalHeight, fieldHeight - MIN_SIZE);
  const goalDepth = Math.max(shape.goalDepth, MIN_SIZE);

  // The floor and roof reach out under and over the goals too.
  const outerLength = length + 2 * (hasGoals ? goalDepth + thickness : thickness);
  const outerWidth = width + 2 * thickness;

  const boxes: ArenaBox[] = [
    new ArenaBox(
      'Floor',
      ArenaSurfaceKind.Floor,
      vec3(0, -thickness * 0.5, 0),
      vec3(outerLength, thickness, outerWidth),
    ),
    new ArenaBox(
      'EnergyField Roof',
      ArenaSurfaceKind.EnergyField,
      vec3(0, fieldHeight + thickness * 0.5, 0),
      vec3(outerLength, thickness, outerWidth),
    ),
  ];

  // The box behind the goal line that catches the ball: back, two sides and a top.
  const addGoal = (prefix: string, side: number): void => {
    const lineX = length * 0.5;
    const goalOuterWidth = goalWidth + 2 * thickness;
    boxes.push(
      new ArenaBox(
        `${prefix} Back`,
        ArenaSurfaceKind.Goal,
        vec3(side * (lineX + goalDepth + thickness * 0.5), goalHeight * 0.5, 0),
        vec3(thickness, goalHeight, goalOuterWidth),
      ),
      new ArenaBox(
        `${prefix} Side North`,
        ArenaSurfaceKind.Goal,
        vec3(side * (lineX + goalDepth * 0.5), goalHeight * 0.5, (goalWidth + thickness) * 0.5),
        vec3(goalDepth, goalHeight, thickness),
      ),
      new ArenaBox(
        `${prefix} Side South`,
        ArenaSurfaceKind.Goal,
        vec3(side * (lineX + goalDepth * 0.5), goalHeight * 0.5, -(goalWidth + thickness) * 0.5),
        vec3(goalDepth, goalHeight, thickness),
      ),
    );

    // Starts a little behind the line, so the wall above the goal is what the ball hits from the pitch.
    const inset = 0.1;
    const topLength = goalDepth + thickness - inset;
    boxes.push(
      new ArenaBox(
        `${prefix} Top`,
        ArenaSurfaceKind.Goal,
        vec3(side * (lineX + inset + topLength * 0.5), goalHeight + thickness * 0.5, 0),
        vec3(topLength, thickness, goalOuterWidth),
      ),
    );
  };

  // An end wall, with a hole for the goal where the wall is lower than the crossbar.
  const addEndWall = (
    name: string,
    kind: ArenaSurfaceKind,
    x: number,
    bottom: number,
    top: number,
    endLength: number,
  ): void => {
    const y = (top + bottom) * 0.5;
    if (!hasGoals || bottom >= goalHeight) {
      boxes.push(new ArenaBox(name, kind, vec3(x, y, 0), vec3(thickness, top - bottom, endLength)));
      return;
    }

    const pieceLength = (endLength - goalWidth) * 0.5;
    if (pieceLength > 0.001) {
      const z = (goalWidth + pieceLength) * 0.5;
      const size = vec3(thickness, top - bottom, pieceLength);
      boxes.push(
        new ArenaBox(`${name} North`, kind, vec3(x, y, z), size),
        new ArenaBox(`${name} South`, kind, vec3(x, y, -z), size),
      );
    }

    if (top > goalHeight) {
      boxes.push(
        new ArenaBox(
          `${name} Above Goal`,
          kind,
          vec3(x, (top + goalHeight) * 0.5, 0),
          vec3(thickness, top - goalHeight, goalWidth),
        ),
      );
    }
  };

  const addWalls = (prefix: string, kind: ArenaSurfaceKind, bottom: number, top: number): void => {
    const height = top - bottom;
    const y = (top + bottom) * 0.5;
    const endX = (length + thickness) * 0.5;
    const sideZ = (width + thickness) * 0.5;

    // Half the angle of one corner piece, and how far a straight wall must reach past
    // the start of the curve so that no gap opens between the two.
    const halfStep = (Math.PI * 0.25) / segments;
    const overlap = rounded ? radius * Math.tan(halfStep) : 0;

    const endLength = rounded ? width - 2 * radius + 2 * overlap : outerWidth;
    const sideLength = rounded ? length - 2 * radius + 2 * overlap : outerLength;
    const sideSize = vec3(sideLength, height, thickness);

    addEndWall(`${prefix} East`, kind, endX, bottom, top, endLength);
    addEndWall(`${prefix} West`, kind, -endX, bottom, top, endLength);
    boxes.push(
      new ArenaBox(`${prefix} North`, kind, vec3(0, y, sideZ), sideSize),
      new ArenaBox(`${prefix} South`, kind, vec3(0, y, -sideZ), sideSize),
    );

    if (!rounded) {
      return;
    }

    // Each piece touches the corner's circle in the middle and is wide enough to meet its neighbors.
    const pieceWidth = 2 * (radius + thickness) * Math.tan(halfStep);
    const reach = radius + thickness * 0.5;
    for (let corner = 0; corner < 4; corner++) {
      const signX = corner === 0 || corner === 3 ? 1 : -1;
      const signZ = corner < 2 ? 1 : -1;
      const centerX = signX * (length * 0.5 - radius);
      const centerZ = signZ * (width * 0.5 - radius);

      for (let i = 0; i < segments; i++) {
        const angle = corner * Math.PI * 0.5 + (2 * i + 1) * halfStep;
        const position = vec3(centerX + Math.cos(angle) * reach, y, centerZ + Math.sin(angle) * reach);
        const yaw = 90 - (angle * 180) / Math.PI;
        boxes.push(
          new ArenaBox(
            `${prefix} Corner ${CORNER_NAMES[corner]} ${i + 1}`,
            kind,
            position,
            vec3(pieceWidth, height, thickness),
            yaw,
          ),
        );
      }
    }
  };

  addWalls('Board', ArenaSurfaceKind.Board, 0, boardHeight);
  addWalls('EnergyField', ArenaSurfaceKind.EnergyField, boardHeight, fieldHeight);
  if (hasGoals) {
    addGoal('Goal East', 1);
    addGoal('Goal West', -1);
  }

  return boxes;
}

/**
 * Tells if a ball is in one of the goals: all of it over the goal line, between the posts and under the bar.
 */
export function goalAt(
  dimensions: ArenaDimensions,
  x: number,
  y: number,
  z: number,
  ballRadius: number,
): GoalSide {
  if (
    !dimensions.hasGoals ||
    Math.abs(z) > dimensions.effectiveGoalWidth * 0.5 ||
    y > dimensions.goalHeight
  ) {
    return GoalSide.None;
  }

  const line = dimensions.length * 0.5 + ballRadius;
  if (x > line) {
    return GoalSide.East;
  }

  return x < -line ? GoalSide.West : GoalSide.None;
}

/**
 * How far a point on the ground is from the edge of the play area. Negative inside, positive outside.
 * The edge is a rectangle with rounded corners.
 */
export function distanceToEdge(dimensions: ArenaDimensions, x: number, z: number): number {
  const radius = dimensions.effectiveCornerRadius;
  const qx = Math.abs(x) - (dimensions.length * 0.5 - radius);
  const qz = Math.abs(z) - (dimensions.width * 0.5 - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qz), 0) - radius;
}
