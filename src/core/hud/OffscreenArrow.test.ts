import { describe, expect, it } from 'vitest';
import { placeOffscreenArrow } from './OffscreenArrow';

const ASPECT = 16 / 9;

describe('placeOffscreenArrow', () => {
  it('hides the arrow when the player is in the picture', () => {
    const arrow = placeOffscreenArrow({ x: 0.3, y: 0.6, behind: false }, ASPECT, 0.07, 0.02);
    expect(arrow.visible).toBe(false);
  });

  it('shows the arrow a little before the player leaves the picture', () => {
    const arrow = placeOffscreenArrow({ x: 0.99, y: 0.5, behind: false }, ASPECT, 0.07, 0.02);
    expect(arrow.visible).toBe(true);
  });

  it('sits at the right edge and points right for a player out to the right', () => {
    const arrow = placeOffscreenArrow({ x: 1.4, y: 0.5, behind: false }, ASPECT, 0.07, 0.02);
    expect(arrow.x).toBeCloseTo(1 - 0.07 / ASPECT);
    expect(arrow.y).toBeCloseTo(0.5);
    expect(arrow.angle).toBeCloseTo(-90);
  });

  it('sits at the top edge and points up for a player above the picture', () => {
    const arrow = placeOffscreenArrow({ x: 0.5, y: 1.3, behind: false }, ASPECT, 0.07, 0.02);
    expect(arrow.x).toBeCloseTo(0.5);
    expect(arrow.y).toBeCloseTo(0.93);
    expect(arrow.angle).toBeCloseTo(0);
  });

  it('stays inside the picture in a corner', () => {
    const arrow = placeOffscreenArrow({ x: 2, y: 2, behind: false }, ASPECT, 0.07, 0.02);
    expect(arrow.x).toBeLessThanOrEqual(1);
    expect(arrow.y).toBeLessThanOrEqual(1);
    expect(arrow.x).toBeGreaterThan(0.5);
    expect(arrow.y).toBeGreaterThan(0.5);
  });

  it('points the other way for a player behind the camera', () => {
    const arrow = placeOffscreenArrow({ x: 0.9, y: 0.5, behind: true }, ASPECT, 0.07, 0.02);
    expect(arrow.visible).toBe(true);
    expect(arrow.x).toBeLessThan(0.5);
    expect(arrow.angle).toBeCloseTo(90);
  });

  it('points down when the player is straight behind the camera', () => {
    const arrow = placeOffscreenArrow({ x: 0.5, y: 0.5, behind: true }, ASPECT, 0.07, 0.02);
    expect(arrow.visible).toBe(true);
    expect(arrow.y).toBeCloseTo(0.07);
  });
});
