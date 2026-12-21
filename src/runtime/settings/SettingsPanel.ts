import { graphicsTexts } from '../../content/texts';
import { graphicsSettings } from '../../content/settings/look';
import {
  GRAPHICS_QUALITIES,
  matchGraphicsPreset,
  type GraphicsQuality,
} from '../../core/settings/GraphicsQuality';
import type {
  NumberSettingDef,
  SettingsGroupDef,
  SettingsStore,
} from '../../core/settings/Settings';
import type { SettingsStorage } from './SettingsStorage';
import './settingsPanel.css';

export interface GraphicsPresetBar {
  readonly detected: GraphicsQuality;
  readonly backendLabel: string;
  readonly onPick: (quality: GraphicsQuality) => void;
  readonly onAuto: () => void;
}

const QUALITY_LABELS: Readonly<Record<GraphicsQuality, string>> = {
  low: graphicsTexts.low,
  medium: graphicsTexts.medium,
  high: graphicsTexts.high,
};

interface Row {
  readonly definition: NumberSettingDef;
  readonly element: HTMLElement;
  readonly slider: HTMLInputElement;
  readonly field: HTMLInputElement;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  if (className) created.className = className;
  if (text !== undefined) created.textContent = text;
  return created;
}

/**
 * The panel where every setting can be changed while the game runs.
 * It is built from the settings' own definitions, so a new setting shows up here by itself.
 */
export class SettingsPanel {
  private readonly store: SettingsStore;
  private readonly storage: SettingsStorage;
  private readonly root: HTMLElement;
  private readonly status: HTMLElement;
  private readonly rows = new Map<string, Row>();
  private readonly presetButtons = new Map<GraphicsQuality, HTMLButtonElement>();

  constructor(
    parent: HTMLElement,
    store: SettingsStore,
    storage: SettingsStorage,
    graphicsBar?: GraphicsPresetBar,
  ) {
    this.store = store;
    this.storage = storage;

    this.root = element('aside', 'settings-panel');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Inställningar');

    const header = element('header', 'settings-panel__header');
    header.append(element('h2', undefined, 'Inställningar'));
    const close = element('button', 'settings-panel__close', '×');
    close.type = 'button';
    close.title = 'Stäng (P)';
    close.addEventListener('click', () => this.toggle(false));
    header.append(close);

    const actions = element('div', 'settings-panel__actions');
    actions.append(
      this.button('Spara', 'Sparar dina värden i den här webbläsaren.', () => {
        this.say(this.storage.save() ? 'Sparat i den här webbläsaren.' : 'Kunde inte spara.');
      }),
      this.button('Återställ allt', 'Tar bort dina ändringar och går tillbaka till spelets värden.', () => {
        this.storage.clearSaved();
        this.store.resetAll();
        void this.storage.load().then(() => this.say('Återställt till spelets värden.'));
      }),
      this.button('Exportera', 'Laddar ner dina värden som filen settings.json.', () => {
        this.storage.exportFile();
        this.say('Lägg filen i mappen public för att dela värdena med alla.');
      }),
      this.importButton(),
    );

    this.status = element('p', 'settings-panel__status');
    this.status.setAttribute('role', 'status');

    const groups = element('div', 'settings-panel__groups');
    for (const group of store.groups) {
      groups.append(this.buildGroup(group));
    }

    const parts: HTMLElement[] = [header, actions];
    if (graphicsBar) {
      parts.push(this.buildGraphicsBar(graphicsBar));
    }
    parts.push(this.status, groups);
    this.root.append(...parts);
    parent.append(this.root);

    // Keys typed in the panel must not reach the game, except Escape which closes the panel.
    this.root.addEventListener('keydown', (event) => {
      if (event.code !== 'Escape') {
        event.stopPropagation();
      }
    });
    store.changed.subscribe((change) => {
      this.refresh(change.groupId, change.key);
      if (change.groupId === graphicsSettings.id) {
        this.refreshGraphicsButtons();
      }
    });
    this.refreshGraphicsButtons();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Opens or closes the panel. Without a value it switches. */
  toggle(open = this.root.hidden): void {
    this.root.hidden = !open;
  }

  private buildGraphicsBar(bar: GraphicsPresetBar): HTMLElement {
    const box = element('div', 'settings-panel__graphics');
    const row = element('div', 'settings-panel__preset-row');
    row.append(element('span', 'settings-panel__preset-label', `${graphicsTexts.label}:`));

    for (const quality of GRAPHICS_QUALITIES) {
      const btn = element('button', 'settings-panel__preset-btn', QUALITY_LABELS[quality]);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        bar.onPick(quality);
        this.say(`Grafik satt till ${QUALITY_LABELS[quality]}.`);
      });
      this.presetButtons.set(quality, btn);
      row.append(btn);
    }

    const autoBtn = element('button', 'settings-panel__preset-btn', graphicsTexts.auto);
    autoBtn.type = 'button';
    autoBtn.title = 'Väljer grafiknivå automatiskt efter datorn.';
    autoBtn.addEventListener('click', () => {
      bar.onAuto();
      this.say(`Grafik satt automatiskt till ${QUALITY_LABELS[bar.detected]}.`);
    });
    row.append(autoBtn);

    const detected = element(
      'p',
      'settings-panel__detected',
      graphicsTexts.detected
        .replace('{quality}', QUALITY_LABELS[bar.detected])
        .replace('{backend}', bar.backendLabel),
    );
    box.append(row, detected);
    return box;
  }

  private refreshGraphicsButtons(): void {
    if (this.presetButtons.size === 0) {
      return;
    }
    const active = matchGraphicsPreset(this.store.values(graphicsSettings));
    for (const [quality, btn] of this.presetButtons) {
      btn.classList.toggle('settings-panel__preset-btn--active', quality === active);
      btn.setAttribute('aria-pressed', quality === active ? 'true' : 'false');
    }
  }

  private buildGroup(group: SettingsGroupDef): HTMLElement {
    const details = element('details', 'settings-group');
    details.append(element('summary', undefined, group.title));
    const values = this.store.values(group);

    for (const [key, definition] of Object.entries<NumberSettingDef>(group.settings)) {
      const id = `setting-${group.id}-${key}`;
      const step = String(definition.step ?? 0.01);
      const row = element('div', 'setting');

      const label = element('label', 'setting__label', definition.label);
      label.htmlFor = id;

      const field = element('input', 'setting__field');
      field.type = 'number';
      const slider = element('input', 'setting__slider');
      slider.type = 'range';
      slider.id = id;
      for (const input of [field, slider]) {
        input.min = String(definition.min);
        input.max = String(definition.max);
        input.step = step;
        input.value = String(values[key]);
      }
      field.setAttribute('aria-label', definition.label);

      const reset = element('button', 'setting__reset', '↺');
      reset.type = 'button';
      reset.title = `Tillbaka till ${definition.default}`;
      reset.setAttribute('aria-label', `Återställ ${definition.label}`);

      slider.addEventListener('input', () => this.store.set(group.id, key, slider.valueAsNumber));
      field.addEventListener('change', () => {
        this.store.set(group.id, key, field.valueAsNumber);
        this.refresh(group.id, key);
      });
      reset.addEventListener('click', () => this.store.set(group.id, key, definition.default));

      const head = element('div', 'setting__head');
      head.append(label, field, reset);
      const range = element(
        'p',
        'setting__description',
        `${definition.description} (${definition.min} till ${definition.max})`,
      );
      row.append(head, slider, range);
      details.append(row);

      this.rows.set(`${group.id}.${key}`, { definition, element: row, slider, field });
      this.refresh(group.id, key);
    }

    return details;
  }

  /** Makes one row show the value the store holds. */
  private refresh(groupId: string, key: string): void {
    const row = this.rows.get(`${groupId}.${key}`);
    const group = this.store.groups.find((candidate) => candidate.id === groupId);
    if (!row || !group) {
      return;
    }

    const value = this.store.values(group)[key];
    if (value === undefined) {
      return;
    }

    row.slider.value = String(value);
    row.field.value = String(value);
    row.element.classList.toggle('setting--changed', value !== row.definition.default);
  }

  private button(text: string, hint: string, onClick: () => void): HTMLButtonElement {
    const created = element('button', undefined, text);
    created.type = 'button';
    created.title = hint;
    created.addEventListener('click', onClick);
    return created;
  }

  private importButton(): HTMLElement {
    const picker = element('input');
    picker.type = 'file';
    picker.accept = 'application/json,.json';
    picker.hidden = true;
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (file) {
        void this.storage.importFile(file).then((ok) => {
          this.say(ok ? 'Värdena är inlästa. Tryck Spara för att behålla dem.' : 'Filen gick inte att läsa.');
        });
      }
    });

    const wrapper = element('span');
    wrapper.append(
      this.button('Importera', 'Läser in värden från en settings.json-fil.', () => picker.click()),
      picker,
    );
    return wrapper;
  }

  private say(message: string): void {
    this.status.textContent = message;
  }
}
