import { loadingTexts } from '../../content/texts';

/**
 * The bar shown while the game loads. Its markup is in index.html, so it shows before
 * the game's code has arrived. This fills it with how much has loaded, and takes it away
 * when the first picture of the arena is on screen.
 */
export class LoadingScreen {
  private readonly root: HTMLElement | null;
  private readonly bar: HTMLElement | null;
  private readonly fill: HTMLElement | null;
  private readonly text: HTMLElement | null;
  private failed = false;

  constructor(document: Document) {
    this.root = document.querySelector<HTMLElement>('#loading');
    this.bar = this.root?.querySelector<HTMLElement>('.loading__bar') ?? null;
    this.fill = this.root?.querySelector<HTMLElement>('.loading__fill') ?? null;
    this.text = this.root?.querySelector<HTMLElement>('.loading__text') ?? null;
  }

  /** How much has loaded, from 0 to 1. */
  show(fraction: number): void {
    if (this.failed) {
      return;
    }
    this.bar?.classList.remove('waiting');
    if (this.fill) {
      this.fill.style.width = `${Math.round(fraction * 100)}%`;
    }
    if (this.text) {
      this.text.textContent =
        fraction >= 1
          ? loadingTexts.starting
          : loadingTexts.loading.replace('{percent}', String(Math.floor(fraction * 100)));
    }
  }

  /** The game is running: fades the screen out and removes it. */
  finish(): void {
    if (this.failed) {
      return;
    }
    const root = this.root;
    if (!root) {
      return;
    }
    root.classList.add('done');
    root.addEventListener('transitionend', () => root.remove(), { once: true });
  }

  /** Something went wrong: says so instead of loading forever. */
  fail(detail?: string): void {
    this.failed = true;
    this.bar?.classList.remove('waiting');
    if (this.text) {
      this.text.textContent = detail ? `${loadingTexts.failed} (${detail})` : loadingTexts.failed;
    }
  }
}
