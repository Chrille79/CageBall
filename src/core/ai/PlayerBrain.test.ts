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
  shotChargeChance: 0,
  bicycleKickChance: 0,
  crossChance: 0,
  shotSpread: 0.7,
  pressureDistance: 4,
  passMinDistance: 3,
  tackleRange: 2,
  ballLeadTime: 0.3,
  formationBallPull: 0.55,
  roleDiscipline: 0.55,
  teammateSpacing: 8,
  attackPush: 8,
  attackWidth: 8.5,
  keeperDistance: 2,
  keeperRushDistance: 6,
  keeperShotSpeed: 8,
  keeperDiveTime: 0.5,
  keeperDiveReach: 3,
  keeperStandReach: 1,
  keeperMissChance: 0,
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

  it('shoots with a quick tap when it never charges', () => {
    const decision = decide(0, [at(14, 0, withBall)], [at(-10, 0)]);

    expect(decision.power ?? 0).toBe(0);
  });

  it('charges harder the farther from the goal it shoots', () => {
    const charging = { ...tuning, shotChargeChance: 1 };
    const shootFrom = (x: number) =>
      new PlayerBrain(1).decide(snapshot(0, [at(x, 0, withBall)], [at(-10, 0)], vec3(x, 0, 0)), charging);

    // The goal is at x = 20 and shots are taken from 10 meters out.
    const near = shootFrom(17);
    const far = shootFrom(11);
    const edge = shootFrom(10);

    expect(near.action).toBe(AiAction.Shoot);
    expect(near.power).toBeCloseTo(0.3, 5);
    expect(far.power).toBeCloseTo(0.9, 5);
    expect(edge.power).toBeCloseTo(1, 5);
  });

  it('charges about as often as the setting says', () => {
    const brain = new PlayerBrain(7);
    const custom = { ...tuning, shotChargeChance: 0.6 };
    const view = snapshot(0, [at(14, 0, withBall)], [at(-10, 0)], vec3(14, 0, 0));
    let charged = 0;
    for (let i = 0; i < 1000; i++) {
      if ((brain.decide(view, custom).power ?? 0) > 0) {
        charged++;
      }
    }

    expect(charged).toBeGreaterThan(540);
    expect(charged).toBeLessThan(660);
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
    expect(decision.move.x).toBeGreaterThan(0);
  });

  describe('dynamic total-football positioning', () => {
    it('pushes even a Defender forward into attacking support instead of retreating home', () => {
      const defender = at(2, 0, {
        homePosition: vec3(-11, 0, 0),
        role: PlayerRole.Defender,
      });
      const team = [
        at(-18, 0, keeper),
        defender,
        at(12, -4, { ...withBall, role: PlayerRole.Forward }),
        at(10, 4, { role: PlayerRole.Midfielder }),
      ];
      const decision = decide(1, team, [at(15, 0)]);

      // Defender moves forward into attacking support instead of retreating to homePosition (-11).
      expect(decision.move.x).toBeGreaterThan(0.5);
    });

    it('lets whoever is furthest upfield take the far-post striker run regardless of role', () => {
      // Here the Defender is ahead of the Forward while the Midfielder carries on the -Z wing.
      const team = [
        at(-18, 0, keeper),
        at(8, 2, { homePosition: vec3(-11, 0, 0), role: PlayerRole.Defender }),
        at(6, -5, { ...withBall, role: PlayerRole.Midfielder }),
        at(-2, 0, { homePosition: vec3(-3, 0, 5), role: PlayerRole.Forward }),
      ];
      const strikerRun = decide(1, team, [at(16, 0)]);

      // Defender is furthest forward so it pushes towards the far post (+X, +Z).
      expect(strikerRun.move.x).toBeGreaterThan(0.5);
      expect(strikerRun.move.z).toBeGreaterThan(0);
    });

    it('sprints to join a fast attack when far behind the play', () => {
      const team = [
        at(-18, 0, keeper),
        at(-12, 0, { role: PlayerRole.Defender, homePosition: vec3(-11, 0, 0) }),
        at(12, -3, { ...withBall, role: PlayerRole.Forward }),
        at(11, 4, { role: PlayerRole.Midfielder }),
      ];
      const trailer = decide(1, team, [at(16, 0)]);

      expect(trailer.move.x).toBeGreaterThan(0.7);
      expect(trailer.sprint).toBe(true);
    });

    it('keeps the balance player back in attack instead of crowding the ball carrier', () => {
      // Ball carrier is already deep in the opponent's half; Defender stands near the carrier
      // and should drop back into a balanced support spot rather than piling into the box.
      const team = [
        at(-18, 0, keeper),
        at(12, -1, { homePosition: vec3(-11, 0, 0), role: PlayerRole.Defender }),
        at(14, -4, { ...withBall, role: PlayerRole.Forward }),
        at(13, 6, { role: PlayerRole.Midfielder }),
      ];
      const balance = decide(1, team, [at(16, 0)]);

      expect(balance.move.x).toBeLessThan(-0.5);
    });

    it('keeps non-chasing defenders away from a ball scrum instead of swarming the ball', () => {
      // Three teammates are bunched near midfield around the opponent ball carrier.
      // Index 2 is closest and chases; the other two should peel away into sweeper and wide cover.
      const team = [
        at(-18, 0, keeper),
        at(-1, 0, { homePosition: vec3(-11, 0, 0), role: PlayerRole.Defender }),
        at(1, 0.5, { homePosition: vec3(-3, 0, -4), role: PlayerRole.Midfielder }),
        at(0, 1.5, { homePosition: vec3(2, 0, 4), role: PlayerRole.Forward }),
      ];
      const opponents = [at(2, 0, withBall), at(2.5, 1), at(1, -2)];

      const sweeper = decide(1, team, opponents);
      const chaser = decide(2, team, opponents);
      const cover = decide(3, team, opponents);

      // Chaser sprints toward the ball carrier (+X).
      expect(chaser.sprint).toBe(true);
      expect(chaser.move.x).toBeGreaterThan(0.5);
      // Sweeper drops back goal-side (-X) instead of joining the scrum.
      expect(sweeper.move.x).toBeLessThan(-0.5);
      // Third player peels away from the ball instead of crowding it.
      expect(cover.move.x).toBeLessThan(0.2);
      expect(Math.hypot(cover.move.x, cover.move.z)).toBeGreaterThan(0.5);
    });

    it('lets role discipline keep natural roles when teammates are close together', () => {
      // Defender happens to be 1m ahead of Forward near midfield; with roleDiscipline > 0,
      // Forward still takes the striker run and Defender stays as deeper support.
      const team = [
        at(-18, 0, keeper),
        at(1, 0, { homePosition: vec3(-11, 0, 0), role: PlayerRole.Defender }),
        at(-2, -5, { ...withBall, role: PlayerRole.Midfielder }),
        at(0, 2, { homePosition: vec3(4, 0, 4), role: PlayerRole.Forward }),
      ];
      const defenderMove = decide(1, team, [at(16, 0)]);
      const forwardMove = decide(3, team, [at(16, 0)]);

      // Forward pushes strongly ahead (+X), while Defender drops behind the carrier (-X).
      expect(forwardMove.move.x).toBeGreaterThan(0.5);
      expect(defenderMove.move.x).toBeLessThan(0);
    });

    it('prefers not dragging a disciplined defender far upfield to press when a midfielder is nearly as close', () => {
      const team = [
        at(-18, 0, keeper),
        at(4, 0, { homePosition: vec3(-11, 0, 0), role: PlayerRole.Defender }),
        at(3.2, 0, { homePosition: vec3(0, 0, -4), role: PlayerRole.Midfielder }),
        at(-2, 4, { homePosition: vec3(4, 0, 4), role: PlayerRole.Forward }),
      ];
      const opponents = [at(9, 0, withBall)];

      const defender = decide(1, team, opponents);
      const midfielder = decide(2, team, opponents);

      // Midfielder presses (+X), while Defender drops goal-side (-X) instead of chasing high upfield.
      expect(midfielder.sprint).toBe(true);
      expect(midfielder.move.x).toBeGreaterThan(0.8);
      expect(defender.move.x).toBeLessThan(-0.5);
    });

    it('assigns the deepest off-ball outfielder to cover goal-side in defense regardless of role', () => {
      // Forward happens to be deepest while Defender is chasing the ball carrier.
      const team = [
        at(-18, 0, keeper),
        at(0, 0, { role: PlayerRole.Defender }),
        at(2, 4, { role: PlayerRole.Midfielder }),
        at(-4, 6, { role: PlayerRole.Forward }),
      ];
      const opponents = [at(-2, 1, withBall), at(-6, -5)];
      const sweeper = decide(3, team, opponents);

      // Deepest player drops goal-side (-X) and tucks in towards the ball's Z lane.
      expect(sweeper.move.x).toBeLessThan(-0.3);
      expect(sweeper.move.z).toBeLessThan(0);
    });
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

  describe('goalkeeper saves', () => {
    const team = [at(-18, 0, keeper), at(5, 0)];
    const shot = (ball: Vec3, velocity: Vec3, custom: Partial<AiTuning> = {}, brain = new PlayerBrain(1)) =>
      brain.decide({ ...snapshot(0, team, [at(-8, 3)], ball), ballVelocity: velocity }, { ...tuning, ...custom });

    it('dives towards a shot that goes for the corner', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, 7.5));

      expect(decision.action).toBe(AiAction.Dive);
      expect(decision.aim).toEqual(vec3(0, 0, 1));
    });

    it('dives the other way for the other corner', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, -7.5));

      expect(decision.action).toBe(AiAction.Dive);
      expect(decision.aim).toEqual(vec3(0, 0, -1));
    });

    it('stays on its feet for a shot straight at it', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, 1));

      expect(decision.action).toBe(AiAction.None);
      expect(decision.move).toEqual(ZERO);
    });

    it('steps sideways and waits while the shot is still far away', () => {
      const decision = shot(vec3(10, 0, 0), vec3(-24, 0, 2));

      expect(decision.action).toBe(AiAction.None);
      expect(decision.move).toEqual(vec3(0, 0, 1));
      expect(decision.sprint).toBe(true);
    });

    it('does not dive for a shot it cannot reach', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, 7.5), { keeperDiveReach: 2 });
      expect(decision.action).toBe(AiAction.None);
    });

    it('leaves a ball that goes wide of the goal', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, 20));
      expect(decision.action).toBe(AiAction.None);
    });

    it('does not treat a slow ball as a shot', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-4, 0, 1.2));
      expect(decision.action).toBe(AiAction.None);
    });

    it('never dives when it always misses', () => {
      const decision = shot(vec3(-10, 0, 0), vec3(-24, 0, 7.5), { keeperMissChance: 1 });
      expect(decision.action).toBe(AiAction.None);
    });

    it('makes up its mind once per shot', () => {
      const custom = { keeperMissChance: 0.5 };
      for (let seed = 1; seed <= 20; seed++) {
        const brain = new PlayerBrain(seed);
        const first = shot(vec3(-10, 0, 0), vec3(-24, 0, 7.5), custom, brain).action;
        for (let i = 0; i < 5; i++) {
          expect(shot(vec3(-11, 0, 0.3), vec3(-24, 0, 7.5), custom, brain).action).toBe(first);
        }
      }
    });
  });

  describe('high balls', () => {
    const highBall = (x: number, team: AiPlayerInfo[], custom: Partial<AiTuning> = {}, kick = true) =>
      new PlayerBrain(1).decideHighBall(
        snapshot(0, team, [at(-10, 0)], vec3(x, 1.8, 0)),
        { ...tuning, ...custom },
        kick,
      );

    it('heads at the goal when close to it', () => {
      const decision = highBall(14, [at(14, 0)]);

      expect(decision.action).toBe(AiAction.HeadShot);
      expect(decision.aim.x).toBeGreaterThan(0.5);
    });

    it('takes a bicycle kick at the goal when it always tries and can', () => {
      const decision = highBall(14, [at(14, 0)], { bicycleKickChance: 1 });

      expect(decision.action).toBe(AiAction.BicycleKick);
      expect(decision.aim.x).toBeGreaterThan(0.5);
    });

    it('heads instead when a bicycle kick cannot be done', () => {
      const decision = highBall(14, [at(14, 0)], { bicycleKickChance: 1 }, false);

      expect(decision.action).toBe(AiAction.HeadShot);
    });

    it('heads to a free teammate far from the goal', () => {
      const decision = highBall(-5, [at(-5, 0), at(3, 6)]);

      expect(decision.action).toBe(AiAction.HeadPass);
      const toMate = normalize(sub(vec3(3, 0, 6), vec3(-5, 0, 0)));
      expect(dot(decision.aim, toMate)).toBeGreaterThan(0.99);
    });

    it('heads the ball up the pitch when nobody is free', () => {
      const decision = highBall(-5, [at(-5, 0)]);

      expect(decision.action).toBe(AiAction.HeadPass);
      expect(decision.aim.x).toBe(1);
    });
  });

  describe('lofted passes', () => {
    const decideWith = (team: AiPlayerInfo[], opponents: AiPlayerInfo[], custom: Partial<AiTuning>) => {
      const holder = team.find((player) => player.hasBall);
      return new PlayerBrain(1).decide(snapshot(0, team, opponents, holder?.position ?? ZERO), {
        ...tuning,
        ...custom,
      });
    };

    it('crosses to a teammate near the goal', () => {
      const decision = decideWith([at(-2, 8, withBall), at(14, 1)], [at(-15, 0)], { crossChance: 1 });

      expect(decision.action).toBe(AiAction.Pass);
      expect(decision.loftTo).toEqual(vec3(14, 0, 1));
    });

    it('never crosses when the chance is 0', () => {
      const decision = decideWith([at(-2, 8, withBall), at(14, 1)], [at(-15, 0)], { crossChance: 0 });

      expect(decision.loftTo).toBeUndefined();
    });

    it('lifts the ball over an opponent who blocks the only pass', () => {
      const team = [at(-5, 0, withBall), at(5, 0)];
      const blocked = [at(-2, 0.2)];

      const along = decideWith(team, blocked, { crossChance: 0 });
      const over = decideWith(team, blocked, { crossChance: 1 });

      expect(along.loftTo).toBeUndefined();
      expect(over.action).toBe(AiAction.Pass);
      expect(over.loftTo).toEqual(vec3(5, 0, 0));
    });

    it('decides once each time it gets the ball', () => {
      const brain = new PlayerBrain(3);
      const custom = { ...tuning, crossChance: 0.5 };
      const withIt = snapshot(0, [at(-2, 8, withBall), at(14, 1)], [at(-15, 0)], vec3(-2, 0, 8));
      const without = snapshot(0, [at(-2, 8), at(14, 1)], [at(-15, 0)], vec3(0, 0, 0));

      let changedWhileHolding = false;
      let crossedSometimes = false;
      let keptSometimes = false;
      for (let possession = 0; possession < 40; possession++) {
        const first = brain.decide(withIt, custom).loftTo !== undefined;
        for (let i = 0; i < 5; i++) {
          changedWhileHolding ||= (brain.decide(withIt, custom).loftTo !== undefined) !== first;
        }
        crossedSometimes ||= first;
        keptSometimes ||= !first;
        brain.decide(without, custom);
      }

      expect(changedWhileHolding).toBe(false);
      expect(crossedSometimes).toBe(true);
      expect(keptSometimes).toBe(true);
    });
  });
});
