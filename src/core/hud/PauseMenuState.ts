import { Signal } from '../Signal';

/**
 * Pure state machine for the pause menu: tracks whether the game is paused and which
 * menu button is highlighted, wrapping cleanly around the list when navigating up or down.
 */
export class PauseMenuState {
  /** Raised whenever the open state or highlighted option changes. */
  readonly changed = new Signal<void>();

  private readonly itemCount: number;
  private isOpen = false;
  private currentIndex = 0;

  constructor(itemCount: number) {
    this.itemCount = Math.max(1, itemCount);
  }

  get open(): boolean {
    return this.isOpen;
  }

  get selectedIndex(): number {
    return this.currentIndex;
  }

  /** Opens the pause menu and resets selection to the first item (Resume). */
  show(): boolean {
    if (this.isOpen && this.currentIndex === 0) {
      return false;
    }
    this.isOpen = true;
    this.currentIndex = 0;
    this.changed.emit();
    return true;
  }

  /** Closes the pause menu. Returns true if it was open. */
  hide(): boolean {
    if (!this.isOpen) {
      return false;
    }
    this.isOpen = false;
    this.changed.emit();
    return true;
  }

  /** Moves the highlight up (-1) or down (+1), wrapping around the edges. */
  move(delta: -1 | 1): void {
    if (!this.isOpen) {
      return;
    }
    this.currentIndex = (this.currentIndex + delta + this.itemCount) % this.itemCount;
    this.changed.emit();
  }

  /** Highlights a specific item (for example on mouse hover). */
  select(index: number): void {
    if (!this.isOpen || index < 0 || index >= this.itemCount || index === this.currentIndex) {
      return;
    }
    this.currentIndex = index;
    this.changed.emit();
  }
}
