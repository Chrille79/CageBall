/** The values an arena is described with. All lengths are in meters. */
export interface ArenaDimensionsInit {
  /** Pitch size along X, from goal to goal. */
  readonly length: number;
  /** Pitch size along Z, from sideline to sideline. */
  readonly width: number;
  /** Height of the low boards around the pitch. */
  readonly boardHeight: number;
  /** Height from the grass up to the roof of the energy field. */
  readonly fieldHeight: number;
  /** How thick the collision boxes are. They grow outwards, away from the pitch. */
  readonly wallThickness: number;
  /** How rounded the corners of the pitch are. 0 gives sharp corners. */
  readonly cornerRadius?: number;
  /** How many flat wall pieces each rounded corner is built from. */
  readonly cornerSegments?: number;
  /** How wide the goal opening in each end wall is. 0 means no goals, the walls are closed. */
  readonly goalWidth?: number;
  /** How high the goal opening is, measured from the grass. */
  readonly goalHeight?: number;
  /** How far the goal reaches back behind the goal line. */
  readonly goalDepth?: number;
}

/** The measurements that describe an arena. All lengths are in meters. */
export class ArenaDimensions {
  readonly length: number;
  readonly width: number;
  readonly boardHeight: number;
  readonly fieldHeight: number;
  readonly wallThickness: number;
  readonly cornerRadius: number;
  readonly cornerSegments: number;
  readonly goalWidth: number;
  readonly goalHeight: number;
  readonly goalDepth: number;

  constructor(init: ArenaDimensionsInit) {
    this.length = init.length;
    this.width = init.width;
    this.boardHeight = init.boardHeight;
    this.fieldHeight = init.fieldHeight;
    this.wallThickness = init.wallThickness;
    this.cornerRadius = init.cornerRadius ?? 0;
    this.cornerSegments = init.cornerSegments ?? 1;
    this.goalWidth = init.goalWidth ?? 0;
    this.goalHeight = init.goalHeight ?? 0;
    this.goalDepth = init.goalDepth ?? 0;
  }

  /** True when the end walls have goal openings. */
  get hasGoals(): boolean {
    return this.effectiveGoalWidth > 0.01 && this.goalHeight > 0.01;
  }

  /** The goal width that is actually used: it never reaches into the rounded corners. */
  get effectiveGoalWidth(): number {
    const straight = this.width - 2 * this.effectiveCornerRadius - 0.2;
    return Math.max(0, Math.min(this.goalWidth, straight));
  }

  /** The corner radius that is actually used: never negative and never bigger than the pitch allows. */
  get effectiveCornerRadius(): number {
    const max = Math.max(0, Math.min(this.length, this.width) * 0.5 - 0.5);
    return Math.min(Math.max(this.cornerRadius, 0), max);
  }

  /** Returns the same arena with a goal opening in both end walls. */
  withGoals(goalWidth: number, goalHeight: number, goalDepth: number): ArenaDimensions {
    return new ArenaDimensions({
      length: this.length,
      width: this.width,
      boardHeight: this.boardHeight,
      fieldHeight: this.fieldHeight,
      wallThickness: this.wallThickness,
      cornerRadius: this.cornerRadius,
      cornerSegments: this.cornerSegments,
      goalWidth,
      goalHeight,
      goalDepth,
    });
  }
}
