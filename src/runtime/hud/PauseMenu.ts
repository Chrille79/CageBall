import { graphicsTexts, matchTexts, pauseTexts } from '../../content/texts';
import { formatClock } from '../../core/hud/Clock';
import { PauseMenuState } from '../../core/hud/PauseMenuState';
import type { GraphicsQuality } from '../../core/settings/GraphicsQuality';
import { Team } from '../../core/Team';
import { GamepadButton } from '../input/ButtonInput';
import type { Match } from '../match/Match';
import { cssColor } from './cssColor';
import './pauseMenu.css';

/** How far the stick has to be pushed up or down to move the selection. */
const STICK_STEP = 0.6;

const DPAD_UP = 12;
const DPAD_DOWN = 13;

export interface PauseMenuActions {
  readonly onResume: () => void;
  readonly onRestart: () => void;
  readonly onOpenTeams: () => void;
  readonly onCycleGraphics: () => void;
  readonly getGraphicsQuality: () => GraphicsQuality | undefined;
  readonly onToggleSettings: () => void;
}

/**
 * Pause overlay shown when someone pauses an active match. Works with mouse, touch,
 * keyboard (arrows/WASD + Enter/Space) and gamepads (left stick/D-pad + A/B).
 */
export class PauseMenu {
  private readonly state: PauseMenuState;
  private readonly match: Match;
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly homeName: HTMLElement;
  private readonly score: HTMLElement;
  private readonly awayName: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly buttons: HTMLButtonElement[];
  private readonly graphicsButton: HTMLButtonElement;
  private readonly getGraphicsQuality: () => GraphicsQuality | undefined;
  private readonly handlers: readonly (() => void)[];
  private readonly padHeld = new Map<number, Set<string>>();
  private blocked = false;

  constructor(
    overlay: HTMLElement,
    target: Window,
    match: Match,
    actions: PauseMenuActions,
  ) {
    this.match = match;
    this.getGraphicsQuality = actions.getGraphicsQuality;

    const items: readonly { readonly label: string; readonly run: () => void }[] = [
      { label: pauseTexts.resume, run: actions.onResume },
      { label: pauseTexts.restart, run: actions.onRestart },
      { label: pauseTexts.teams, run: actions.onOpenTeams },
      {
        label: pauseTexts.graphicsPrefix,
        run: () => {
          actions.onCycleGraphics();
          this.refreshGraphicsLabel();
        },
      },
      { label: pauseTexts.settings, run: actions.onToggleSettings },
    ];
    this.state = new PauseMenuState(items.length);
    this.handlers = items.map((item) => item.run);

    this.root = document.createElement('div');
    this.root.className = 'pause-menu';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', pauseTexts.title);

    this.card = document.createElement('div');
    this.card.className = 'pause-menu__card';

    const title = document.createElement('h1');
    title.className = 'pause-menu__title';
    title.textContent = pauseTexts.title;

    const home = match.teamOf(Team.Home);
    const away = match.teamOf(Team.Away);
    const summary = document.createElement('div');
    summary.className = 'pause-menu__summary';
    summary.style.setProperty('--home-color', cssColor(home.color));
    summary.style.setProperty('--away-color', cssColor(away.color));
    this.homeName = document.createElement('span');
    this.homeName.className = 'pause-menu__team pause-menu__team--home';
    this.homeName.textContent = home.name;
    this.score = document.createElement('span');
    this.score.className = 'pause-menu__score';
    this.awayName = document.createElement('span');
    this.awayName.className = 'pause-menu__team pause-menu__team--away';
    this.awayName.textContent = away.name;
    this.clock = document.createElement('span');
    this.clock.className = 'pause-menu__clock';
    summary.append(this.homeName, this.score, this.awayName, this.clock);

    const list = document.createElement('div');
    list.className = 'pause-menu__actions';
    this.buttons = items.map((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className =
        index === 0 ? 'pause-menu__btn pause-menu__btn--primary' : 'pause-menu__btn';
      button.textContent = item.label;
      button.addEventListener('pointerenter', () => this.state.select(index));
      button.addEventListener('click', () => {
        this.state.select(index);
        item.run();
      });
      list.append(button);
      return button;
    });
    this.graphicsButton = this.buttons[3]!;
    this.refreshGraphicsLabel();

    const help = document.createElement('p');
    help.className = 'pause-menu__help';
    help.textContent = pauseTexts.help;

    this.card.append(title, summary, list, help);
    this.root.append(this.card);
    overlay.append(this.root);

    // Clicking the dark backdrop outside the menu card resumes the match.
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root && !this.blocked) {
        actions.onResume();
      }
    });

    this.state.changed.subscribe(() => this.draw());
    this.draw();

    target.addEventListener('keydown', (event) => {
      if (
        !this.state.open ||
        this.blocked ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return;
      }

      if (event.code === 'ArrowUp' || event.code === 'KeyW') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.state.move(-1);
      } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.state.move(1);
      } else if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.activateSelected();
      }
    });
  }

  get open(): boolean {
    return this.state.open;
  }

  show(): void {
    this.refreshSummary();
    this.refreshGraphicsLabel();
    this.state.show();
    this.root.hidden = false;
    // Snapshot held gamepad buttons so opening the menu does not also trigger an action.
    this.readGamepads(false);
  }

  hide(): void {
    this.state.hide();
    this.root.hidden = true;
  }

  /** Polls gamepads for pause-menu navigation. Pass `blocked = true` while SettingsPanel is open. */
  update(blocked: boolean): void {
    this.blocked = blocked;
    if (!this.state.open) {
      return;
    }
    this.readGamepads(!blocked);
  }

  private activateSelected(): void {
    this.handlers[this.state.selectedIndex]?.();
  }

  private refreshGraphicsLabel(): void {
    const quality = this.getGraphicsQuality();
    const label =
      quality === 'low'
        ? graphicsTexts.low
        : quality === 'medium'
          ? graphicsTexts.medium
          : quality === 'high'
            ? graphicsTexts.high
            : graphicsTexts.custom;
    this.graphicsButton.textContent = `${pauseTexts.graphicsPrefix}: ${label}`;
  }

  private refreshSummary(): void {
    const flow = this.match.flow;
    this.score.textContent = `${flow.score.home} – ${flow.score.away}`;
    if (flow.isOvertime) {
      this.clock.textContent = `${matchTexts.goldenGoalBadge} +${formatClock(flow.overtimePlayed)}`;
    } else {
      const half = flow.half === 1 ? '1:a' : '2:a';
      this.clock.textContent = `${half} ${formatClock(flow.timeLeft)}`;
    }
  }

  private draw(): void {
    const selected = this.state.selectedIndex;
    this.buttons.forEach((button, index) => {
      button.classList.toggle('pause-menu__btn--selected', index === selected);
      button.setAttribute('aria-current', index === selected ? 'true' : 'false');
    });
  }

  private readGamepads(act: boolean): void {
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected) {
        continue;
      }

      const before = this.padHeld.get(pad.index) ?? new Set<string>();
      const now = new Set<string>();
      const stickY = pad.axes[1] ?? 0;
      const down = (button: number): boolean => pad.buttons[button]?.pressed === true;
      if (stickY < -STICK_STEP || down(DPAD_UP)) now.add('up');
      if (stickY > STICK_STEP || down(DPAD_DOWN)) now.add('down');
      if (down(GamepadButton.A)) now.add('confirm');
      if (down(GamepadButton.B)) now.add('back');
      this.padHeld.set(pad.index, now);
      if (!act) {
        continue;
      }

      const went = (what: string): boolean => now.has(what) && !before.has(what);
      if (went('up')) this.state.move(-1);
      if (went('down')) this.state.move(1);
      if (went('confirm')) {
        this.activateSelected();
        return;
      }
      if (went('back')) {
        this.handlers[0]?.();
        return;
      }
    }
  }
}
