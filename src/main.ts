import { LoadProgress } from './core/loading/LoadProgress';
import { startGame } from './runtime/Game';
import { LoadingScreen } from './runtime/hud/LoadingScreen';

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

const loading = new LoadingScreen(document);

// Shown at once, so the version can be read even if the game fails to start.
const version = document.querySelector('#version');
if (version) version.textContent = __GAME_VERSION__;

async function start(): Promise<void> {
  const canvas = requireElement<HTMLCanvasElement>('#game');
  const status = requireElement<HTMLElement>('#status');
  const settingsButton = requireElement<HTMLButtonElement>('#open-settings');
  const debugButton = requireElement<HTMLButtonElement>('#open-debug');
  const pauseButton = requireElement<HTMLButtonElement>('#toggle-pause');

  const progress = new LoadProgress();
  progress.changed.subscribe((fraction) => loading.show(fraction));
  const game = await startGame(canvas, document.body, progress);
  // The first frames build the arena's shaders. The bar goes once they are on screen.
  requestAnimationFrame(() => requestAnimationFrame(() => loading.finish()));
  settingsButton.addEventListener('click', () => {
    game.panel.toggle();
    settingsButton.blur();
  });
  settingsButton.hidden = false;

  if (game.debugPanel) {
    debugButton.addEventListener('click', () => {
      game.debugPanel?.toggle();
      debugButton.blur();
    });
    debugButton.hidden = false;
  }

  const syncPauseButton = (): void => {
    pauseButton.hidden = !game.canPause && !game.paused;
    pauseButton.textContent = game.paused ? 'Fortsätt' : 'Paus';
    pauseButton.classList.toggle('is-paused', game.paused);
  };
  pauseButton.addEventListener('click', () => {
    game.togglePause();
    pauseButton.blur();
  });
  game.pauseChanged.subscribe(syncPauseButton);
  syncPauseButton();

  // Handy while developing: lets you poke at the game from the browser console.
  if (import.meta.env.DEV) {
    Object.assign(window, { cageball: game });
  }

  const renderer = game.backend === 'webgpu' ? 'WebGPU' : 'WebGL (reservläge)';
  const showRenderError = (message: string): void => {
    status.textContent = `Grafikfel (${renderer}): ${message}`;
    status.style.color = '#ff9b9b';
  };
  if (game.lastRenderError) {
    showRenderError(game.lastRenderError);
  } else {
    status.textContent = `Handkontroll: spak · RT sprint · A pass · RB lyft · B skott · X tackling · LB byt · Y avspark · Menu paus  |  Tangentbord: WASD/Pilar · Skift sprint · Mellanslag skjut/tackla · E/X pass/byt · F/C lyft · Esc paus  |  1–2 kamera · T lag · P inställningar · ${renderer}`;
  }
  game.renderError.subscribe(showRenderError);
}

start().catch((error: unknown) => {
  console.error(error);
  const detail = error instanceof Error ? error.message : String(error);
  loading.fail(detail);
  const status = document.querySelector('#status');
  if (status) status.textContent = `Spelet kunde inte starta: ${detail}`;
});
