import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { pointerSettings } from '../../content/settings/match';
import { matchTexts } from '../../content/texts';
import { formatClock } from '../../core/hud/Clock';
import { placeOffscreenArrow, type ViewportPoint } from '../../core/hud/OffscreenArrow';
import type { SettingsStore } from '../../core/settings/Settings';
import { MatchPhase } from '../../core/match/MatchFlow';
import { Team } from '../../core/Team';
import type { Match } from '../match/Match';
import { hasTouchScreen } from '../input/InputDevice';
import { bodySized } from '../players/bodySize';
import type { HumanController } from '../players/HumanController';
import { cssColor } from './cssColor';
import './matchHud.css';

/** How long the text for a save stays on the screen, in seconds. */
const SAVE_TEXT_TIME = 1;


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
  /** While true, the arrows and numbers over the players are hidden, for example during a replay. */
  peopleHidden = false;
  private shownClock = '';
  /** When a short text like the save should go away again, in seconds since the game started. */
  private hideBannerAt = Infinity;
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
    if (onPlayAgain) {
      this.banner.addEventListener('click', () => {
        if (match.flow.phase === MatchPhase.Finished) {
          onPlayAgain();
        }
      });
    }

    overlay.append(scoreboard, this.banner);

    this.showScore();
    match.flow.goalScored.subscribe((team) => {
      this.showScore();
      this.showBanner(matchTexts.goal, '', cssColor(match.teamOf(team).color));
    });
    match.saved.subscribe((keeper) => {
      if (match.flow.phase === MatchPhase.Playing) {
        this.showBanner(matchTexts.save, '', cssColor(match.teamOf(keeper.team).color));
        this.hideBannerAt = this.now + SAVE_TEXT_TIME;
      }
    });
    match.flow.halfTime.subscribe(() => this.showBanner(matchTexts.halfTime, '', '#fff'));
    match.flow.fullTime.subscribe((winner) => {
      const result =
        winner === undefined
          ? matchTexts.draw
          : matchTexts.winner.replace('{team}', match.teamOf(winner).name);
      const color = winner === undefined ? '#fff' : cssColor(match.teamOf(winner).color);
      const hint = hasTouchScreen() ? matchTexts.tapPlayAgain : matchTexts.playAgain;
      this.banner.classList.add('match-hud__banner--clickable');
      this.showBanner(matchTexts.fullTime, `${result}\n${hint}`, color);
    });
    match.flow.kickoff.subscribe(() => {
      this.showScore();
      this.banner.classList.remove('match-hud__banner--clickable');
      this.banner.hidden = true;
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

  private showBanner(title: string, line: string, color: string): void {
    this.bannerTitle.textContent = title;
    this.bannerTitle.style.color = color;
    this.bannerLine.textContent = line;
    this.banner.hidden = false;
    this.hideBannerAt = Infinity;
  }

  private showClock(): void {
    const flow = this.match.flow;
    const half = flow.half === 1 ? '1:a' : '2:a';
    const text = `${half}  ${formatClock(flow.timeLeft)}`;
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
