import { Group } from 'three/webgpu';
import { arenaSettings } from '../../content/settings/arena';
import { ballSettings } from '../../content/settings/ball';
import { matchSettings } from '../../content/settings/match';
import { replaySettings } from '../../content/settings/replay';
import { aiSeed, fixture, type TeamDef } from '../../content/teams';
import type { ArenaDimensions } from '../../core/arena/ArenaDimensions';
import { goalAt } from '../../core/arena/ArenaLayout';
import { PlayerRole } from '../../core/ai/AiTypes';
import { celebrationFacingYaw } from '../../core/camera/CelebrationCamera';
import { formationPosition } from '../../core/match/Formation';
import { attackDirectionOf, MatchFlow, opponentOf, type MatchTimings } from '../../core/match/MatchFlow';
import { MatchStats } from '../../core/match/MatchStats';
import { yawOf } from '../../core/players/PlayerMotion';
import { PlayerState } from '../../core/players/PlayerState';
import type { SettingsStore } from '../../core/settings/Settings';
import { Signal } from '../../core/Signal';
import { Team } from '../../core/Team';
import { readArenaDimensions } from '../arena/arenaDimensions';
import type { Ball } from '../ball/Ball';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { AiController, type AiMatchView } from '../players/AiController';
import type { CharacterAssets } from '../players/CharacterAssets';
import { Player } from '../players/Player';
import { PlayerCharacter, type CelebrateDance } from '../players/PlayerCharacter';

/**
 * Puts both teams on the pitch from their formations. Every player gets a computer brain,
 * and a person can take over one of them. The home team defends the goal at negative X
 * and attacks towards positive X. It also feeds the match flow, which notices goals,
 * keeps the score and calls for kickoffs.
 */
export class Match implements AiMatchView {
  /** Goals, score and kickoffs. Subscribe to its events for sound and effects. */
  readonly flow: MatchFlow;

  /** Match statistics per team and player (shots, saves, tackles, wall bounces, MVP). */
  readonly stats = new MatchStats();

  /** Raised when a goalkeeper stops a shot. The value is the goalkeeper. */
  readonly saved = new Signal<Player>();

  /** Add this to the scene. It holds all the players. */
  readonly group = new Group();

  readonly ball: Ball;

  /** Every player in the match, both teams. */
  readonly players: readonly Player[];

  private readonly rules;
  private readonly replay;
  private readonly ballFeel;
  private readonly home: Player[] = [];
  private readonly away: Player[] = [];
  /** The figures that show the players, in the same order as `players`. */
  readonly figures: PlayerCharacter[] = [];
  private readonly computers = new Map<Player, AiController>();
  private readonly steered = new Set<Player>();
  private readonly playerIds = new Map<Player, string>();
  private readonly playersById = new Map<string, Player>();
  private lastScorer: string | undefined;
  private lastScorerPlayerRef: Player | undefined;
  private lastCelebrationYaw = 0;
  private lastCelebrationDuration = 3.2;
  private pendingDance: CelebrateDance | undefined;
  private dimensions: ArenaDimensions;

  constructor(
    settings: SettingsStore,
    physics: PhysicsWorld,
    ball: Ball,
    characters: CharacterAssets,
  ) {
    this.ball = ball;
    this.rules = settings.values(matchSettings);
    this.replay = settings.values(replaySettings);
    this.ballFeel = settings.values(ballSettings);
    this.dimensions = readArenaDimensions(settings);
    this.flow = new MatchFlow(this.timings());
    this.group.name = 'Match';

    const everyone: Player[] = [];
    this.players = everyone;
    const spawn = (team: Team, def: TeamDef, into: Player[]): void => {
      def.formation.forEach((slot, index) => {
        const player = new Player(settings, physics, ball, team, slot.role, everyone);
        const id = `${team}:${index}`;
        const displayName = slot.character.charAt(0).toUpperCase() + slot.character.slice(1);
        this.playerIds.set(player, id);
        this.playersById.set(id, player);
        this.stats.registerPlayer(id, displayName, team);

        player.root.name = `${def.name} ${index + 1} ${slot.role}`;
        player.logic.ballTaken.subscribe(() => this.stats.recordTouch(id));
        player.shotFired.subscribe(() => this.stats.recordShot(id));
        player.logic.bicycleKicked.subscribe(() => this.stats.recordShot(id));
        player.logic.passed.subscribe(() => this.stats.recordPass(id));
        player.logic.headed.subscribe(() => this.stats.recordTouch(id));
        player.logic.saved.subscribe(() => {
          this.stats.recordSave(id);
          this.saved.emit(player);
        });
        player.logic.tackled.subscribe(() => {
          const tacklerTeam = opponentOf(team);
          const tackler = this.playersOf(tacklerTeam).find(
            (candidate) => candidate.logic.state === PlayerState.Tackling,
          );
          this.stats.recordTackle(tacklerTeam, tackler ? this.playerIds.get(tackler) : undefined);
        });
        into.push(player);
        everyone.push(player);
        this.group.add(player.root);
        this.figures.push(new PlayerCharacter(characters, slot.character, player, settings, def.color));
        const seed = aiSeed + index + (team === Team.Home ? 0 : 1000);
        this.computers.set(player, new AiController(settings, physics, this, player, seed));
      });
    };
    spawn(Team.Home, fixture.home, this.home);
    spawn(Team.Away, fixture.away, this.away);
    this.placeFormations();

    ball.energyFieldHit.subscribe(() => {
      if (this.inPlay) {
        this.stats.recordWallBounce();
      }
    });

    this.flow.goalScored.subscribe((scorer) => {
      this.lastScorer = this.stats.recordGoal(scorer);
      const credited = this.stats.lastGoalScorerId
        ? this.playersById.get(this.stats.lastGoalScorerId)
        : undefined;
      const scorerPlayer = credited ?? this.closestFieldPlayer(scorer);
      this.lastScorerPlayerRef = scorerPlayer;

      // The net swallows most of the ball's speed, so a goal stays in the goal.
      this.ball.slowDown(this.ballFeel.netSpeedKept);

      const heroYaw = scorerPlayer
        ? celebrationFacingYaw(scorerPlayer.position, {
            pitchLength: this.pitchLength,
            pitchWidth: this.pitchWidth,
          })
        : 0;
      this.lastCelebrationYaw = heroYaw;
      scorerPlayer?.setCelebrationFacing(heroYaw);

      const forcedDance = this.pendingDance;
      this.pendingDance = undefined;
      let danceDuration = 0;
      for (const figure of this.figures) {
        if (figure.player.team !== scorer) {
          figure.showGoalConceded();
        } else if (figure.player === scorerPlayer) {
          danceDuration = figure.showGoalScored(forcedDance);
        } else {
          figure.showTeamGoal();
          if (scorerPlayer) {
            const dx = scorerPlayer.position.x - figure.player.position.x;
            const dz = scorerPlayer.position.z - figure.player.position.z;
            if (dx * dx + dz * dz > 0.04) {
              figure.player.setCelebrationFacing(yawOf({ x: dx, y: 0, z: dz }));
            }
          }
        }
      }
      const needed = danceDuration > 0 ? danceDuration + 0.15 : 0;
      const baseDelay = this.replay.enabled >= 1 ? this.replay.delay : this.rules.kickoffDelay;
      this.lastCelebrationDuration = Math.max(baseDelay, needed);
      if (needed > 0) {
        this.flow.extendCelebration(needed);
      }
    });
    this.flow.lineupRequested.subscribe(() => this.lineUp());
    this.flow.kickoff.subscribe(() => this.lineUp());

    settings.changed.subscribe((change) => {
      if (change.groupId === arenaSettings.id) {
        this.dimensions = readArenaDimensions(settings);
        this.placeFormations();
      }
    });
    physics.beforeStep.subscribe((deltaTime) => this.step(deltaTime));
  }

  /** False before the match, at half time and after the final whistle. Everyone then stands still. */
  get inPlay(): boolean {
    return this.flow.isRunning;
  }

  /** True right after a goal while the scorer dances and teammates celebrate. */
  get isCelebrating(): boolean {
    return this.flow.isCelebrating;
  }

  /** The player credited with the latest goal (or closest teammate on own goals). */
  get lastScorerPlayer(): Player | undefined {
    return this.lastScorerPlayerRef;
  }

  /** Facing yaw (in degrees) chosen for the goal scorer's celebration dance. */
  get celebrationYaw(): number {
    return this.lastCelebrationYaw;
  }

  /** Total game-time duration (in seconds) of the active goal celebration animation. */
  get celebrationDuration(): number {
    return this.lastCelebrationDuration;
  }

  get pitchLength(): number {
    return this.dimensions.length;
  }

  get pitchWidth(): number {
    return this.dimensions.width;
  }

  get goalWidth(): number {
    return this.dimensions.goalWidth;
  }

  teamOf(team: Team): TeamDef {
    return team === Team.Home ? fixture.home : fixture.away;
  }

  playersOf(team: Team): readonly Player[] {
    return team === Team.Home ? this.home : this.away;
  }

  opponentsOf(team: Team): readonly Player[] {
    return team === Team.Home ? this.away : this.home;
  }

  /** Lets a person take over a player, or gives the player back to the computer. */
  setComputerPaused(player: Player, paused: boolean): void {
    const computer = this.computers.get(player);
    if (computer) {
      computer.paused = paused;
    }
    if (paused) {
      this.steered.add(player);
    } else {
      this.steered.delete(player);
    }
  }

  /** True while a person steers the player. */
  isSteered(player: Player): boolean {
    return this.steered.has(player);
  }

  /** Name of the player credited with the latest goal, if known. */
  get lastScorerName(): string | undefined {
    return this.lastScorer;
  }

  /**
   * Debug scenario: launches the ball straight into the goal defended by the opponent of `team`,
   * triggering every live goal effect (explosion, slow-mo, optional specific dance, close-up & replay).
   */
  triggerDebugGoal(team: Team, dance?: CelebrateDance): void {
    if (this.flow.phase !== 'playing') {
      this.flow.startKickoff();
    }
    const candidates = this.playersOf(team);
    const striker =
      candidates.find((p) => p.role === PlayerRole.Forward) ??
      candidates.find((p) => p.role !== PlayerRole.Goalkeeper) ??
      candidates[0];
    if (striker) {
      const id = this.playerIds.get(striker);
      if (id) {
        this.stats.recordShot(id);
      }
      const dir = attackDirectionOf(team);
      striker.teleport({ x: dir * (this.pitchLength * 0.28), y: 0, z: -1.5 }, dir * 90);
    }
    this.pendingDance = dance;
    const dir = attackDirectionOf(team);
    this.ball.place({ x: dir * (this.pitchLength * 0.5 - 1.4), y: 1.15, z: 0 });
    this.ball.kick({ x: dir * 24, y: 1.5, z: 0 });
  }

  /** Debug scenario: lobs a high ball in front of the home striker to test headers and bicycle kicks. */
  triggerDebugHighBall(): void {
    if (this.flow.phase !== 'playing') {
      this.flow.startKickoff();
    }
    const striker =
      this.playersOf(Team.Home).find((p) => p.role === PlayerRole.Forward) ?? this.home[0];
    const origin = striker ? striker.position : { x: 4, y: 0, z: 0 };
    this.ball.place({ x: origin.x + 1.8, y: 2.2, z: origin.z });
    this.ball.kick({ x: -0.6, y: 6.5, z: 0 });
  }

  /** Debug scenario: blasts the ball into the north energy field wall to test ripples, sparks and trail. */
  triggerDebugWallBlast(): void {
    if (this.flow.phase !== 'playing') {
      this.flow.startKickoff();
    }
    this.ball.place({ x: 0, y: 1.5, z: 0 });
    this.ball.kick({ x: 5, y: 5, z: -28 });
  }

  /** Debug scenario: puts a home attacker on a clean 1v1 breakaway facing the away goalkeeper. */
  triggerDebugBreakaway(): void {
    if (this.flow.phase !== 'playing') {
      this.flow.startKickoff();
    }
    const striker =
      this.playersOf(Team.Home).find((p) => p.role === PlayerRole.Forward) ?? this.home[0];
    if (!striker) {
      return;
    }
    const spot = { x: this.pitchLength * 0.16, y: 0, z: 0 };
    striker.teleport(spot, 90);
    this.ball.place({ x: spot.x + 1.2, y: this.ball.radius, z: 0 });
    this.ball.kick({ x: 3, y: 0, z: 0 });
  }

  /** Starts a fresh match from 0–0 and clears all match statistics. */
  restart(): void {
    this.stats.reset();
    this.lastScorer = undefined;
    this.lastScorerPlayerRef = undefined;
    this.flow.restart();
  }

  /** Ends the match and puts everyone in the formation, waiting for a new match to start. */
  backToStart(): void {
    this.stats.reset();
    this.lastScorer = undefined;
    this.lastScorerPlayerRef = undefined;
    this.flow.stop();
    this.lineUp();
  }

  /** Call once per drawn frame, after the physics. */
  updateVisuals(blend: number, frameTime: number): void {
    for (const player of this.players) {
      player.updateVisual(blend);
    }
    for (const figure of this.figures) {
      figure.update(frameTime);
    }
  }

  private closestFieldPlayer(team: Team): Player | undefined {
    const candidates = this.playersOf(team);
    const outfield = candidates.filter((p) => p.role !== PlayerRole.Goalkeeper);
    const pool = outfield.length > 0 ? outfield : candidates;
    let best: Player | undefined;
    let bestDistance = Infinity;
    for (const player of pool) {
      const dist = player.distanceToBall;
      if (dist < bestDistance) {
        bestDistance = dist;
        best = player;
      }
    }
    return best;
  }

  private step(deltaTime: number): void {
    this.flow.timings = this.timings();
    const ball = this.ball.position;
    this.flow.step(deltaTime, goalAt(this.dimensions, ball.x, ball.y, ball.z, this.ball.radius));
  }

  private timings(): MatchTimings {
    return {
      kickoffDelay: this.rules.kickoffDelay,
      replayDelay: this.replay.enabled >= 1 ? this.replay.delay : undefined,
      halfLength: (this.rules.matchLength * 60) / 2,
      halfTimePause: this.rules.halfTimePause,
      goldenGoal: this.rules.goldenGoal >= 0.5,
      countdownStep: this.rules.countdownStep,
    };
  }

  /** Works out where everyone stands in the formation for the arena's current size. */
  private placeFormations(): void {
    const place = (team: Team, def: TeamDef, players: readonly Player[]): void => {
      players.forEach((player, index) => {
        const slot = def.formation[index];
        if (slot) {
          player.homePosition = formationPosition(
            slot,
            attackDirectionOf(team),
            this.dimensions.length,
            this.dimensions.width,
          );
        }
      });
    };
    place(Team.Home, fixture.home, this.home);
    place(Team.Away, fixture.away, this.away);
  }

  /** Puts everyone back in the formation and the ball on the center spot. */
  private lineUp(): void {
    for (const player of this.players) {
      player.teleport(player.homePosition, attackDirectionOf(player.team) * 90);
    }
    for (const figure of this.figures) {
      figure.stand();
    }
    this.ball.place({ x: 0, y: this.ball.radius, z: 0 });
  }
}
