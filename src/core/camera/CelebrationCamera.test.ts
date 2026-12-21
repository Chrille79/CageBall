import { describe, expect, it } from 'vitest';
import {
  celebrationCameraFrame,
  celebrationFacingYaw,
  DEFAULT_CELEBRATION_CAMERA,
} from './CelebrationCamera';
import { forwardOf } from '../players/PlayerMotion';

const ARENA = { pitchLength: 40, pitchWidth: 24 };

describe('celebrationFacingYaw', () => {
  it('faces into open pitch when the scorer is near the east goal', () => {
    const yaw = celebrationFacingYaw({ x: 18, y: 0, z: 0 }, ARENA);
    const forward = forwardOf(yaw);
    expect(forward.x).toBeLessThan(-0.5);
    expect(forward.z).toBeGreaterThan(0.2);
  });

  it('faces away from the south boards when the scorer is near the south sideline', () => {
    const yaw = celebrationFacingYaw({ x: 2, y: 0, z: 10.5 }, ARENA);
    const forward = forwardOf(yaw);
    expect(forward.z).toBeLessThan(-0.5);
  });

  it('faces toward the broadcast camera from the center spot', () => {
    const yaw = celebrationFacingYaw({ x: 0, y: 0, z: 0 }, ARENA);
    const forward = forwardOf(yaw);
    expect(forward.z).toBeGreaterThan(0.95);
  });
});

describe('celebrationCameraFrame', () => {
  it('waits during introDelay, eases in during swoopTime, and sweeps across the front of the scorer', () => {
    const scorer = { x: 0, y: 0, z: 0 };
    const facing = 0; // looking along +Z

    const duringIntro = celebrationCameraFrame(scorer, facing, 0.2, 1, ARENA);
    expect(duringIntro.blend).toBe(0);

    const midSwoop = celebrationCameraFrame(
      scorer,
      facing,
      DEFAULT_CELEBRATION_CAMERA.introDelay + DEFAULT_CELEBRATION_CAMERA.swoopTime * 0.5,
      1,
      ARENA,
    );
    expect(midSwoop.blend).toBeGreaterThan(0.3);
    expect(midSwoop.blend).toBeLessThan(0.7);

    const start = celebrationCameraFrame(
      scorer,
      facing,
      DEFAULT_CELEBRATION_CAMERA.introDelay + 0.01,
      1,
      ARENA,
      DEFAULT_CELEBRATION_CAMERA,
      1,
    );
    const end = celebrationCameraFrame(
      scorer,
      facing,
      DEFAULT_CELEBRATION_CAMERA.introDelay + DEFAULT_CELEBRATION_CAMERA.sweepDuration,
      1,
      ARENA,
      DEFAULT_CELEBRATION_CAMERA,
      1,
    );

    expect(end.blend).toBe(1);
    // Sweeps from negative X side to positive X side while staying in front (+Z) of the scorer.
    expect(start.position.x).toBeLessThan(-1);
    expect(end.position.x).toBeGreaterThan(1);
    expect(start.position.z).toBeGreaterThan(2);
    expect(end.position.z).toBeGreaterThan(2);
    // Moves closer and slightly lower over the sweep for dramatic hero framing.
    const startDist = Math.hypot(start.position.x - scorer.x, start.position.z - scorer.z);
    const endDist = Math.hypot(end.position.x - scorer.x, end.position.z - scorer.z);
    expect(endDist).toBeLessThan(startDist);
    expect(end.position.y).toBeLessThan(start.position.y);
  });

  it('clamps camera position safely inside the cage walls even in a deep corner', () => {
    const cornerScorer = { x: 19.5, y: 0, z: 11.5 };
    const frame = celebrationCameraFrame(cornerScorer, 45, 2.0, 1, ARENA);
    expect(Math.abs(frame.position.x)).toBeLessThanOrEqual(ARENA.pitchLength * 0.5 - 1.25);
    expect(Math.abs(frame.position.z)).toBeLessThanOrEqual(ARENA.pitchWidth * 0.5 - 1.25);
    expect(frame.position.y).toBeGreaterThanOrEqual(0.7);
  });
});
