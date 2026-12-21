import { describe, expect, it } from 'vitest';
import { generateCityBuildings } from './CityLayout';

describe('CityLayout', () => {
  it('generates deterministic skyscrapers that stay outside the arena and camera clearance', () => {
    const first = generateCityBuildings(64, 32, 2077);
    const second = generateCityBuildings(64, 32, 2077);
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(60);

    const clearX = 64 * 0.5 + 26;
    const clearZ = 32 * 0.5 + 32;
    for (const b of first) {
      const halfFootprint = Math.max(b.width, b.depth) * 0.65;
      const nx = Math.max(0, Math.abs(b.x) - halfFootprint) / clearX;
      const nz = Math.max(0, Math.abs(b.z) - halfFootprint) / clearZ;
      expect(nx * nx + nz * nz).toBeGreaterThanOrEqual(1);
      expect(b.topY).toBeGreaterThan(b.bottomY);
    }
  });
});
