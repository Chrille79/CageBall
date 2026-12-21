import { describe, expect, it } from 'vitest';
import {
  detectGraphicsQuality,
  GRAPHICS_PRESETS,
  matchGraphicsPreset,
  nextGraphicsQuality,
  shouldUseWebGpu,
} from './GraphicsQuality';

describe('detectGraphicsQuality', () => {
  it('picks low for software renderers and fallback adapters', () => {
    expect(detectGraphicsQuality({ backend: 'webgpu', isFallbackAdapter: true })).toBe('low');
    expect(
      detectGraphicsQuality({ backend: 'webgl', gpuName: 'Google SwiftShader', cores: 16, memoryGb: 16 }),
    ).toBe('low');
    expect(
      detectGraphicsQuality({ backend: 'webgl', gpuName: 'Microsoft Basic Render Driver', cores: 8 }),
    ).toBe('low');
  });

  it('picks high for discrete desktop GPUs and strong WebGPU desktops', () => {
    expect(
      detectGraphicsQuality({
        backend: 'webgpu',
        gpuName: 'NVIDIA GeForce RTX 4070',
        cores: 16,
        memoryGb: 16,
      }),
    ).toBe('high');
    expect(
      detectGraphicsQuality({
        backend: 'webgpu',
        gpuName: 'Apple M3 Pro',
        cores: 12,
        memoryGb: 16,
      }),
    ).toBe('high');
    expect(
      detectGraphicsQuality({ backend: 'webgpu', cores: 12, memoryGb: 8, isMobile: false }),
    ).toBe('high');
  });

  it('picks medium for integrated laptops and modern WebGPU phones, low for weak phones', () => {
    expect(
      detectGraphicsQuality({
        backend: 'webgpu',
        gpuName: 'Intel(R) Iris(R) Xe Graphics',
        cores: 8,
        memoryGb: 8,
      }),
    ).toBe('medium');
    expect(
      detectGraphicsQuality({
        backend: 'webgl',
        gpuName: 'Intel(R) UHD Graphics 620',
        cores: 4,
        memoryGb: 4,
      }),
    ).toBe('low');
    expect(
      detectGraphicsQuality({ backend: 'webgpu', cores: 6, memoryGb: 6, isMobile: true }),
    ).toBe('medium');
    expect(
      detectGraphicsQuality({ backend: 'webgl', cores: 4, memoryGb: 3, isMobile: true }),
    ).toBe('low');
  });
});

describe('matchGraphicsPreset & nextGraphicsQuality', () => {
  it('recognizes all three presets and returns undefined when customized', () => {
    expect(matchGraphicsPreset(GRAPHICS_PRESETS.low)).toBe('low');
    expect(matchGraphicsPreset(GRAPHICS_PRESETS.medium)).toBe('medium');
    expect(matchGraphicsPreset(GRAPHICS_PRESETS.high)).toBe('high');
    expect(matchGraphicsPreset({ ...GRAPHICS_PRESETS.high, bloom: 0 })).toBeUndefined();
  });

  it('cycles cleanly low -> medium -> high -> low', () => {
    expect(nextGraphicsQuality('low')).toBe('medium');
    expect(nextGraphicsQuality('medium')).toBe('high');
    expect(nextGraphicsQuality('high')).toBe('low');
    expect(nextGraphicsQuality(undefined)).toBe('medium');
  });
});

describe('shouldUseWebGpu', () => {
  const desktopUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36';
  const xboxUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox One) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36 Edge/44.18363.8131';

  it('uses WebGPU on desktop browsers with a hardware adapter', () => {
    expect(
      shouldUseWebGpu({
        userAgent: desktopUa,
        hasAdapter: true,
        isFallbackAdapter: false,
        adapterName: 'nvidia blackwell rtx 5070',
      }),
    ).toBe(true);
  });

  it('falls back to WebGL 2 on Xbox Edge when WebGL 2 is available, but keeps WebGPU if WebGL 2 is absent', () => {
    expect(
      shouldUseWebGpu({
        userAgent: xboxUa,
        hasAdapter: true,
        hasWebGL2: true,
        isFallbackAdapter: false,
      }),
    ).toBe(false);
    expect(
      shouldUseWebGpu({
        userAgent: xboxUa,
        hasAdapter: true,
        hasWebGL2: false,
        isFallbackAdapter: false,
      }),
    ).toBe(true);
  });

  it('falls back to WebGL 2 when no adapter exists or only a software adapter is available', () => {
    expect(shouldUseWebGpu({ userAgent: desktopUa, hasAdapter: false })).toBe(false);
    expect(
      shouldUseWebGpu({ userAgent: desktopUa, hasAdapter: true, isFallbackAdapter: true }),
    ).toBe(false);
    expect(
      shouldUseWebGpu({
        userAgent: desktopUa,
        hasAdapter: true,
        adapterName: 'Microsoft Basic Render Driver',
      }),
    ).toBe(false);
    expect(
      shouldUseWebGpu({
        userAgent: desktopUa,
        hasAdapter: true,
        adapterName: 'Google SwiftShader',
      }),
    ).toBe(false);
  });
});
