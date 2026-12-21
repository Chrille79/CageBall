import { matchTexts } from '../../content/texts';
import './replay.css';

/**
 * A sign in the scoring team's color that sweeps across the whole screen from the side.
 * Halfway through it covers everything, which is when the picture underneath can change
 * without anyone seeing the cut. Also shows the word in the corner while a replay plays.
 */
export class ReplayWipe {
  private readonly wipe: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly badge: HTMLElement;
  /** 0 = off to the left, 0.5 = covering the screen, 1 = off to the right. */
  private progress = 1;
  private onCovered: (() => void) | undefined;

  constructor(overlay: HTMLElement, onSkip?: () => void) {
    this.wipe = document.createElement('div');
    this.wipe.className = 'replay-wipe';
    this.wipe.hidden = true;
    this.panel = document.createElement('div');
    this.panel.className = 'replay-wipe__panel';
    const title = document.createElement('div');
    title.className = 'replay-wipe__title';
    title.textContent = matchTexts.replay;
    this.panel.append(title);
    this.wipe.append(this.panel);

    this.badge = document.createElement('div');
    this.badge.className = 'replay-badge';
    this.badge.hidden = true;
    const hint = document.createElement('div');
    hint.className = 'replay-badge__hint';
    hint.textContent = matchTexts.skipReplay;
    this.badge.append(matchTexts.replay, hint);
    if (onSkip) {
      this.badge.addEventListener('click', () => onSkip());
    }

    overlay.append(this.badge, this.wipe);
  }

  /** True while the sign is on its way across the screen. */
  get running(): boolean {
    return this.progress < 1;
  }

  /** True once the sign has reached the middle and covers the screen, until it is gone. */
  get covering(): boolean {
    return this.progress >= 0.5 && this.progress < 1;
  }

  /** Sends the sign across the screen. `onCovered` is called when it covers everything. */
  sweep(color: string, onCovered: () => void): void {
    this.wipe.style.setProperty('--team-color', color);
    this.badge.style.setProperty('--team-color', color);
    this.progress = 0;
    this.onCovered = onCovered;
    this.wipe.hidden = false;
    this.place();
  }

  /** Takes the sign and the corner word away at once. */
  stop(): void {
    this.progress = 1;
    this.onCovered = undefined;
    this.wipe.hidden = true;
    this.badge.hidden = true;
  }

  /** Shows or hides the word in the corner. */
  showBadge(visible: boolean): void {
    this.badge.hidden = !visible;
  }

  /** Call once per drawn frame with real seconds. `sweepTime` is how long a whole sweep takes. */
  update(realDeltaTime: number, sweepTime: number): void {
    if (!this.running) {
      return;
    }
    this.progress = Math.min(1, this.progress + realDeltaTime / Math.max(sweepTime, 0.05));
    if (this.progress >= 0.5 && this.onCovered) {
      const covered = this.onCovered;
      this.onCovered = undefined;
      covered();
    }
    this.wipe.hidden = this.progress >= 1;
    this.place();
  }

  private place(): void {
    // Snaps in fast, lingers smoothly across the middle so "REPRIS" is easy to read, then snaps out.
    const p = this.progress;
    const centered = p * 2 - 1;
    const eased = Math.sign(centered) * Math.abs(centered) ** 3.2;
    this.panel.style.transform = `translateX(${eased * 150}vw) skewX(-18deg)`;
  }
}
