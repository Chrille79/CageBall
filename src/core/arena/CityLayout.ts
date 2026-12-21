import { SeededRandom } from '../math/SeededRandom';

export type BuildingAccent = 'teal' | 'orange' | 'magenta' | 'none';

/** One procedurally placed skyscraper around the floating arena. */
export interface BuildingDef {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly bottomY: number;
  readonly topY: number;
  readonly accent: BuildingAccent;
  readonly hasSign: boolean;
  readonly signSide: 1 | -1;
}

const ACCENTS: readonly BuildingAccent[] = ['teal', 'teal', 'orange', 'magenta', 'none'];

/**
 * Generates deterministic concentric rings of futuristic skyscrapers safely outside the
 * floating platform and camera corridors so nothing ever clips the arena or match camera.
 */
export function generateCityBuildings(
  pitchLength: number,
  pitchWidth: number,
  seed = 2077,
): BuildingDef[] {
  const random = new SeededRandom(seed);
  const clearX = pitchLength * 0.5 + 26;
  const clearZ = pitchWidth * 0.5 + 32;
  const buildings: BuildingDef[] = [];

  const rings: readonly {
    readonly count: number;
    readonly extraX: number;
    readonly extraZ: number;
    readonly jitter: number;
    readonly minWidth: number;
    readonly maxWidth: number;
    readonly minTopY: number;
    readonly maxTopY: number;
  }[] = [
    // Inner canyon ring: close enough to frame replays and side views dramatically.
    {
      count: 28,
      extraX: 12,
      extraZ: 12,
      jitter: 8,
      minWidth: 7,
      maxWidth: 14,
      minTopY: -6,
      maxTopY: 22,
    },
    // Mid skyline ring: taller landmark towers with glowing vertical trims and signs.
    {
      count: 42,
      extraX: 40,
      extraZ: 40,
      jitter: 14,
      minWidth: 9,
      maxWidth: 19,
      minTopY: 4,
      maxTopY: 48,
    },
    // Distant backdrop ring: massive silhouettes fading softly into the night horizon.
    {
      count: 54,
      extraX: 82,
      extraZ: 82,
      jitter: 22,
      minWidth: 12,
      maxWidth: 26,
      minTopY: 10,
      maxTopY: 72,
    },
  ];

  for (const ring of rings) {
    const rx = clearX + ring.extraX;
    const rz = clearZ + ring.extraZ;

    for (let i = 0; i < ring.count; i++) {
      const baseAngle = (i / ring.count) * Math.PI * 2;
      const angle = baseAngle + (random.next() - 0.5) * (Math.PI * 2 / ring.count) * 0.65;
      const radialOffset = (random.next() - 0.5) * 2 * ring.jitter;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const width = ring.minWidth + random.next() * (ring.maxWidth - ring.minWidth);
      const depth = ring.minWidth + random.next() * (ring.maxWidth - ring.minWidth);
      const x = cos * (rx + radialOffset);
      const z = sin * (rz + radialOffset);

      // Keep the inner clearance ellipse strictly free of any building footprint.
      const halfFootprint = Math.max(width, depth) * 0.65;
      const normX = Math.max(0, Math.abs(x) - halfFootprint) / clearX;
      const normZ = Math.max(0, Math.abs(z) - halfFootprint) / clearZ;
      if (normX * normX + normZ * normZ < 1) {
        continue;
      }

      const topY = ring.minTopY + random.next() * (ring.maxTopY - ring.minTopY);
      const accent = ACCENTS[Math.floor(random.next() * ACCENTS.length)] ?? 'teal';
      const hasSign = accent !== 'none' && topY > 8 && random.next() < 0.42;

      buildings.push({
        x,
        z,
        width,
        depth,
        bottomY: -130,
        topY,
        accent,
        hasSign,
        signSide: random.next() < 0.5 ? 1 : -1,
      });
    }
  }

  return buildings;
}
