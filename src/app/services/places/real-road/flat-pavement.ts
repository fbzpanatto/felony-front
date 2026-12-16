import { drain } from '../../city/street-pacer';
import { splitSurfaceEdges } from '../../city/surface-seams';
import { districtPolygonArea, districtPolygonBounds, partitionDistrictPolygon, type ConvexDistrictPatch } from '../../../models/organic-junction-layout';

interface Face {
  readonly polygon: ConvexDistrictPatch;
  readonly bounds: ReturnType<typeof districtPolygonBounds>;
}

// A tight turn can fold the inner edge back over an earlier strip at the same elevation.
export class FlatPavement {
  private readonly cuts: { x: number; y: number; z: number }[] = [];
  private readonly levels = new Map<number, Face[]>();

  constructor(private readonly vertices: number[], private readonly colors: number[], private readonly indices: number[], private readonly uv?: number[]) {}

  finish(): void { drain(this.finishSteps()); }

  *finishSteps() {
    // Some junctions already end at the midpoint of another strip before clipping.
    for (const [y, faces] of this.levels) {
      if (faces.length <= 2) continue;
      for (const { polygon } of faces) {
        for (const { x, z } of polygon) this.cuts.push({ x, y, z });
      }
    }
    if (!this.cuts.length) return;
    const { vertices, colors, indices } = this;
    for (let i = 1; i < vertices.length; i += 3) vertices[i] = Math.fround(vertices[i]);
    yield* splitSurfaceEdges([{ vertices, colors, indices, uv: this.uv }], this.cuts);
  }

  add(a: number, b: number, c: number): void {
    const { vertices, colors, indices } = this;
    const y = Math.fround(vertices[3 * a + 1]);
    const polygon = [a, c, b].map(i => ({ x: vertices[3 * i], z: vertices[3 * i + 2] }));
    if (districtPolygonArea(polygon) <= 0) return;
    const bounds = districtPolygonBounds(polygon);
    let level = this.levels.get(y);
    if (!level) this.levels.set(y, level = []);
    let pieces: readonly ConvexDistrictPatch[] = [polygon];
    for (const face of level) {
      const box = face.bounds;
      if (bounds.maxX <= box.minX || bounds.minX >= box.maxX || bounds.maxZ <= box.minZ || bounds.minZ >= box.maxZ) continue;
      pieces = pieces.flatMap(piece => partitionDistrictPolygon(piece, face.polygon).outside);
      if (!pieces.length) return;
    }
    level.push({ polygon, bounds });
    if (pieces.length === 1 && pieces[0] === polygon) {
      indices.push(a, b, c);
      return;
    }
    for (const piece of pieces) {
      const base = vertices.length / 3;
      for (const { x, z } of piece) {
        this.cuts.push({ x, y, z });
        vertices.push(x, y, z);
        this.uv?.push(0,0);
        colors.push(colors[3 * a], colors[3 * a + 1], colors[3 * a + 2]);
      }
      for (let i = 2; i < piece.length; i++) indices.push(base, base + i, base + i - 1);
    }
  }
}
