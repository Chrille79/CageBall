import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { pointerSettings } from '../../content/settings/match';
import { matchTexts } from '../../content/texts';
import { formatClock } from '../../core/hud/Clock';
import { placeOffscreenArrow, type ViewportPoint } from '../../core/hud/OffscreenArrow';
import type { SettingsStore } from '../../core/settings/Settings';
import { MatchPhase } from '../../core/match/MatchFlow';
import type { PlayerStats } from '../../core/match/MatchStats';
import { Team } from '../../core/Team';
import type { Match } from '../match/Match';
import { hasTouchScreen } from '../input/InputDevice';
import { bodySized } from '../players/bodySize';
import type { HumanController } from '../players/HumanController';
import { cssColor } from './cssColor';
import './matchHud.css';

/** How long the text for a save stays on the screen, in seconds. */
const SAVE_TEXT_TIME = 1;

/** How long "KÖR!" stays visible after a 3-2-1 kickoff countdown, in seconds. */
const COUNTDOWN_GO_TIME = 0.6;


/**
 * What is drawn on top of the game: the score, the clock, the big texts for goal, half time
 * and final whistle, and the arrow that points at your player when it is outside the picture. A simple stand-in until there is a real HUD.
 */
export class MatchHud {
  private readonly pointer;
  private readonly match: Match;
  /** Everyone who plays, each with their arrow and the number over their player. */
  private people: { controller: HumanController; arrow: HTMLElement; tag: HTMLElement }[] = [];
  private readonly overlay: HTMLElement;
  private readonly camera: PerspectiveCamera;
  private readonly score: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bannerTitle: HTMLElement;
  private readonly bannerLine: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly summaryTitle: HTMLElement;
  private readonly summaryResult: HTMLElement;
  private readonly summaryScore: HTMLElement;
  private readonly summaryRows: HTMLElement;
  private readonly summaryMvp: HTMLElement;
  private readonly summaryHint: HTMLElement;
  /** While true, the arrows and numbers over the players are hidden, for example during a replay. */
  peopleHidden = false;
  private shownClock = '';
  /** When a short text like the save should go away again, in seconds since the game started. */
  private hideBannerAt = Infinity;
  private countdownActive = false;
  private now = 0;
  private readonly point = new Vector3();

  constructor(
    overlay: HTMLElement,
    settings: SettingsStore,
    match: Match,
    camera: PerspectiveCamera,
    onPlayAgain?: () => void,
  ) {
    this.pointer = bodySized(settings, pointerSettings);
    this.match = match;
    this.overlay = overlay;
    this.camera = camera;

    const home = match.teamOf(Team.Home);
    const away = match.teamOf(Team.Away);

    const scoreboard = document.createElement('div');
    scoreboard.className = 'match-hud__scoreboard';
    scoreboard.style.setProperty('--home-color', cssColor(home.color));
    scoreboard.style.setProperty('--away-color', cssColor(away.color));
    const homeName = document.createElement('span');
    homeName.className = 'match-hud__team match-hud__team--home';
    homeName.textContent = home.name;
    this.score = document.createElement('span');
    this.score.className = 'match-hud__score';
    const awayName = document.createElement('span');
    awayName.className = 'match-hud__team match-hud__team--away';
    awayName.textContent = away.name;
    const names = document.createElement('div');
    names.className = 'match-hud__names';
    names.append(homeName, this.score, awayName);
    this.clock = document.createElement('div');
    this.clock.className = 'match-hud__clock';
    scoreboard.append(names, this.clock);

    this.banner = document.createElement('div');
    this.banner.className = 'match-hud__banner';
    this.bannerTitle = document.createElement('div');
    this.bannerTitle.className = 'match-hud__banner-title';
    this.bannerLine = document.createElement('div');
    this.bannerLine.className = 'match-hud__banner-line';
    this.banner.append(this.bannerTitle, this.bannerLine);
    this.banner.hidden = true;

    // Full-time summary card with match stats and MVP.
    this.summary = document.createElement('div');
    this.summary.className = 'match-hud__summary';
    this.summary.style.setProperty('--home-color', cssColor(home.color));
    this.summary.style.setProperty('--away-color', cssColor(away.color));
    this.summary.hidden = true;

    const summaryCard = document.createElement('div');
    summaryCard.className = 'match-hud__summary-card';
    this.summaryTitle = document.createElement('div');
    this.summaryTitle.className = 'match-hud__summary-title';
    this.summaryResult = document.createElement('div');
    this.summaryResult.className = 'match-hud__summary-result';

    const scoreRow = document.createElement('div');
    scoreRow.className = 'match-hud__summary-scoreline';
    const sumHome = document.createElement('span');
    sumHome.className = 'match-hud__team match-hud__team--home';
    sumHome.textContent = home.name;
    this.summaryScore = document.createElement('span');
    this.summaryScore.className = 'match-hud__summary-score';
    const sumAway = document.createElement('span');
    sumAway.className = 'match-hud__team match-hud__team--away';
    sumAway.textContent = away.name;
    scoreRow.append(sumHome, this.summaryScore, sumAway);

    this.summaryRows = document.createElement('div');
    this.summaryRows.className = 'match-hud__stats';

    this.summaryMvp = document.createElement('div');
    this.summaryMvp.className = 'match-hud__mvp';

    const playAgainBtn = document.createElement('button');
    playAgainBtn.type = 'button';
    playAgainBtn.className = 'match-hud__play-again';
    playAgainBtn.textContent = matchTexts.playAgainButton;
    if (onPlayAgain) {
      playAgainBtn.addEventListener('click', () => {
        if (match.flow.phase === MatchPhase.Finished) {
          onPlayAgain();
        }
      });
    }

    this.summaryHint = document.createElement('p');
    this.summaryHint.className = 'match-hud__summary-hint';

    summaryCard.append(
      this.summaryTitle,
      this.summaryResult,
      scoreRow,
      this.summaryRows,
      this.summaryMvp,
      playAgainBtn,
      this.summaryHint,
    );
    this.summary.append(summaryCard);

    overlay.append(scoreboard, this.banner, this.summary);

    this.showScore();
    match.flow.goalScored.subscribe((team) => {
      this.showScore();
      const scorer = match.lastScorerName;
      const line = scorer ? `${scorer} · ${match.teamOf(team).name}` : '';
      const heading = match.flow.wonByGoldenGoal ? matchTexts.goldenGoal : matchTexts.goal;
      this.showBanner(heading, line, cssColor(match.teamOf(team).color));
    });
    match.saved.subscribe((keeper) => {
      if (match.flow.phase === MatchPhase.Playing) {
        this.showBanner(matchTexts.save, '', cssColor(match.teamOf(keeper.team).color));
        this.hideBannerAt = this.now + SAVE_TEXT_TIME;
      }
    });
    match.flow.halfTime.subscribe(() => this.showBanner(matchTexts.halfTime, '', '#fff'));
    match.flow.overtimeStarted.subscribe(() =>
      this.showBanner(matchTexts.goldenGoal, matchTexts.goldenGoalHint, '#ffd27a'),
    );
    match.flow.fullTime.subscribe((winner) => {
      this.countdownActive = false;
      this.banner.hidden = true;
      this.showFullTimeSummary(winner);
    });
    match.flow.lineupRequested.subscribe(() => {
      this.showScore();
      this.summary.hidden = true;
    });
    match.flow.countdownTick.subscribe((value) => {
      this.countdownActive = true;
      this.summary.hidden = true;
      const color = value === 1 ? '#ff8a1f' : '#ffd27a';
      this.showBanner(String(value), '', color, true);
    });
    match.flow.kickoff.subscribe(() => {
      this.showScore();
      this.summary.hidden = true;
      if (this.countdownActive) {
        this.countdownActive = false;
        this.showBanner(matchTexts.countdownGo, '', '#19d9cc', true);
        this.hideBannerAt = this.now + COUNTDOWN_GO_TIME;
      } else {
        this.banner.hidden = true;
      }
    });
  }

  /** Tells the HUD who plays. Each person gets an arrow, and a number when there are several. */
  setControllers(controllers: readonly HumanController[]): void {
    for (const person of this.people) {
      person.arrow.remove();
      person.tag.remove();
    }

    this.people = controllers.map((controller, index) => {
      const color = cssColor(this.match.teamOf(controller.team).color);
      const arrow = document.createElement('div');
      arrow.className = 'match-hud__arrow';
      arrow.style.background = color;
      arrow.hidden = true;
      const tag = document.createElement('div');
      tag.className = 'match-hud__tag';
      tag.style.borderColor = color;
      tag.textContent = String(index + 1);
      tag.hidden = true;
      this.overlay.append(arrow, tag);
      return { controller, arrow, tag };
    });
  }

  /** Call once per drawn frame, after the camera has moved. `time` is seconds since the game started. */
  update(time: number): void {
    this.now = time;
    if (time >= this.hideBannerAt) {
      this.banner.hidden = true;
      this.hideBannerAt = Infinity;
    }
    if (!this.summary.hidden && this.match.flow.phase !== MatchPhase.Finished) {
      this.summary.hidden = true;
    }
    this.showClock();

    const pointer = this.pointer;
    const camera = this.camera;
    camera.updateMatrixWorld();
    const pulse = 1 + Math.sin(time * pointer.pulseSpeed * Math.PI) * pointer.pulseAmount;
    const showTags = this.people.length > 1;

    for (const { controller, arrow, tag } of this.people) {
      if (this.peopleHidden) {
        arrow.hidden = true;
        tag.hidden = true;
        continue;
      }
      const player = controller.player.root.position;
      const placement = placeOffscreenArrow(
        this.onScreen(player.x, player.y + pointer.targetHeight, player.z),
        camera.aspect,
        pointer.edgeMargin,
        pointer.showMargin,
      );
      arrow.hidden = !placement.visible;
      if (placement.visible) {
        const style = arrow.style;
        style.left = `${placement.x * 100}%`;
        style.top = `${(1 - placement.y) * 100}%`;
        style.height = `${pointer.size * pulse * 100}vh`;
        // The placement counts angles counter-clockwise, the browser clockwise.
        style.transform = `translate(-50%, -50%) rotate(${-placement.angle}deg)`;
      }

      const head = this.onScreen(player.x, player.y + pointer.tagHeight, player.z);
      tag.hidden = !showTags || head.behind;
      if (!tag.hidden) {
        tag.style.left = `${head.x * 100}%`;
        tag.style.top = `${(1 - head.y) * 100}%`;
      }
    }
  }

  /** Takes away the big text in the middle, such as the one for a goal. */
  hideBanner(): void {
    this.banner.hidden = true;
    this.hideBannerAt = Infinity;
  }

  /** Where a point in the world is in the picture. */
  private onScreen(x: number, y: number, z: number): ViewportPoint {
    this.point.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = this.point.z > 0;
    this.point.applyMatrix4(this.camera.projectionMatrix);
    return { x: this.point.x * 0.5 + 0.5, y: this.point.y * 0.5 + 0.5, behind };
  }

  private showBanner(title: string, line: string, color: string, pop = false): void {
    this.bannerTitle.textContent = title;
    this.bannerTitle.style.color = color;
    this.bannerLine.textContent = line;
    this.banner.hidden = false;
    this.hideBannerAt = Infinity;
    this.bannerTitle.classList.remove('match-hud__banner-title--pop');
    if (pop) {
      // Force reflow so every beat of 3-2-1-KÖR! replays the pop-in animation cleanly.
      void this.bannerTitle.offsetWidth;
      this.bannerTitle.classList.add('match-hud__banner-title--pop');
    }
  }

  private showFullTimeSummary(winner: Team | undefined): void {
    const flow = this.match.flow;
    const isGolden = flow.wonByGoldenGoal && winner !== undefined;
    const titleColor =
      isGolden ? '#ffd27a' : winner === undefined ? '#fff' : cssColor(this.match.teamOf(winner).color);
    this.summaryTitle.textContent = isGolden ? matchTexts.goldenGoal : matchTexts.fullTime;
    this.summaryTitle.style.color = titleColor;

    const resultText =
      winner === undefined
        ? matchTexts.draw
        : (isGolden ? matchTexts.winnerGoldenGoal : matchTexts.winner).replace(
            '{team}',
            this.match.teamOf(winner).name,
          );
    this.summaryResult.textContent = resultText;
    this.summaryResult.style.color =
      winner === undefined ? '#dbe6f7' : cssColor(this.match.teamOf(winner).color);
    this.summaryScore.textContent = `${flow.score.home} – ${flow.score.away}`;

    const home = this.match.stats.of(Team.Home);
    const away = this.match.stats.of(Team.Away);
    const rows: readonly { readonly label: string; readonly home: number; readonly away: number }[] = [
      { label: matchTexts.statsShots, home: home.shots, away: away.shots },
      { label: matchTexts.statsSaves, home: home.saves, away: away.saves },
      { label: matchTexts.statsTackles, home: home.tackles, away: away.tackles },
      { label: matchTexts.statsPasses, home: home.passes, away: away.passes },
      { label: matchTexts.statsWallBounces, home: home.wallBounces, away: away.wallBounces },
    ];

    this.summaryRows.replaceChildren(
      ...rows.map((row) => {
        const total = row.home + row.away;
        const homePct = total > 0 ? (row.home / total) * 100 : 50;
        const awayPct = total > 0 ? (row.away / total) * 100 : 50;

        const el = document.createElement('div');
        el.className = 'match-hud__stat';

        const header = document.createElement('div');
        header.className = 'match-hud__stat-head';
        const hVal = document.createElement('span');
        hVal.className = 'match-hud__stat-val match-hud__stat-val--home';
        hVal.textContent = String(row.home);
        const label = document.createElement('span');
        label.className = 'match-hud__stat-label';
        label.textContent = row.label;
        const aVal = document.createElement('span');
        aVal.className = 'match-hud__stat-val match-hud__stat-val--away';
        aVal.textContent = String(row.away);
        header.append(hVal, label, aVal);

        const bar = document.createElement('div');
        bar.className = 'match-hud__stat-bar';
        const hBar = document.createElement('div');
        hBar.className = 'match-hud__stat-fill match-hud__stat-fill--home';
        hBar.style.width = `${homePct}%`;
        const aBar = document.createElement('div');
        aBar.className = 'match-hud__stat-fill match-hud__stat-fill--away';
        aBar.style.width = `${awayPct}%`;
        bar.append(hBar, aBar);

        el.append(header, bar);
        return el;
      }),
    );

    const mvp = this.match.stats.mvp(winner);
    if (mvp) {
      this.summaryMvp.hidden = false;
      this.summaryMvp.style.setProperty('--mvp-color', cssColor(this.match.teamOf(mvp.team).color));
      this.summaryMvp.textContent = `★ ${matchTexts.mvpLabel}: ${mvp.name} (${this.match.teamOf(mvp.team).name}) · ${describeMvp(mvp)}`;
    } else {
      this.summaryMvp.hidden = true;
    }

    this.summaryHint.textContent = hasTouchScreen() ? matchTexts.tapPlayAgain : matchTexts.playAgain;
    this.summary.hidden = false;
  }

  private showClock(): void {
    const flow = this.match.flow;
    const text = flow.isOvertime
      ? `${matchTexts.goldenGoalBadge}  +${formatClock(flow.overtimePlayed)}`
      : `${flow.half === 1 ? '1:a' : '2:a'}  ${formatClock(flow.timeLeft)}`;
    if (text !== this.shownClock) {
      this.shownClock = text;
      this.clock.textContent = text;
    }
    this.clock.classList.toggle('match-hud__clock--overtime', flow.isOvertime);
  }

  private showScore(): void {
    const score = this.match.flow.score;
    this.score.textContent = `${score.home} – ${score.away}`;
  }
}

function describeMvp(player: PlayerStats): string {
  const highlights: string[] = [];
  if (player.goals > 0) {
    highlights.push(matchTexts.mvpGoals.replace('{n}', String(player.goals)));
  }
  if (player.saves > 0) {
    highlights.push(matchTexts.mvpSaves.replace('{n}', String(player.saves)));
  }
  if (highlights.length < 2 && player.shots > 0) {
    highlights.push(matchTexts.mvpShots.replace('{n}', String(player.shots)));
  }
  if (highlights.length < 2 && player.tackles > 0) {
    highlights.push(matchTexts.mvpTackles.replace('{n}', String(player.tackles)));
  }
  return highlights.join(' · ');
}
