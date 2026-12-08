import type { SettingsStore } from '../../core/settings/Settings';

const STORAGE_KEY = 'cageball.settings';
const SHARED_FILE = './settings.json';
const EXPORT_NAME = 'settings.json';

/**
 * Loads and saves settings. Values are layered like this, later ones winning:
 * the defaults in `src/content/settings`, then `public/settings.json` which follows
 * the game to everyone, then what this browser has saved for itself.
 */
export class SettingsStorage {
  private readonly store: SettingsStore;

  constructor(store: SettingsStore) {
    this.store = store;
  }

  /** Applies the shared file and then this browser's own saved values. */
  async load(): Promise<void> {
    try {
      const response = await fetch(SHARED_FILE, { cache: 'no-cache' });
      if (response.ok) {
        this.store.applyOverrides(await response.json());
      }
    } catch {
      // No shared file, or it could not be read: the defaults are used.
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.store.applyOverrides(JSON.parse(saved));
      }
    } catch {
      // Storage is turned off or holds something unreadable: carry on without it.
    }
  }

  /** Saves the current values in this browser. Returns false if the browser refused. */
  save(): boolean {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store.overrides()));
      return true;
    } catch {
      return false;
    }
  }

  /** Forgets what this browser has saved. */
  clearSaved(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing was saved in the first place.
    }
  }

  /** Lets the user download the current values as a file, to share or to put in `public/`. */
  exportFile(): void {
    const json = JSON.stringify(this.store.overrides(), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = EXPORT_NAME;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Reads values from a file the user picked. Returns false if the file could not be understood. */
  async importFile(file: File): Promise<boolean> {
    try {
      const data: unknown = JSON.parse(await file.text());
      this.store.resetAll();
      this.store.applyOverrides(data);
      return true;
    } catch {
      return false;
    }
  }
}
