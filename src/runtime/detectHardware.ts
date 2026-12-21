import type { WebGPURenderer } from 'three/webgpu';
import {
  detectGraphicsQuality,
  type GraphicsQuality,
  type HardwareHints,
} from '../core/settings/GraphicsQuality';
import type { RendererBackend } from './createRenderer';
import { hasTouchScreen } from './input/InputDevice';

interface WebGpuAdapterInfo {
  readonly vendor?: string;
  readonly architecture?: string;
  readonly device?: string;
  readonly description?: string;
}

interface WebGpuAdapter {
  readonly info?: WebGpuAdapterInfo;
  readonly isFallbackAdapter?: boolean;
}

interface NavigatorMemory {
  readonly deviceMemory?: number;
}

/**
 * Inspects best-effort browser hardware signals (GPU adapter, backend, CPU cores, RAM and
 * mobile touch screen) and picks a sensible starting graphics quality ('low', 'medium' or 'high').
 */
export async function detectStartupGraphicsQuality(
  backend: RendererBackend,
  renderer?: WebGPURenderer,
): Promise<GraphicsQuality> {
  const nav = navigator as Navigator & NavigatorMemory;
  const gpu = (nav as { gpu?: { requestAdapter(): Promise<WebGpuAdapter | null> } }).gpu;
  const isMobile =
    hasTouchScreen() && Math.min(window.screen.width, window.screen.height) <= 900;

  let gpuName: string | undefined;
  let isFallbackAdapter = false;

  if (backend === 'webgpu' && gpu) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const adapter = await Promise.race([
        gpu.requestAdapter(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), 1500);
        }),
      ]);
      if (adapter) {
        isFallbackAdapter = adapter.isFallbackAdapter === true;
        const info = adapter.info;
        if (info) {
          gpuName = [info.vendor, info.architecture, info.device, info.description]
            .filter(Boolean)
            .join(' ');
        }
      }
    } catch {
      // Adapter probing blocked by privacy settings; continue with other signals.
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  } else if (backend === 'webgl') {
    gpuName = readWebGlRendererName(renderer);
  }

  const hints: HardwareHints = {
    backend,
    isFallbackAdapter,
    gpuName,
    cores: navigator.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    isMobile,
  };
  return detectGraphicsQuality(hints);
}

function readWebGlRendererName(renderer?: WebGPURenderer): string | undefined {
  try {
    const existingGl = (renderer?.backend as { gl?: WebGL2RenderingContext | null } | undefined)?.gl;
    if (existingGl) {
      const debug = existingGl.getExtension('WEBGL_debug_renderer_info');
      const name = debug ? existingGl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : undefined;
      return typeof name === 'string' ? name : undefined;
    }

    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!gl) {
      return undefined;
    }
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : undefined;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof name === 'string' ? name : undefined;
  } catch {
    return undefined;
  }
}
