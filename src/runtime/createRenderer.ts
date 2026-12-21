import { WebGPURenderer } from 'three/webgpu';
import { shouldUseWebGpu } from '../core/settings/GraphicsQuality';

export type RendererBackend = 'webgpu' | 'webgl';

export interface RendererHandle {
  readonly renderer: WebGPURenderer;
  readonly backend: RendererBackend;
}

interface ProbedAdapter {
  readonly isFallbackAdapter?: boolean;
  readonly info?: {
    readonly vendor?: string;
    readonly architecture?: string;
    readonly device?: string;
    readonly description?: string;
  };
}

async function prefersWebGLFallback(): Promise<boolean> {
  const userAgent = navigator.userAgent ?? '';
  // Skip WebGPU probing altogether on platforms known to expose broken WebGPU (e.g. Xbox Edge).
  if (!shouldUseWebGpu({ userAgent, hasAdapter: true })) {
    return true;
  }

  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<ProbedAdapter | null> } }).gpu;
  if (!gpu) {
    return true;
  }

  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return true;
    }
    const info = adapter.info;
    const adapterName = info
      ? [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ')
      : undefined;
    return !shouldUseWebGpu({
      userAgent,
      hasAdapter: true,
      isFallbackAdapter: adapter.isFallbackAdapter === true,
      adapterName,
    });
  } catch {
    return true;
  }
}

/**
 * Creates the renderer on the given canvas. Picks WebGPU on browsers with a reliable
 * hardware adapter and starts directly on WebGL 2 on Xbox Edge or software WebGPU adapters.
 * Add `?webgl` or `?webgpu` to the address to override automatic selection.
 */
export async function createRenderer(canvas: HTMLCanvasElement): Promise<RendererHandle> {
  const params = new URLSearchParams(window.location.search);
  const forceWebGL = params.has('webgl')
    ? true
    : params.has('webgpu')
      ? false
      : await prefersWebGLFallback();

  let renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL });
  try {
    await renderer.init();
  } catch (error) {
    if (forceWebGL) {
      throw error;
    }
    console.warn('WebGPU initialization failed, retrying with WebGL 2.', error);
    renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: true });
    await renderer.init();
  }

  const backend: RendererBackend =
    'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
      ? 'webgpu'
      : 'webgl';

  return { renderer, backend };
}
