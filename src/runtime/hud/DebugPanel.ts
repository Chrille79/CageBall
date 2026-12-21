import './debugPanel.css';

export interface DebugScenario {
  readonly label: string;
  readonly hint?: string;
  readonly run: () => void;
}

export interface DebugGroup {
  readonly title: string;
  readonly items: readonly DebugScenario[];
}

/**
 * Compact floating scenario runner for rapid tuning and visual testing.
 * Shown only in dev builds or when `?debug` is present in the URL, toggled via `F9` or the Debug button.
 */
export class DebugPanel {
  private readonly root: HTMLElement;
  private readonly meta: HTMLElement;
  private fpsSamples = 0;
  private fpsTime = 0;
  private fps = 60;

  constructor(parent: HTMLElement, backendLabel: string, groups: readonly DebugGroup[]) {
    this.root = document.createElement('aside');
    this.root.className = 'debug-panel';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Debug-scenarier');

    const header = document.createElement('header');
    header.className = 'debug-panel__header';
    const title = document.createElement('h2');
    title.textContent = 'Debug · Scenarier';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'debug-panel__close';
    close.textContent = '×';
    close.title = 'Stäng (F9)';
    close.addEventListener('click', () => this.toggle(false));
    header.append(title, close);

    this.meta = document.createElement('div');
    this.meta.className = 'debug-panel__meta';
    this.meta.textContent = backendLabel;

    const body = document.createElement('div');
    body.className = 'debug-panel__body';
    for (const group of groups) {
      const section = document.createElement('section');
      section.className = 'debug-panel__group';
      const heading = document.createElement('h3');
      heading.textContent = group.title;
      const grid = document.createElement('div');
      grid.className = 'debug-panel__grid';
      for (const item of group.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'debug-panel__btn';
        btn.textContent = item.label;
        if (item.hint) {
          btn.title = item.hint;
        }
        btn.addEventListener('click', () => {
          item.run();
          btn.blur();
        });
        grid.append(btn);
      }
      section.append(heading, grid);
      body.append(section);
    }

    this.root.append(header, this.meta, body);
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  toggle(open?: boolean): void {
    const next = open ?? this.root.hidden;
    this.root.hidden = !next;
  }

  /** Updates the live FPS / match phase readout when the panel is open. */
  update(frameTime: number, phase: string, backendLabel: string): void {
    if (this.root.hidden) {
      return;
    }
    this.fpsSamples++;
    this.fpsTime += frameTime;
    if (this.fpsTime >= 0.35) {
      this.fps = Math.round(this.fpsSamples / this.fpsTime);
      this.fpsSamples = 0;
      this.fpsTime = 0;
    }
    this.meta.textContent = `${this.fps} FPS · ${phase} · ${backendLabel}`;
  }
}
