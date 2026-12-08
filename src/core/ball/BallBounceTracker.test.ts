import { describe, expect, it } from 'vitest';
import { ArenaSurfaceKind } from '../arena/ArenaSurfaceKind';
import { BallBounceTracker } from './BallBounceTracker';
import type { BounceInfo } from './BounceInfo';

describe('BallBounceTracker', () => {
  it('ignores impacts below the minimum speed', () => {
    const tracker = new BallBounceTracker();
    tracker.minImpactSpeed = 2;
    let bounces = 0;
    tracker.bounced.subscribe(() => bounces++);

    const counted = tracker.report(ArenaSurfaceKind.Floor, 1.9);

    expect(counted).toBe(false);
    expect(bounces).toBe(0);
  });

  it('raises bounced for every surface', () => {
    const tracker = new BallBounceTracker();
    const surfaces: ArenaSurfaceKind[] = [];
    tracker.bounced.subscribe((info) => surfaces.push(info.surface));

    tracker.report(ArenaSurfaceKind.Floor, 10);
    tracker.report(ArenaSurfaceKind.Board, 10);
    tracker.report(ArenaSurfaceKind.EnergyField, 10);

    expect(surfaces).toEqual([
      ArenaSurfaceKind.Floor,
      ArenaSurfaceKind.Board,
      ArenaSurfaceKind.EnergyField,
    ]);
  });

  it('raises energyFieldHit only for the energy field', () => {
    const tracker = new BallBounceTracker();
    let fieldHits = 0;
    tracker.energyFieldHit.subscribe(() => fieldHits++);

    tracker.report(ArenaSurfaceKind.Floor, 10);
    tracker.report(ArenaSurfaceKind.Board, 10);
    tracker.report(ArenaSurfaceKind.EnergyField, 10);

    expect(fieldHits).toBe(1);
  });

  it('gives a strength from zero to one, capped at one', () => {
    const tracker = new BallBounceTracker();
    tracker.minImpactSpeed = 0;
    tracker.fullStrengthSpeed = 30;
    const strengths: number[] = [];
    tracker.bounced.subscribe((info) => strengths.push(info.strength));

    tracker.report(ArenaSurfaceKind.Floor, 15);
    tracker.report(ArenaSurfaceKind.Floor, 30);
    tracker.report(ArenaSurfaceKind.Floor, 90);

    expect(strengths[0]).toBeCloseTo(0.5, 4);
    expect(strengths[1]).toBeCloseTo(1, 4);
    expect(strengths[2]).toBeCloseTo(1, 4);
  });

  it('treats a negative speed as its size', () => {
    const tracker = new BallBounceTracker();
    tracker.minImpactSpeed = 2;
    const seen: BounceInfo[] = [];
    tracker.bounced.subscribe((info) => seen.push(info));

    tracker.report(ArenaSurfaceKind.Board, -12);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.impactSpeed).toBeCloseTo(12, 4);
  });
});
