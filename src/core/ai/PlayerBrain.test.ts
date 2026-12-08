import { describe, expect, it } from 'vitest';
import { ZERO, dot, normalize, sub, vec3, type Vec3 } from '../math/Vec3';
import {
  AiAction,
  PlayerRole,
  type AiPlayerInfo,
  type AiSnapshot,
  type AiTuning,
} from './AiTypes';
import { PlayerBrain } from './PlayerBrain';

const tuning: AiTuning = {
  shootDistance: 10,
  shotSpread: 0.7,
  pressureDistance: 4,
  passMinDistance: 3,
  tackleRange: 2,
  ballLeadTime: 0.3,
  formationBallPull: 0.4,
  attackPush: 3,
  keeperDistance: 2,
  keeperRushDistance: 6,
};

function at(x: number, z: number, options: Partial<AiPlayerInfo> = {}): AiPlayerInfo {
  return {
    position: vec3(x, 0, z),
    homePosition: vec3(x, 0, z),
    role: PlayerRole.Midfielder,
    hasBall: false,
    canAct: true,
    ...options,
  };
}

const keeper = { role: PlayerRole.Goalkeeper };
const withBall = { hasBall: true };

function snapshot(
  selfIndex: number,
  teammates: AiPlayerInfo[],
  opponents: AiPlayerInfo[],
  ballPosition: Vec3,
): AiSnapshot {
  return {
    ballPosition,
    ballVelocity: ZERO,
    pitchLength: 40,
    pitchWidth: 24,
    goalWidth: 6,
    attackDirection: 1,
    teammates,
    selfIndex,
    opponents,
  };
}

/** Decides for one player with a fresh brain. The ball is with whoever has it, else at `ball`. */
function decide(selfIndex: number, team: AiPlayerInfo[], opponents: AiPlayerInfo[], ball?: Vec3) {
  const holder = [...team, ...opponents].find((player) => player.hasBall);
  const ballPosition = ball ?? holder?.position ?? ZERO;
  return new PlayerBrain(1).decide(snapshot(selfIndex, team, opponents, ballPosition), tuning);
}

describe('PlayerBrain', () => {
  it('shoots towards the goal with the ball close to it', () => {
    const decision = decide(0, [at(14, 2, withBall)], [at(-10, 0)]);

    expect(decision.action).toBe(AiAction.Shoot);
    expect(decision.aim.x).toBeGreaterThan(0.5);
  });

  it('runs at the goal with the ball far from it and no pressure', () => {
    const decision = decide(0, [at(-5, 0, withBall), at(0, 8)], [at(15, 0)]);

    expect(decision.action).toBe(AiAction.None);
    expect(decision.move.x).toBeGreaterThan(0.9);
    expect(decision.sprint).toBe(true);
  });

  it('passes to the open teammate under pressure', () => {
    const team = [at(-5, 0, withBall), at(2, 8), at(-18, 0, keeper)];
    const decision = decide(0, team, [at(-3, 0)]);

    expect(decision.action).toBe(AiAction.Pass);
    const toMate = normalize(sub(vec3(2, 0, 8), vec3(-5, 0, 0)));
    expect(dot(decision.aim, toMate)).toBeGreaterThan(0.99);
  });

  it('does not pass through an opponent', () => {
    const decision = decide(0, [at(-5, 0, withBall), at(5, 0)], [at(-2, 0.2)]);

    expect(decision.action).not.toBe(AiAction.Pass);
  });

  it('lets only the closest outfield player chase a loose ball', () => {
    const team = [at(-18, 0, keeper), at(-8, 0), at(3, 2), at(6, -6)];
    const ball = vec3(4, 0.3, 3);
    const opponents = [at(15, 0)];

    const chaser = decide(2, team, opponents, ball);
    const other = decide(3, team, opponents, ball);

    expect(chaser.sprint).toBe(true);
    expect(dot(chaser.move, normalize(vec3(1, 0, 1)))).toBeGreaterThan(0.9);
    expect(other.sprint).toBe(false);
  });

  it('replaces a chaser that is knocked down with the next closest', () => {
    const team = [at(3, 2, { canAct: false }), at(8, 3)];
    const decision = decide(1, team, [at(15, 0)], vec3(4, 0, 3));

    expect(decision.sprint).toBe(true);
    expect(decision.move.x).toBeLessThan(-0.9);
  });

  it('tackles an opponent with the ball in reach', () => {
    const decision = decide(0, [at(0, 0)], [at(1.5, 0, withBall)]);

    expect(decision.action).toBe(AiAction.Tackle);
    expect(decision.aim.x).toBeGreaterThan(0.9);
  });

  it('chases but does not tackle an opponent with the ball far away', () => {
    const decision = decide(0, [at(0, 0)], [at(9, 0, withBall)]);

    expect(decision.action).toBe(AiAction.None);
    expect(decision.move.x).toBeGreaterThan(0.9);
  });

  it('moves up instead of chasing when a teammate has the ball', () => {
    const decision = decide(1, [at(0, 0, withBall), at(-6, 5)], [at(15, 0)]);

    expect(decision.action).toBe(AiAction.None);
    expect(decision.sprint).toBe(false);
    expect(decision.move.x).toBeGreaterThan(0);
  });

  it('keeps the goalkeeper between the ball and the goal', () => {
    const team = [at(-10, 0, keeper), at(0, 0)];
    const decision = decide(0, team, [at(5, 9, withBall)]);

    // Runs back towards the own goal at x = -20, and a little towards the ball's side.
    expect(decision.move.x).toBeLessThan(-0.5);
    expect(decision.move.z).toBeGreaterThan(0);
    expect(decision.action).toBe(AiAction.None);
  });

  it('sends the goalkeeper out for a loose ball near the goal', () => {
    const team = [at(-18, 0, keeper), at(5, 0)];
    const decision = decide(0, team, [at(10, 0)], vec3(-16, 0, 3));

    expect(decision.sprint).toBe(true);
    expect(decision.move.z).toBeGreaterThan(0.5);
  });

  it('lets the goalkeeper pass to a teammate', () => {
    const team = [at(-18, 0, { ...keeper, ...withBall }), at(-8, 6)];
    const decision = decide(0, team, [at(10, 0)]);

    expect(decision.action).toBe(AiAction.Pass);
    expect(decision.aim.x).toBeGreaterThan(0);
  });

  it('does nothing for a player that cannot act', () => {
    const decision = decide(0, [at(0, 0, { canAct: false })], [at(1, 0, withBall)], ZERO);

    expect(decision.action).toBe(AiAction.None);
    expect(decision.move).toEqual(ZERO);
  });

  it('gives the same shots for the same seed', () => {
    const team = [at(14, 2, withBall)];
    const view = snapshot(0, team, [at(-10, 0)], vec3(14, 0, 2));
    const first = new PlayerBrain(42);
    const second = new PlayerBrain(42);
    const aims: Vec3[] = [];

    for (let i = 0; i < 5; i++) {
      const aim = first.decide(view, tuning).aim;
      expect(second.decide(view, tuning).aim).toEqual(aim);
      aims.push(aim);
    }

    expect(aims[0]).not.toEqual(aims[1]);
  });
});
