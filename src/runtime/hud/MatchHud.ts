import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Rgb } from '../../content/palette';
import { pointerSettings } from '../../content/settings/match';
import { matchTexts } from '../../content/texts';
import { formatClock } from '../../core/hud/Clock';
import { placeOffscreenArrow } from '../../core/hud/OffscreenArrow';
import type { SettingsStore } from '../../core/settings/Settings';
import { Team } from '../../core/Team';
import type { Match } from '../match/Match';
import type { HumanController } from '../players/HumanController';
import './matchHud.css';

const cssColor = (rgb: Rgb): string =>
  `rgb(${rgb.map((part) => Math.round(Math.min(1, part) * 255)).join(' ')})`;

/**
 * What is drawn on top of the game: the score, the clock, the big texts for goal, half time
 * and final whistle, and the arrow that points at your player when it is outside the picture. A simple stand-in until there is a real HUD.
 */
export class MatchHud {
  private readonly pointer;
  private readonly match: Match;
  private readonly controller: HumanController;
  private readonly camera: PerspectiveCamera;
  private readonly score: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bannerTitle: HTMLElement;
  private readonly bannerLine: HTMLElement;
  private shownClock = '';
  private readonly arrow: HTMLElement;
  private readonly point = new Vector3();

  constructor(
    overlay: HTMLElement,
    settings: SettingsStore,
    match: Match,
    controller: HumanController,
    camera: PerspectiveCamera,
  ) {
    this.pointer = settings.values(pointerSettings);
    this.match = match;
    this.controller = controller;
    this.camera = camera;

    const home = match.teamOf(Team.Home);
    const away = match.teamOf(Team.Away);

    const scoreboard = document.createElement('div');
    scoreboard.className = 'match-hud__scoreboard';
    const homeName = document.createElement('span');
    homeName.textContent = home.name;
    homeName.style.color = cssColor(home.color);
    this.score = document.createElement('span');
    this.score.className = 'match-hud__score';
    const awayName = document.createElement('span');
    awayName.textContent = away.name;
    awayName.style.color = cssColor(away.color);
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

    this.arrow = document.createElement('div');
    this.arrow.className = 'match-hud__arrow';
    this.arrow.style.background = cssColor(match.teamOf(controller.team).color);
    this.arrow.hidden = true;

    overlay.append(scoreboard, this.banner, this.arrow);

    this.showScore();
    match.flow.goalScored.subscribe((team) => {
      this.showScore();
      this.showBanner(matchTexts.goal, '', cssColor(match.teamOf(team).color));
    });
    match.flow.halfTime.subscribe(() => this.showBanner(matchTexts.halfTime, '', '#fff'));
    match.flow.fullTime.subscribe((winner) => {
      const result =
        winner === undefined
          ? matchTexts.draw
          : matchTexts.winner.replace('{team}', match.teamOf(winner).name);
      const color = winner === undefined ? '#fff' : cssColor(match.teamOf(winner).color);
      this.showBanner(matchTexts.fullTime, `${result}
${matchTexts.playAgain}`, color);
    });
    match.flow.kickoff.subscribe(() => {
      this.showScore();
      this.banner.hidden = true;
    });
  }

  /** Call once per drawn frame, after the camera has moved. `time` is seconds since the game started. */
  update(time: number): void {
    this.showClock();

    const pointer = this.pointer;
    const camera = this.camera;
    const player = this.controller.player.root.position;

    camera.updateMatrixWorld();
    this.point.set(player.x, player.y + pointer.targetHeight, player.z);
    const behind = this.point.clone().applyMatrix4(camera.matrixWorldInverse).z > 0;
    this.point.project(camera);

    const placement = placeOffscreenArrow(
      { x: this.point.x * 0.5 + 0.5, y: this.point.y * 0.5 + 0.5, behind },
      camera.aspect,
      pointer.edgeMargin,
      pointer.showMargin,
    );
    this.arrow.hidden = !placement.visible;
    if (!placement.visible) {
      return;
    }

    const pulse = 1 + Math.sin(time * pointer.pulseSpeed * Math.PI) * pointer.pulseAmount;
    const style = this.arrow.style;
    style.left = `${placement.x * 100}%`;
    style.top = `${(1 - placement.y) * 100}%`;
    style.height = `${pointer.size * pulse * 100}vh`;
    // The placement counts angles counter-clockwise, the browser clockwise.
    style.transform = `translate(-50%, -50%) rotate(${-placement.angle}deg)`;
  }

  private showBanner(title: string, line: string, color: string): void {
    this.bannerTitle.textContent = title;
    this.bannerTitle.style.color = color;
    this.bannerLine.textContent = line;
    this.banner.hidden = false;
  }

  private showClock(): void {
    const flow = this.match.flow;
    const half = flow.half === 1 ? matchTexts.firstHalf : matchTexts.secondHalf;
    const text = `${half} · ${formatClock(flow.timeLeft)}`;
    if (text !== this.shownClock) {
      this.shownClock = text;
      this.clock.textContent = text;
    }
  }

  private showScore(): void {
    const score = this.match.flow.score;
    this.score.textContent = `${score.home} – ${score.away}`;
  }
}
