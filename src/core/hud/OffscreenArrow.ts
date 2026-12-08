/** Where something is in the picture. X and Y go from 0 to 1, with (0, 0) in the bottom left corner. */
export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
  /** True when the thing is behind the camera. */
  readonly behind: boolean;
}

export interface ArrowPlacement {
  /** False when the thing is in the picture and no arrow is needed. */
  readonly visible: boolean;
  /** Where the arrow sits, with the same measure as {@link ViewportPoint}. */
  readonly x: number;
  readonly y: number;
  /** Which way the arrow points, in degrees. 0 points up and 90 points to the left. */
  readonly angle: number;
}

const HIDDEN: ArrowPlacement = Object.freeze({ visible: false, x: 0.5, y: 0.5, angle: 0 });

/**
 * Places an arrow at the edge of the screen that points at something outside the picture.
 * `aspect` is the picture's width divided by its height. `edgeMargin` is how far in from the
 * edge the arrow sits and `showMargin` how close to the edge the thing must be before the
 * arrow shows, both as a share of the screen's height.
 */
export function placeOffscreenArrow(
  point: ViewportPoint,
  aspect: number,
  edgeMargin: number,
  showMargin: number,
): ArrowPlacement {
  const inView =
    !point.behind &&
    point.x > showMargin &&
    point.x < 1 - showMargin &&
    point.y > showMargin &&
    point.y < 1 - showMargin;
  if (inView) {
    return HIDDEN;
  }

  // Direction from the middle of the screen towards the thing, measured in screen heights.
  let x = (point.x - 0.5) * aspect;
  let y = point.y - 0.5;
  if (point.behind) {
    x = -x;
    y = -y;
  }

  const size = Math.hypot(x, y);
  if (size < 0.001) {
    x = 0;
    y = -1;
  } else {
    x /= size;
    y /= size;
  }

  // Slide along that direction until the arrow reaches the edge of the screen.
  const halfWidth = Math.max(0.01, aspect * 0.5 - edgeMargin);
  const halfHeight = Math.max(0.01, 0.5 - edgeMargin);
  const reach = Math.min(
    Math.abs(x) > 0.0001 ? halfWidth / Math.abs(x) : Infinity,
    Math.abs(y) > 0.0001 ? halfHeight / Math.abs(y) : Infinity,
  );

  // Kept between -180 and 180, so the same direction always gives the same number.
  let angle = (Math.atan2(y, x) * 180) / Math.PI - 90;
  if (angle <= -180) {
    angle += 360;
  }

  return {
    visible: true,
    x: (x * reach) / aspect + 0.5,
    y: y * reach + 0.5,
    angle,
  };
}
