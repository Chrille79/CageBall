import { describe, expect, it } from 'vitest';
import {
  detectGraphicsQuality,
  GRAPHICS_PRESETS,
  matchGraphicsPreset,
  nextGraphicsQuality,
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
