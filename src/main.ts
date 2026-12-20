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

  // Handy while developing: lets you poke at the game from the browser console.
  if (import.meta.env.DEV) {
    Object.assign(window, { cageball: game });
  }

  const renderer = game.backend === 'webgpu' ? 'WebGPU' : 'WebGL (reservläge)';
  status.textContent = `Handkontroll: spak = spring · RT = sprint · A = pass (håll in = sikta) · RB = lyftpass (håll in = sikta) · B = skott (håll in = sikta & ladda) · X = tackling (målvakt: kasta sig) · hög boll: B = nick, A = nickpass, X = cykelspark · LB eller A utan boll = byt spelare · Y = ny avspark  |  Tangentbord: WASD · Skift · J · I · K · L · Q · R  |  1 och 2: kameravy · T: välj lag · P: inställningar · ${renderer}`;
}

start().catch((error: unknown) => {
  console.error(error);
  loading.fail();
  const status = document.querySelector('#status');
  if (status) status.textContent = 'Spelet kunde inte starta. Se konsolen för detaljer.';
});
