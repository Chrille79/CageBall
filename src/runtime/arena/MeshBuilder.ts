import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three/webgpu';

/** Extra data for one corner of a quad: texture coordinates (u, v) and measurements in meters (mx, my). */
export interface CornerData {
  readonly u: number;
  readonly v: number;
  readonly mx: number;
  readonly my: number;
}

const NO_DATA: CornerData = { u: 0, v: 0, mx: 0, my: 0 };

const scratchA = new Vector3();
const scratchB = new Vector3();
const scratchC = new Vector3();

/**
 * Collects flat-shaded quads and triangles and turns them into a geometry.
 * Besides position, normal and uv, every vertex carries `meters`: its place on the surface
 * measured in meters, which the hexagon shader uses to keep its cells the same size everywhere.
 */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly meters: number[] = [];
  private readonly indices: number[] = [];

  /** Adds a quad that is visible from the side `facing` points to. */
  quad(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    facing: Vector3,
    dataA: CornerData = NO_DATA,
    dataB: CornerData = NO_DATA,
    dataC: CornerData = NO_DATA,
    dataD: CornerData = NO_DATA,
  ): void {
    const ab = scratchA.subVectors(b, a);
    const ac = scratchB.subVectors(c, a);
    const ad = scratchC.subVectors(d, a);
    const normal = new Vector3().crossVectors(ab, ac).add(new Vector3().crossVectors(ac, ad));
    if (normal.lengthSq() < 1e-10) {
      return;
    }

    const flip = normal.dot(facing) < 0;
    normal.normalize();
    if (flip) {
      normal.negate();
    }

    const first = this.positions.length / 3;
    this.add(a, normal, dataA);
    this.add(b, normal, dataB);
    this.add(c, normal, dataC);
    this.add(d, normal, dataD);
    this.triangle(first, first + 1, first + 2, flip);
    this.triangle(first, first + 2, first + 3, flip);
  }

  /**
   * Joins two loops with the same number of points into a closed band.
   * Edges that `skip` picks are left open.
   */
  band(
    from: Vector3[],
    to: Vector3[],
    facing: (middle: Vector3) => Vector3,
    skip?: (edge: number) => boolean,
  ): void {
    for (let i = 0; i < from.length; i++) {
      if (skip?.(i)) {
        continue;
      }

      const next = (i + 1) % from.length;
      const fromA = at(from, i);
      const fromB = at(from, next);
      const toA = at(to, i);
      const toB = at(to, next);
      const middle = new Vector3().add(fromA).add(fromB).add(toA).add(toB).multiplyScalar(0.25);
      this.quad(fromA, fromB, toB, toA, facing(middle));
    }
  }

  /** Fills a flat loop around the middle. The measurements in meters are the position on the ground. */
  fan(loop: Vector3[], facing: Vector3): void {
    const center = new Vector3(0, at(loop, 0).y, 0);
    for (let i = 0; i < loop.length; i++) {
      const b = at(loop, i);
      const c = at(loop, (i + 1) % loop.length);
      const normal = new Vector3().crossVectors(
        scratchA.subVectors(b, center),
        scratchB.subVectors(c, center),
      );
      if (normal.lengthSq() < 1e-10) {
        continue;
      }

      const flip = normal.dot(facing) < 0;
      const first = this.positions.length / 3;
      for (const point of [center, b, c]) {
        this.add(point, facing, { u: 0.5, v: 0.5, mx: point.x, my: point.z });
      }
      this.triangle(first, first + 1, first + 2, flip);
    }
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('meters', new Float32BufferAttribute(this.meters, 2));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  private add(position: Vector3, normal: Vector3, data: CornerData): void {
    this.positions.push(position.x, position.y, position.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.uvs.push(data.u, data.v);
    this.meters.push(data.mx, data.my);
  }

  private triangle(a: number, b: number, c: number, flip: boolean): void {
    this.indices.push(a, flip ? c : b, flip ? b : c);
  }
}

/** A point of a loop that is known to exist. */
export function at(loop: readonly Vector3[], index: number): Vector3 {
  const point = loop[index];
  if (!point) {
    throw new Error(`Loop has no point ${index}.`);
  }
  return point;
}
