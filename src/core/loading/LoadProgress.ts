import { Signal } from '../Signal';

/** One thing being loaded, such as a file. */
export interface LoadTask {
  /** How many bytes have arrived, and how many there are in all when that is known. */
  report(loaded: number, total?: number): void;
  /** The task is done, whatever it reported before. */
  finish(): void;
}

interface TaskState {
  loaded: number;
  /** The task's size in bytes, once known. */
  total: number | undefined;
  done: boolean;
}

/**
 * Adds up how far everything that loads has come, as one number from 0 to 1.
 * Big files count more than small ones. A file whose size is not known yet counts as
 * an average file. The number never goes back, even when a big file turns up late.
 */
export class LoadProgress {
  /** Raised when the share that has loaded grows. The value goes from 0 to 1. */
  readonly changed = new Signal<number>();

  private readonly tasks: TaskState[] = [];
  private shown = 0;

  /** The share that has loaded, from 0 to 1. */
  get fraction(): number {
    return this.shown;
  }

  /**
   * Starts following one more thing that loads. `size` is how big it is, in bytes,
   * when that is already known, for work that is not a file.
   */
  add(size?: number): LoadTask {
    const state: TaskState = { loaded: 0, total: size, done: false };
    this.tasks.push(state);
    return {
      report: (loaded, total) => {
        state.loaded = Math.max(0, loaded);
        if (total !== undefined && total > 0) {
          state.total = total;
        }
        this.update();
      },
      finish: () => {
        state.done = true;
        this.update();
      },
    };
  }

  private update(): void {
    const next = Math.max(this.shown, this.measure());
    if (next > this.shown) {
      this.shown = next;
      this.changed.emit(next);
    }
  }

  private measure(): number {
    if (this.tasks.length === 0) {
      return 0;
    }
    if (this.tasks.every((task) => task.done)) {
      return 1;
    }

    const known = this.tasks.flatMap((task) => (task.total === undefined ? [] : [task.total]));
    const average = known.length > 0 ? known.reduce((sum, size) => sum + size, 0) / known.length : 1;

    let all = 0;
    let arrived = 0;
    for (const task of this.tasks) {
      const size = task.total ?? average;
      all += size;
      if (task.done) {
        arrived += size;
      } else if (task.total !== undefined) {
        arrived += Math.min(task.loaded, task.total);
      }
    }
    // Only finishing everything gives 1, so a full bar always means the game is ready.
    return Math.min(arrived / all, 0.99);
  }
}
