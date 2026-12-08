import { WebGPURenderer } from 'three/webgpu';

export type RendererBackend = 'webgpu' | 'webgl';

export interface RendererHandle {
  readonly renderer: WebGPURenderer;
  readonly backend: RendererBackend;
}

/**
 * Creates the renderer on the given canvas. Three.js picks WebGPU when the
 * browser has it and falls back to WebGL 2 on its own otherwise.
 */
export async function createRenderer(canvas: HTMLCanvasElement): Promise<RendererHandle> {
  const renderer = new WebGPURenderer({ canvas, antialias: true });
  await renderer.init();

  const backend: RendererBackend =
    'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
      ? 'webgpu'
      : 'webgl';

  return { renderer, backend };
}
