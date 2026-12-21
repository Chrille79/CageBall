/** The three quick graphics presets. */
export type GraphicsQuality = 'low' | 'medium' | 'high';

export const GRAPHICS_QUALITIES: readonly GraphicsQuality[] = ['low', 'medium', 'high'];

/** The settings controlled by a graphics preset. Every item can also be toggled individually. */
export interface GraphicsProfile {
  /** Maximum devicePixelRatio used for rendering (0.5 to 2). */
  readonly resolutionScale: number;
  /** Shadow map quality: 0 = off, 1 = 1024, 2 = 2048, 3 = 4096. */
  readonly shadows: number;
  /** Post-processing bloom pass: 0 = off (skips pipeline), 1 = on. */
  readonly bloom: number;
  /** Corner floodlight towers: 0 = off, 1 = towers only, 2 = towers + light cones. */
  readonly floodlights: number;
  /** Arena particles & goal explosion: 0 = off, 1 = light, 2 = full. */
  readonly particles: number;
  /** Glowing comet ribbon behind fast balls: 0 = off, 1 = on. */
  readonly ballTrail: number;
  /** Procedural grass texture, variation, wear and pitch contrast: 0 = simple, 1 = full. */
  readonly grassDetail: number;
  /** Surrounding futuristic night city: 0 = off, 1 = on. */
  readonly city: number;
}

export const GRAPHICS_PRESETS: Readonly<Record<GraphicsQuality, GraphicsProfile>> = {
  low: {
    resolutionScale: 1,
    shadows: 1,
    bloom: 0,
    floodlights: 0,
    particles: 1,
    ballTrail: 0,
    grassDetail: 0,
    city: 0,
  },
  medium: {
    resolutionScale: 1.5,
    shadows: 2,
    bloom: 1,
    floodlights: 1,
    particles: 1,
    ballTrail: 1,
    grassDetail: 1,
    city: 1,
  },
  high: {
    resolutionScale: 2,
    shadows: 3,
    bloom: 1,
    floodlights: 2,
    particles: 2,
    ballTrail: 1,
    grassDetail: 1,
    city: 1,
  },
};

/** Hardware hints gathered by the browser at startup. All fields are optional or best-effort. */
export interface HardwareHints {
  readonly backend: 'webgpu' | 'webgl';
  /** True when WebGPU reported a software/fallback adapter. */
  readonly isFallbackAdapter?: boolean;
  /** GPU adapter or renderer string if exposed by the browser. */
  readonly gpuName?: string;
  /** Logical CPU core count (`navigator.hardwareConcurrency`). */
  readonly cores?: number;
  /** Approximate device RAM in gigabytes (`navigator.deviceMemory`). */
  readonly memoryGb?: number;
  /** True on phones and tablets with coarse touch input. */
  readonly isMobile?: boolean;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render|warp/i;
const UNRELIABLE_WEBGPU_UA = /\bxbox\b/i;

/** Signals checked before letting Three.js initialize a WebGPU backend. */
export interface WebGpuSupportHints {
  /** Browser user-agent string (`navigator.userAgent`). */
  readonly userAgent: string;
  /** True when the browser exposes `navigator.gpu` and returned an adapter. */
  readonly hasAdapter: boolean;
  /** True when the browser can create a WebGL 2 context (defaults to true). */
  readonly hasWebGL2?: boolean;
  /** True when WebGPU reported a software/fallback adapter. */
  readonly isFallbackAdapter?: boolean;
  /** GPU adapter description/vendor/device string if exposed. */
  readonly adapterName?: string;
}

/**
 * Decides whether WebGPU should be used or whether the game should start directly on WebGL 2.
 * Skips WebGPU on Xbox Edge or software fallback adapters only when WebGL 2 is actually available.
 */
export function shouldUseWebGpu(hints: WebGpuSupportHints): boolean {
  if (!hints.hasAdapter) {
    return false;
  }
  // Never fall back to WebGL 2 if the browser cannot create a WebGL 2 context at all.
  if (hints.hasWebGL2 === false) {
    return true;
  }
  if (UNRELIABLE_WEBGPU_UA.test(hints.userAgent)) {
    return false;
  }
  if (hints.isFallbackAdapter) {
    return false;
  }
  if (hints.adapterName && SOFTWARE_GPU.test(hints.adapterName)) {
    return false;
  }
  return true;
}

const HIGH_END_GPU =
  /\b(rtx|gtx\s*(10[6789]0|16[56]0|20|30|40|50)|radeon\s*rx|rx\s*[56789]\d{2,3}|arc\s*[ab]\d{3}|apple\s*m[1-9]|quadro|geforce\s*rtx)/i;
const INTEGRATED_OR_MOBILE_GPU =
  /\b(intel|uhd|hd\s*graphics|iris|mali|adreno|powervr|apple\s*a\d+|apple\s*gpu|radeon\(tm\)\s*graphics|vega\s*[3-8])\b/i;

/**
 * Picks a sensible starting graphics quality ('low', 'medium' or 'high') from whatever
 * hardware clues the browser exposes. Conservative on unknown mobile devices and software
 * renderers, generous on discrete desktop GPUs and modern Apple Silicon.
 */
export function detectGraphicsQuality(hints: HardwareHints): GraphicsQuality {
  const gpu = (hints.gpuName ?? '').trim();

  if (hints.isFallbackAdapter || SOFTWARE_GPU.test(gpu)) {
    return 'low';
  }

  const cores = hints.cores ?? 4;
  const memoryGb = hints.memoryGb ?? 8;

  if (hints.isMobile) {
    if (hints.backend === 'webgl' || cores <= 4 || memoryGb <= 3) {
      return 'low';
    }
    return 'medium';
  }

  if (HIGH_END_GPU.test(gpu)) {
    return hints.backend === 'webgpu' || memoryGb >= 8 ? 'high' : 'medium';
  }

  if (INTEGRATED_OR_MOBILE_GPU.test(gpu)) {
    if (hints.backend === 'webgl' && (cores <= 4 || memoryGb <= 4)) {
      return 'low';
    }
    return 'medium';
  }

  // GPU name hidden by browser privacy settings: fall back to backend + CPU/RAM clues.
  if (hints.backend === 'webgl' && (cores <= 4 || memoryGb <= 4)) {
    return 'low';
  }
  if (hints.backend === 'webgpu' && cores >= 8 && memoryGb >= 8) {
    return 'high';
  }
  return 'medium';
}

/** Returns which preset matches `values` exactly, or `undefined` when customized by hand. */
export function matchGraphicsPreset(values: GraphicsProfile): GraphicsQuality | undefined {
  for (const quality of GRAPHICS_QUALITIES) {
    const preset = GRAPHICS_PRESETS[quality];
    if (
      Math.abs(values.resolutionScale - preset.resolutionScale) < 0.01 &&
      values.shadows === preset.shadows &&
      values.bloom === preset.bloom &&
      values.floodlights === preset.floodlights &&
      values.particles === preset.particles &&
      values.ballTrail === preset.ballTrail &&
      values.grassDetail === preset.grassDetail &&
      values.city === preset.city
    ) {
      return quality;
    }
  }
  return undefined;
}

/** Cycles low -> medium -> high -> low. Custom profiles step to medium first. */
export function nextGraphicsQuality(current: GraphicsQuality | undefined): GraphicsQuality {
  if (current === undefined) {
    return 'medium';
  }
  const index = GRAPHICS_QUALITIES.indexOf(current);
  return GRAPHICS_QUALITIES[(index + 1) % GRAPHICS_QUALITIES.length]!;
}
