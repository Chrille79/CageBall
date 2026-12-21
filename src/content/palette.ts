/**
 * The colors of the arena. Plain numbers so that Core-free content stays data:
 * `[red, green, blue]`. Surface colors are written the way a color picker shows them (sRGB).
 * Glow colors may go above 1, which makes them shine and pick up bloom.
 */
export type Rgb = readonly [number, number, number];

export const palette = {
  grassA: [0.09, 0.36, 0.12],
  grassB: [0.13, 0.45, 0.15],
  pitchLine: [1, 1, 1],

  board: [0.2, 0.22, 0.3],
  platform: [0.19, 0.21, 0.29],

  panelOrange: [0.55, 0.16, 0.02],
  panelOrangeGlow: [1.7, 0.442, 0.034],
  panelTeal: [0.02, 0.5, 0.45],
  panelTealGlow: [0.076, 1.71, 1.52],

  fieldEdge: [0.2, 1.6, 1.4],
  fieldFill: [0.1, 0.8, 0.75],
  fieldRipple: [0.6, 2.5, 2.2],

  goalFrame: [0.92, 0.94, 0.96],
  goalFrameGlow: [0.35, 0.38, 0.4],
  netEdge: [1.2, 1.25, 1.3],
  netFill: [0.6, 0.7, 0.8],

  ball: [0.95, 0.95, 0.95],
  ballPatch: [0.08, 0.09, 0.12],
  ballSeam: [0.05, 0.06, 0.09],
  ballSeamGlow: [0.2, 1.6, 1.4],
  ballTrail: [0.25, 1.4, 1.35],
  ballTrailHot: [2.2, 0.65, 0.08],
  ballTrailCore: [2.4, 2.25, 1.9],

  floodlight: [1, 0.87, 0.7],
  floodlightLamp: [2.2, 1.9, 1.35],
  floodlightCone: [1.0, 0.86, 0.6],
  turfDust: [0.32, 0.52, 0.28],
  sparkCore: [2.4, 2.25, 1.85],
  nightSkyLight: [0.42, 0.55, 1],
  nightGroundLight: [0.04, 0.06, 0.12],

  skyZenith: [0.01, 0.02, 0.08],
  skyHorizon: [0.05, 0.12, 0.32],
  skyGround: [0.02, 0.04, 0.1],
  cityGlowA: [0.05, 0.55, 0.6],
  cityGlowB: [0.6, 0.1, 0.5],
  cityBuilding: [0.04, 0.07, 0.14],
  cityWindowWarm: [1.5, 1.15, 0.55],
  cityWindowCool: [0.35, 1.35, 1.4],
  cityAccentTeal: [0.15, 1.7, 1.6],
  cityAccentOrange: [1.85, 0.65, 0.12],
  cityAccentMagenta: [1.65, 0.25, 1.25],

  sprintBar: [1.2, 1.1, 0.6],
  sprintBarEmpty: [1.6, 0.15, 0.1],
  shotCharge: [1.8, 0.55, 0.05],
  shotChargeFull: [2.2, 1.8, 1.2],
  passAimLofted: [2.1, 1.75, 0.4],
} as const satisfies Record<string, Rgb>;

/** The net of the goals: a fine hexagon mesh drawn with the same technique as the energy field. */
export const goalNet = {
  hexSize: 0.28,
  edgeWidth: 0.07,
  edgeStrength: 0.5,
  fillStrength: 0.02,
} as const;
