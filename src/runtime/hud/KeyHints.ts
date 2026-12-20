import { keyHintTexts } from '../../content/texts';
import { PlayerRole } from '../../core/ai/AiTypes';
import type { Player } from '../players/Player';
import './keyHints.css';

type Mode = 'ball' | 'high' | 'defend' | 'keeper';

interface HintItem {
  readonly key: string;
  readonly label: string;
  readonly tone?: 'primary' | 'pass';
}

/**
 * Compact, context-aware keyboard keycap bar shown at the bottom of the screen
 * when someone plays with the keyboard. Switches labels automatically between
 * attacking (with the ball) and defending (without it).
 */
export class KeyHints {
  private readonly root: HTMLElement;
  private mode: Mode | undefined;

  constructor(overlay: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'key-hints';
    this.root.hidden = true;
    overlay.append(this.root);
  }

  /** Shows or hides the keyboard guide, updating labels for the steered player. */
  sync(visible: boolean, player: Player | undefined): void {
    const show = visible && player !== undefined;
    if (this.root.hidden === show) {
      this.root.hidden = !show;
      document.body.classList.toggle('key-hints-active', show);
    }
    if (!show || !player) {
      return;
    }

    const nextMode: Mode = player.hasBall
      ? 'ball'
      : player.canHeadBall || player.canBicycleKick
        ? 'high'
        : player.role === PlayerRole.Goalkeeper
          ? 'keeper'
          : 'defend';
    if (nextMode !== this.mode) {
      this.mode = nextMode;
      this.render(nextMode);
    }
  }

  private render(mode: Mode): void {
    const t = keyHintTexts;
    let items: readonly HintItem[];
    if (mode === 'ball') {
      items = [
        { key: t.moveKey, label: t.move },
        { key: t.sprintKey, label: t.sprint },
        { key: t.actionKey, label: t.shoot, tone: 'primary' },
        { key: t.passKey, label: t.pass, tone: 'pass' },
        { key: t.loftKey, label: t.loft },
      ];
    } else if (mode === 'high') {
      items = [
        { key: t.actionKey, label: t.header, tone: 'primary' },
        { key: t.passKey, label: t.headPass, tone: 'pass' },
        { key: t.bicycleKey, label: t.bicycle },
      ];
    } else {
      items = [
        { key: t.moveKey, label: t.move },
        { key: t.sprintKey, label: t.sprint },
        { key: t.actionKey, label: mode === 'keeper' ? t.dive : t.tackle, tone: 'primary' },
        { key: t.passKey, label: t.switchPlayer, tone: 'pass' },
      ];
    }

    this.root.replaceChildren(
      ...items.map((item) => {
        const span = document.createElement('span');
        span.className = item.tone
          ? `key-hints__item key-hints__item--${item.tone}`
          : 'key-hints__item';
        const kbd = document.createElement('kbd');
        kbd.textContent = item.key;
        span.append(kbd, item.label);
        return span;
      }),
    );
  }
}
