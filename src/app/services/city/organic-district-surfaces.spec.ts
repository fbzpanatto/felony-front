import type { DistrictBounds, DistrictPoint } from '../../models/organic-district-geometry';
import type { DistrictSurface } from '../../models/organic-district-surfaces';
import { organicSurfaceGeometry, organicSurfaceGeometrySteps, type Paint, type SurfaceLift } from './organic-district-surfaces';

const CELL: DistrictBounds = { minX: 0, maxX: 80, minZ: 0, maxZ: 60 };
const ORIGIN: DistrictPoint = { x: 0, z: 0 };
const BOX: DistrictBounds = { minX: 11, maxX: 33, minZ: 5, maxZ: 47 };
const KEY_SCALE = 1e4;

const triangle = (id: string, a: DistrictPoint, b: DistrictPoint, c: DistrictPoint): DistrictSurface => ({
  id, kind: 'road', finish: 'asphalt', y: 0, points: [a, b, c], bounds: { minX: Math.min(a.x, b.x, c.x), maxX: Math.max(a.x, b.x, c.x), minZ: Math.min(a.z, b.z, c.z), maxZ: Math.max(a.z, b.z, c.z) },
});

const SURFACES: readonly DistrictSurface[] = [
  triangle('strip-a', { x: 5, z: 10 }, { x: 70, z: 10 }, { x: 70, z: 40 }),
  triangle('strip-b', { x: 5, z: 10 }, { x: 70, z: 40 }, { x: 5, z: 40 }),
  triangle('far', { x: 2, z: 52 }, { x: 40, z: 52 }, { x: 20, z: 58 }),
];
const PAINT: readonly Paint[] = [{ material: 'pilotPaintWhite', points: [{ x: 8, z: 24.9 }, { x: 60, z: 24.9 }, { x: 60, z: 25.1 }, { x: 8, z: 25.1 }] }];
const LIFT: SurfaceLift = { box: BOX, at: (x, z) => (x < BOX.minX || x > BOX.maxX || z < BOX.minZ || z > BOX.maxZ ? 0 : 0.4 * (1 - Math.cos(Math.PI * (x - BOX.minX) / (BOX.maxX - BOX.minX)))) };

function triangles(positions: ArrayLike<number>, index: ArrayLike<number>): number[][] {
  return Array.from({ length: index.length / 3 }, (_, k) => [0, 1, 2].map(n => index[k * 3 + n]!));
}

function area(positions: ArrayLike<number>, tri: readonly number[]): number {
  const [a, b, c] = tri.map(i => [positions[i * 3]!, positions[i * 3 + 2]!]);
  return Math.abs((b![0]! - a![0]!) * (c![1]! - a![1]!) - (c![0]! - a![0]!) * (b![1]! - a![1]!)) / 2;
}

function heightAt(geo: import('three').BufferGeometry, x: number, z: number): number | null {
  const p = geo.getAttribute('position').array, index = geo.getIndex()!.array;
  for (const [i0, i1, i2] of triangles(p, index) as [number, number, number][]) {
    const [ax, az, bx, bz, cx, cz] = [p[i0 * 3]!, p[i0 * 3 + 2]!, p[i1 * 3]!, p[i1 * 3 + 2]!, p[i2 * 3]!, p[i2 * 3 + 2]!];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
    if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) return u * p[i0 * 3 + 1]! + v * p[i1 * 3 + 1]! + w * p[i2 * 3 + 1]!;
  }
  return null;
}

describe('ground seams', () => {
  it('pauses between ground, seams and paint without changing the output buffers', () => {
    const steps = organicSurfaceGeometrySteps(SURFACES, [], PAINT, CELL, ORIGIN);
    let result = steps.next();
    let pauses = 0;
    while (!result.done) {
      pauses++;
      result = steps.next();
    }
    expect(pauses).toBeGreaterThanOrEqual(4);
    const expected = organicSurfaceGeometry(SURFACES, [], PAINT, CELL, ORIGIN);
    expect([...result.value.keys()]).toEqual([...expected.keys()]);
    for (const [key, geo] of result.value) {
      const original = expected.get(key)!;
      expect(geo.index!.array).toEqual(original.index!.array);
      for (const name of ['position', 'normal', 'uv']) {
        expect(geo.getAttribute(name).array).toEqual(original.getAttribute(name).array);
      }
      geo.dispose();
      original.dispose();
    }
  });

  it('keeps the same stripe gradient across clipped cells', () => {
    const stripe = [{ x: 2, z: 4 }, { x: 22, z: 4 }, { x: 22, z: 4.4 }, { x: 2, z: 4.4 }] as const;
    const paint: Paint = { material: 'pilotPaintLane', points: stripe, stripe };
    for (const cell of [{ ...CELL, maxZ: 4.1 }, { ...CELL, minZ: 4.1 }]) {
      const geo = organicSurfaceGeometry([], [], [paint], cell, ORIGIN).get(paint.material)!;
      const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
      expect(geo.index!.count).toBe(6);
      for (let i = 0; i < pos.count; i++) expect(uv.getX(i)).toBeCloseTo((pos.getZ(i) - 4) / 0.4, 5);
    }
  });

  it('matches a grass vertex on a slanted road edge only at the same elevation', () => {
    const a = { x: 1, z: 1 }, b = { x: 21, z: 11 }, m = { x: 11, z: 6 };
    const road = triangle('road', a, b, { x: 1, z: 21 });
    const grass: DistrictSurface = { ...triangle('grass', b, m, { x: 21, z: 1 }), kind: 'base', finish: 'grass' };
    const mesh = (y: number) => organicSurfaceGeometry([road, { ...grass, y }], [], [], CELL, ORIGIN).get('pilotAsphaltTile')!;
    expect(mesh(0.2).index!.count).toBe(3);
    const geo = mesh(0), pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
    const faces = triangles(pos.array, geo.index!.array);
    expect(faces.length).toBe(2);
    expect(faces.reduce((sum, face) => sum + area(pos.array, face), 0)).toBeCloseTo(200, 6);
    const vertex = (x: number) => Array.from({ length: pos.count }, (_, i) => i).find(i => pos.getX(i) === x)!;
    expect(pos.getZ(vertex(m.x))).toBe(m.z);
    expect(uv.getX(vertex(m.x))).toBeCloseTo((uv.getX(vertex(a.x)) + uv.getX(vertex(b.x))) / 2, 5);
  });
});

describe('organicSurfaceGeometry with a lift', () => {
  const lifted = organicSurfaceGeometry(SURFACES, [], PAINT, CELL, ORIGIN, LIFT);
  const flat = organicSurfaceGeometry(SURFACES, [], PAINT, CELL, ORIGIN);

  it('covers exactly the same area as the flat surface', () => {
    const total = (map: ReadonlyMap<string, import('three').BufferGeometry>, material: string): number => {
      const geo = map.get(material)!;
      return triangles(geo.getAttribute('position').array, geo.getIndex()!.array).reduce((sum, tri) => sum + area(geo.getAttribute('position').array, tri), 0);
    };
    for (const material of ['pilotAsphaltTile', 'pilotPaintWhite']) expect(total(lifted, material)).toBeCloseTo(total(flat, material), 4);
  });

  it('gives every shared vertex one height equal to the lift and leaves the outside untouched', () => {
    const geo = lifted.get('pilotAsphaltTile')!;
    const p = geo.getAttribute('position').array;
    const heights = new Map<string, number>();
    let raised = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
      expect(Math.abs(y - LIFT.at(x, z))).withContext(`vertex ${x},${z}`).toBeLessThan(1e-5);
      const key = `${Math.round(x * KEY_SCALE)},${Math.round(z * KEY_SCALE)}`;
      expect(Math.abs((heights.get(key) ?? y) - y)).withContext(`crack at ${key}`).toBeLessThan(1e-5);
      heights.set(key, y);
      if (y > 0.01) raised++;
    }
    expect(raised).toBeGreaterThan(20);
    expect(geo.getAttribute('position').count).toBeGreaterThan(flat.get('pilotAsphaltTile')!.getAttribute('position').count);
  });

  it('reuses height samples within a build and resamples a rebuilt chunk', () => {
    const probes = new Set<string>();
    let repeated = false;
    let multiplier = 1;
    const lift: SurfaceLift = { box: BOX, at: (x, z) => {
      const key = `${x},${z}`;
      repeated ||= probes.has(key);
      probes.add(key);
      return LIFT.at(x, z) * multiplier;
    } };
    const first = organicSurfaceGeometry(SURFACES, [], PAINT, CELL, ORIGIN, lift);
    expect(repeated).toBeFalse();
    probes.clear();
    multiplier = 2;
    const second = organicSurfaceGeometry(SURFACES, [], PAINT, CELL, ORIGIN, lift);
    const before = heightAt(first.get('pilotAsphaltTile')!, 22, 20)!;
    const after = heightAt(second.get('pilotAsphaltTile')!, 22, 20)!;
    expect(before).toBeGreaterThan(0);
    expect(after).toBeCloseTo(before * 2, 5);
    expect(repeated).toBeFalse();
  });

  it('keeps the rendered surface between grid vertices within 1.5 cm of the lift', () => {
    const geo = lifted.get('pilotAsphaltTile')!;
    let checked = 0;
    for (let x = BOX.minX + 1; x <= BOX.maxX - 2.5; x += 0.37) {
      for (let z = 12; z <= 38; z += 0.41) {
        const y = heightAt(geo, x, z);
        if (y === null) continue;
        checked++;
        expect(Math.abs(y - LIFT.at(x, z))).withContext(`at ${x.toFixed(2)},${z.toFixed(2)}`).toBeLessThan(0.015);
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('bends a one-quad strip: the paint follows the lift above the surface', () => {
    const p = lifted.get('pilotPaintWhite')!.getAttribute('position').array;
    let highest = 0;
    for (let i = 0; i < p.length; i += 3) {
      expect(p[i + 1]! - LIFT.at(p[i]!, p[i + 2]!)).toBeCloseTo(0.012, 5);
      highest = Math.max(highest, p[i + 1]!);
    }
    expect(highest).toBeGreaterThan(0.3);
  });
});
