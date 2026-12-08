export type Listener<T> = (value: T) => void;

/**
 * A minimal event: Core raises it, Runtime listens. This is how sound, camera
 * shake and light get hooked onto game events without touching game logic.
 */
export class Signal<T> {
  private readonly listeners = new Set<Listener<T>>();

  /** Adds a listener and returns a function that removes it again. */
  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(value: T): void {
    for (const listener of [...this.listeners]) {
      listener(value);
    }
  }
}
