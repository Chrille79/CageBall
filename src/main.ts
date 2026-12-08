import { createRenderer } from './runtime/createRenderer';
import { createStartupScene } from './runtime/startupScene';

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

async function start(): Promise<void> {
  const canvas = requireElement<HTMLCanvasElement>('#game');
  const status = requireElement<HTMLElement>('#status');

  const { renderer, backend } = await createRenderer(canvas);
  const { scene, camera } = createStartupScene();

  const resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  status.textContent =
    backend === 'webgpu' ? 'CageBall – ritar med WebGPU' : 'CageBall – ritar med WebGL (reservläge)';

  await renderer.setAnimationLoop(() => {
    renderer.render(scene, camera);
  });
}

start().catch((error: unknown) => {
  console.error(error);
  const status = document.querySelector('#status');
  if (status) status.textContent = 'Spelet kunde inte starta. Se konsolen för detaljer.';
});
