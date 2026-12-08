import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Rgb } from '../../content/palette';
import { pointerSettings } from '../../content/settings/match';
import { goalText } from '../../content/teams';
import { placeOffscreenArrow } from '../../core/hud/OffscreenArrow';
import type { SettingsStore } from '../../core/settings/Settings';
import { Team } from '../../core/Team';
import type { Match } from '../match/Match';
import type { HumanController } from '../players/HumanController';
import './matchHud.css';

const cssColor = (rgb: Rgb): string =>
  `rgb(${rgb.map((part) => Math.round(Math.min(1, part) * 255)).join(' ')})`;

/**
 * What is drawn on top of the game: the score, the goal text and the arrow that points
 * at your player when it is outside the picture. A simple stand-in until there is a real HUD.
 */
export class MatchHud {
  private readonly pointer;
  private readonly match: Match;
  private readonly controller: HumanController;
  private readonly camera: PerspectiveCamera;
  private readonly score: HTMLElement;
  private readonly goal: HTMLElement;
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
    scoreboard.append(homeName, this.score, awayName);

    this.goal = document.createElement('div');
    this.goal.className = 'match-hud__goal';
    this.goal.textContent = goalText;
    this.goal.hidden = true;

    this.arrow = document.createElement('div');
    this.arrow.className = 'match-hud__arrow';
    this.arrow.style.background = cssColor(match.teamOf(controller.team).color);
    this.arrow.hidden = true;

    overlay.append(scoreboard, this.goal, this.arrow);

    this.showScore();
    match.flow.goalScored.subscribe((team) => {
      this.showScore();
      this.goal.style.color = cssColor(match.teamOf(team).color);
      this.goal.hidden = false;
    });
    match.flow.kickoff.subscribe(() => {
      this.goal.hidden = true;
    });
  }

  /** Call once per drawn frame, after the camera has moved. `time` is seconds since the game started. */
  update(time: number): void {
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

  private showScore(): void {
    const score = this.match.flow.score;
    this.score.textContent = `${score.home} – ${score.away}`;
  }
}
