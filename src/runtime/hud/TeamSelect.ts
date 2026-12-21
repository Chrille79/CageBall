import type { Rgb } from '../../content/palette';
import { lobbyTexts } from '../../content/texts';
import {
  AI_DIFFICULTIES,
  stepAiDifficulty,
  type AiDifficulty,
} from '../../core/ai/AiDifficulty';
import { TeamLobby } from '../../core/match/TeamLobby';
import { Team } from '../../core/Team';
import { GamepadButton } from '../input/ButtonInput';
import { KEYBOARD, padDevice, padIndexOf, TOUCH, type InputDevice } from '../input/InputDevice';
import type { Match } from '../match/Match';
import './teamSelect.css';

/** How far the stick has to be pushed sideways to count as a step. */
const STICK_STEP = 0.6;

const DPAD_LEFT = 14;
const DPAD_RIGHT = 15;

const KEYS = {
  join: ['KeyJ', 'Space'],
  leave: ['KeyK', 'Escape'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  difficultyPrev: ['KeyQ'],
  difficultyNext: ['KeyE'],
} as const;

const DIFFICULTY_LABELS: Readonly<Record<AiDifficulty, string>> = {
  easy: lobbyTexts.difficultyEasy,
  medium: lobbyTexts.difficultyMedium,
  hard: lobbyTexts.difficultyHard,
};

export interface DifficultyControl {
  readonly get: () => AiDifficulty | undefined;
  readonly pick: (level: AiDifficulty) => void;
}

const cssColor = (rgb: Rgb): string =>
  `rgb(${rgb.map((part) => Math.round(Math.min(1, part) * 255)).join(' ')})`;

/** One person who is going to play, and for which team. */
export interface TeamPick {
  readonly device: InputDevice;
  readonly team: Team;
}

/**
 * The screen where everyone picks a team before the match. Each person joins with their own
 * gamepad or the keyboard and steps left or right to a team. Teams without people are
 * steered by the computer. The choices stay until next time the screen is opened.
 */
export class TeamSelect {
  readonly lobby: TeamLobby;

  private readonly root: HTMLElement;
  private readonly columns: Record<'home' | 'middle' | 'away', HTMLElement>;
  private readonly status: HTMLElement;
  private readonly startButton: HTMLButtonElement;
  private readonly difficultyButtons = new Map<AiDifficulty, HTMLButtonElement>();
  private readonly difficulty: DifficultyControl | undefined;
  /** What every gamepad held last frame, so that a held button or stick counts only once. */
  private readonly padHeld = new Map<number, Set<string>>();
  private lastPointerType = 'mouse';
  private isOpen = false;

  constructor(
    overlay: HTMLElement,
    target: Window,
    match: Match,
    maxPeople: number,
    onStart?: () => void,
    difficulty?: DifficultyControl,
  ) {
    this.difficulty = difficulty;
    const outfield = Math.max(1, match.playersOf(Team.Home).length - 1);
    this.lobby = new TeamLobby(maxPeople, outfield);

    this.root = document.createElement('div');
    this.root.className = 'team-select';
    this.root.hidden = true;

    const title = document.createElement('h1');
    title.textContent = lobbyTexts.title;

    const row = document.createElement('div');
    row.className = 'team-select__row';
    const column = (name: string, color: string, team?: Team): HTMLElement => {
      const box = document.createElement('div');
      box.className = team === undefined ? 'team-select__column team-select__column--middle' : 'team-select__column team-select__column--pickable';
      const heading = document.createElement('h2');
      heading.textContent = name;
      heading.style.color = color;
      const list = document.createElement('div');
      list.className = 'team-select__people';
      box.append(heading, list);
      if (team !== undefined) {
        box.addEventListener('pointerdown', (event) => {
          this.lastPointerType = event.pointerType;
        });
        box.addEventListener('click', () =>
          this.togglePointerTeam(team, this.lastPointerType === 'touch' ? TOUCH : KEYBOARD),
        );
      }
      row.append(box);
      return list;
    };
    const home = match.teamOf(Team.Home);
    const away = match.teamOf(Team.Away);
    this.columns = {
      home: column(home.name, cssColor(home.color), Team.Home),
      middle: column(lobbyTexts.undecided, '#dbe6f7'),
      away: column(away.name, cssColor(away.color), Team.Away),
    };

    this.status = document.createElement('p');
    this.status.className = 'team-select__status';

    this.startButton = document.createElement('button');
    this.startButton.type = 'button';
    this.startButton.className = 'team-select__start';
    this.startButton.addEventListener('click', () => onStart?.());

    const help = document.createElement('p');
    help.className = 'team-select__help';
    help.textContent = `${lobbyTexts.howToJoin}\n${lobbyTexts.howToPick}\n${lobbyTexts.howToStart}`;

    const children: HTMLElement[] = [title, row];
    if (difficulty) {
      children.push(this.buildDifficultyBar(difficulty));
    }
    children.push(this.startButton, this.status, help);
    this.root.append(...children);
    overlay.append(this.root);

    this.lobby.changed.subscribe(() => this.draw());
    this.draw();
    this.refreshDifficulty();

    target.addEventListener('keydown', (event) => {
      if (!this.isOpen || event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }

      const pressed = (keys: readonly string[]): boolean => keys.includes(event.code);
      if (pressed(KEYS.join)) {
        this.lobby.join(KEYBOARD);
      } else if (pressed(KEYS.leave)) {
        this.lobby.leave(KEYBOARD);
      } else if (pressed(KEYS.left)) {
        this.lobby.move(KEYBOARD, -1);
      } else if (pressed(KEYS.right)) {
        this.lobby.move(KEYBOARD, 1);
      } else if (this.difficulty && pressed(KEYS.difficultyPrev)) {
        this.difficulty.pick(stepAiDifficulty(this.difficulty.get(), -1));
      } else if (this.difficulty && pressed(KEYS.difficultyNext)) {
        this.difficulty.pick(stepAiDifficulty(this.difficulty.get(), 1));
      } else {
        return;
      }
      event.preventDefault();
    });
  }

  get open(): boolean {
    return this.isOpen;
  }

  show(): void {
    this.isOpen = true;
    this.root.hidden = false;
    this.refreshDifficulty();
    // Buttons that are held when the screen opens should not count as new presses.
    this.readGamepads(false);
  }

  /** Syncs the highlighted AI difficulty button with the current AI settings. */
  refreshDifficulty(): void {
    if (!this.difficulty) {
      return;
    }
    const active = this.difficulty.get();
    for (const [level, button] of this.difficultyButtons) {
      button.classList.toggle('team-select__diff-btn--active', level === active);
      button.setAttribute('aria-pressed', level === active ? 'true' : 'false');
    }
  }

  hide(): void {
    this.isOpen = false;
    this.root.hidden = true;
  }

  /** Everyone who has picked a team, in the order they joined. */
  picks(): TeamPick[] {
    return this.lobby.seats.flatMap((seat) =>
      seat.team === undefined ? [] : [{ device: seat.device, team: seat.team }],
    );
  }

  /** Call once per drawn frame. Gamepads have to be asked, they do not tell by themselves. */
  update(): void {
    if (this.isOpen) {
      this.readGamepads(true);
    }
  }

  private readGamepads(act: boolean): void {
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected) {
        continue;
      }

      const before = this.padHeld.get(pad.index) ?? new Set<string>();
      const now = new Set<string>();
      const stick = pad.axes[0] ?? 0;
      const down = (button: number): boolean => pad.buttons[button]?.pressed === true;
      if (down(GamepadButton.A)) now.add('join');
      if (down(GamepadButton.B)) now.add('leave');
      if (stick < -STICK_STEP || down(DPAD_LEFT)) now.add('left');
      if (stick > STICK_STEP || down(DPAD_RIGHT)) now.add('right');
      if (down(GamepadButton.LeftBumper)) now.add('diffPrev');
      if (down(GamepadButton.RightBumper)) now.add('diffNext');
      this.padHeld.set(pad.index, now);
      if (!act) {
        continue;
      }

      const device = padDevice(pad.index);
      const went = (what: string): boolean => now.has(what) && !before.has(what);
      if (went('join')) this.lobby.join(device);
      if (went('leave')) this.lobby.leave(device);
      if (went('left')) this.lobby.move(device, -1);
      if (went('right')) this.lobby.move(device, 1);
      if (this.difficulty && went('diffPrev')) {
        this.difficulty.pick(stepAiDifficulty(this.difficulty.get(), -1));
      }
      if (this.difficulty && went('diffNext')) {
        this.difficulty.pick(stepAiDifficulty(this.difficulty.get(), 1));
      }
    }

    // A gamepad that was unplugged leaves the lobby.
    for (const seat of this.lobby.seats) {
      const index = padIndexOf(seat.device);
      if (act && index !== undefined && !navigator.getGamepads()[index]?.connected) {
        this.lobby.leave(seat.device);
      }
    }
  }

  private buildDifficultyBar(control: DifficultyControl): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'team-select__difficulty';
    const label = document.createElement('span');
    label.className = 'team-select__diff-label';
    label.textContent = `${lobbyTexts.difficultyLabel}:`;
    bar.append(label);

    for (const level of AI_DIFFICULTIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'team-select__diff-btn';
      btn.textContent = DIFFICULTY_LABELS[level];
      btn.addEventListener('click', () => control.pick(level));
      this.difficultyButtons.set(level, btn);
      bar.append(btn);
    }

    const hint = document.createElement('span');
    hint.className = 'team-select__diff-hint';
    hint.textContent = lobbyTexts.difficultyHint;
    bar.append(hint);
    return bar;
  }

  private togglePointerTeam(team: Team, device: InputDevice): void {
    const existing = this.lobby.seats.find((seat) => seat.device === device);
    if (existing?.team === team) {
      this.lobby.leave(device);
      return;
    }
    if (!existing) {
      this.lobby.join(device);
    }
    const step: -1 | 1 = team === Team.Home ? -1 : 1;
    this.lobby.move(device, step);
    this.lobby.move(device, step);
  }

  private draw(): void {
    const lists = this.columns;
    lists.home.replaceChildren();
    lists.middle.replaceChildren();
    lists.away.replaceChildren();

    this.lobby.seats.forEach((seat, index) => {
      const padIndex = padIndexOf(seat.device);
      const device =
        seat.device === TOUCH
          ? lobbyTexts.touch
          : padIndex === undefined
            ? lobbyTexts.keyboard
            : lobbyTexts.gamepad.replace('{number}', String(padIndex + 1));
      const tag = document.createElement('div');
      tag.className = 'team-select__person';
      const number = document.createElement('b');
      number.textContent = String(index + 1);
      tag.append(number, ` ${device}`);
      tag.title = lobbyTexts.person.replace('{number}', String(index + 1));

      const list =
        seat.team === undefined ? lists.middle : seat.team === Team.Home ? lists.home : lists.away;
      list.append(tag);
    });

    for (const list of [lists.home, lists.away]) {
      if (!list.hasChildNodes()) {
        const empty = document.createElement('div');
        empty.className = 'team-select__empty';
        empty.textContent = lobbyTexts.empty;
        list.append(empty);
      }
    }

    this.startButton.disabled = !this.lobby.canStart;
    this.startButton.textContent =
      this.lobby.seats.length === 0 ? lobbyTexts.startAiMatch : lobbyTexts.startMatch;

    this.status.textContent =
      this.lobby.seats.length === 0
        ? lobbyTexts.tapToPick
        : this.lobby.canStart
          ? lobbyTexts.howToStart
          : lobbyTexts.pickFirst;
    this.status.classList.toggle('team-select__status--ready', this.lobby.canStart);
  }
}
