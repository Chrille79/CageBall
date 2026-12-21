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

const ADAPTER_PROBE_TIMEOUT_MS = 2000;

async function requestAdapterWithTimeout(
  gpu: { requestAdapter(): Promise<ProbedAdapter | null> },
): Promise<ProbedAdapter | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      gpu.requestAdapter(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ADAPTER_PROBE_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function canUseWebGL2(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      return false;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

async function prefersWebGLFallback(): Promise<boolean> {
  const hasWebGL2 = canUseWebGL2();
  if (!hasWebGL2) {
    // WebGL 2 is unavailable in this browser; let Three.js use WebGPU instead of crashing.
    return false;
  }

  const userAgent = navigator.userAgent ?? '';
  // Skip WebGPU probing altogether on platforms known to expose broken WebGPU (e.g. Xbox Edge).
  if (!shouldUseWebGpu({ userAgent, hasAdapter: true, hasWebGL2 })) {
    return true;
  }

  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<ProbedAdapter | null> } }).gpu;
  if (!gpu) {
    return true;
  }

  const adapter = await requestAdapterWithTimeout(gpu);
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
    hasWebGL2,
    isFallbackAdapter: adapter.isFallbackAdapter === true,
    adapterName,
  });
}

/**
 * Replaces a canvas in place with a fresh element so a failed context type (e.g. webgpu)
 * never blocks acquiring a different context type (e.g. webgl2) on retry.
 */
function replaceCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const fresh = document.createElement('canvas');
  fresh.id = canvas.id;
  fresh.className = canvas.className;
  canvas.replaceWith(fresh);
  return fresh;
}

async function initRenderer(
  canvas: HTMLCanvasElement,
  options: { antialias: boolean; forceWebGL: boolean },
): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas, ...options });
  await renderer.init();
  return renderer;
}

async function initWebGLWithFallback(canvas: HTMLCanvasElement): Promise<WebGPURenderer> {
  try {
    return await initRenderer(canvas, { antialias: true, forceWebGL: true });
  } catch (firstError) {
    console.warn('WebGL 2 with antialias failed, retrying without antialias.', firstError);
    const fresh = replaceCanvas(canvas);
    try {
      return await initRenderer(fresh, { antialias: false, forceWebGL: true });
    } catch (secondError) {
      const msg = secondError instanceof Error ? secondError.message : String(secondError);
      const probe = document.createElement('canvas');
      const hasWebGL2 = Boolean(probe.getContext('webgl2'));
      throw new Error(`WebGL 2 init failed (webgl2=${hasWebGL2}): ${msg}`);
    }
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

  let renderer: WebGPURenderer;
  if (forceWebGL) {
    renderer = await initWebGLWithFallback(canvas);
  } else {
    try {
      renderer = await initRenderer(canvas, { antialias: true, forceWebGL: false });
    } catch (error) {
      console.warn('WebGPU initialization failed, retrying with WebGL 2.', error);
      renderer = await initWebGLWithFallback(replaceCanvas(canvas));
    }
  }

  const backend: RendererBackend =
    'isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend === true
      ? 'webgpu'
      : 'webgl';

  return { renderer, backend };
}
