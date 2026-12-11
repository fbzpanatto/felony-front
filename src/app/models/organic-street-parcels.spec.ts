import { materializeOrganicDistrictNative, measureOrganicDistrictNative } from '../services/city/organic-district-native';
import { MURAL_ART } from '../services/graphics/mural-art';
import type { NativeParcelAsset, NativeParcelMeasure } from './organic-district-parcels';
import { generateStreetNetwork, type StreetNetwork } from './organic-street-network';
import { buildStreetGeometry, type StreetGeometry } from './organic-street-geometry';
import { buildStreetParcels, EDGE_CM, runPoints, validateStreetParcels, type StreetParcels } from './organic-street-parcels';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const SWEEP_SEEDS = [
  '0123456789abcdef0123456789abcdef', 'fedcba9876543210fedcba9876543210', 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  '9e3779b19e3779b19e3779b19e3779b1', '3c6ef3623c6ef3623c6ef3623c6ef362', 'daa66d13daa66d13daa66d13daa66d13',
  'b54cda26b54cda26b54cda26b54cda26', '6a99b44c6a99b44c6a99b44c6a99b44c', 'f1bbcd88f1bbcd88f1bbcd88f1bbcd88',
  '8a8042be8a8042be8a8042be8a8042be',
];
const ALL_SEEDS = [...MAIN_SEEDS, ...SWEEP_SEEDS];

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

const networks = new Map<string, StreetNetwork>();
const geometries = new Map<string, StreetGeometry>();
const parcelsBySeed = new Map<string, StreetParcels>();
const assets = new Map<string, NativeParcelAsset | null>();

const measure: NativeParcelMeasure = (use, seed) => {
  const key = `${use}/${seed}`;
  if (!assets.has(key)) assets.set(key, measureOrganicDistrictNative(use, seed));
  return assets.get(key)!;
};

function network(seed: string): StreetNetwork {
  const cached = networks.get(seed);
  if (cached) return cached;
  const result = generateStreetNetwork(seed);
  if (result.status !== 'ok') throw new Error(`${seed}: ${JSON.stringify(result)}`);
  networks.set(seed, result.network);
  return result.network;
}

function geometryOf(net: StreetNetwork): StreetGeometry {
  const cached = geometries.get(net.seed);
  if (cached) return cached;
  const result = buildStreetGeometry(net);
  if ('status' in result) throw new Error(`${net.seed}: ${result.reason}`);
  geometries.set(net.seed, result);
  return result;
}

function parcelsOf(seed: string): StreetParcels {
  const cached = parcelsBySeed.get(seed);
  if (cached) return cached;
  const net = network(seed);
  const result = buildStreetParcels(net, geometryOf(net), measure);
  parcelsBySeed.set(seed, result);
  return result;
}

function clone(parcels: StreetParcels): Mutable<StreetParcels> {
  return JSON.parse(JSON.stringify(parcels)) as Mutable<StreetParcels>;
}

function frozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(frozen);
}

function kinds(seed: string, parcels: Mutable<StreetParcels>): string[] {
  const net = network(seed);
  return validateStreetParcels(net, geometryOf(net), parcels as unknown as StreetParcels).map(violation => violation.kind);
}

function segmentDistance(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + dx * f), p.z - (a.z + dz * f));
}

const MAIN = MAIN_SEEDS[0]!;

describe('organic street parcels', () => {
  it('builds clean parcels for every seed', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed), parcels = parcelsOf(seed);
      expect(validateStreetParcels(net, geometryOf(net), parcels)).withContext(seed).toEqual([]);
      expect(parcels.openSpaces.length).withContext(seed).toBe(geometryOf(net).faces.length);
      expect(parcels.placements.every(placement => placement.use === 'residential' || placement.use === 'retail')).withContext(seed).toBeTrue();
    }
    expect(ALL_SEEDS.some(seed => parcelsOf(seed).openSpaces.some(space => space.kind === 'park'))).toBeTrue();
  });

  it('places lots on every main seed', () => {
    for (const seed of MAIN_SEEDS) {
      const parcels = parcelsOf(seed);
      expect(parcels.lots.length).withContext(seed).toBeGreaterThan(0);
      expect(parcels.placements.length).withContext(seed).toBe(parcels.lots.length);
      expect(parcels.colliders.length).withContext(seed).toBe(parcels.lots.length);
    }
  });

  it('keeps full-height lots available but less frequent than low lots downtown', () => {
    let full = 0, low = 0;
    for (const seed of MAIN_SEEDS) {
      const net = network(seed);
      const { placements } = buildStreetParcels(net, geometryOf(net), measure, [], () => ({ zone: 'downtown', styleSlot: 0 }));
      full += placements.filter(p => p.use.endsWith('/full')).length;
      low += placements.filter(p => p.use.endsWith('/low')).length;
    }
    expect(full).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(2 * full);
  });

  it('keeps buildings of each artwork kind at least one kilometre apart across independently generated tiles', () => {
    const net = network(MAIN), geometry = geometryOf(net);
    const offsets = [[0, 0], [-144000, 0], [0, 36000], [144000, 0], [-48000, 0], [0, -144000]] as const;
    const placements = offsets.flatMap(([dx, dz]) => {
      const faces = geometry.faces.map(face => ({
        ...face, outer: face.outer.map(p => ({ x: p.x + dx, z: p.z + dz })),
      }));
      const parcels = buildStreetParcels(net, { ...geometry, faces }, measure, [], () => ({ zone: 'commercial', styleSlot: 0 }));
      return parcels.placements;
    });
    for (const pattern of [/[/-]cinema\//, /\/mural(Left|Right)$/]) {
      const buildings = placements.filter(p => pattern.test(p.recipeId) || pattern.test(p.use));
      expect(buildings.length).withContext(String(pattern)).toBeGreaterThan(1);
      for (const [i, a] of buildings.entries()) for (const b of buildings.slice(i + 1)) {
        const gap = Math.hypot(a.xCm - b.xCm, a.zCm - b.zCm) -
          Math.hypot(a.halfWidthCm, a.halfDepthCm) - Math.hypot(b.halfWidthCm, b.halfDepthCm);
        expect(gap).withContext(String(pattern)).toBeGreaterThanOrEqual(100_000);
      }
    }
  });

  it('places open garden approaches and camera-facing murals among ordinary commercial frontages', () => {
    for (const seed of MAIN_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      const parcels = buildStreetParcels(net, geometry, measure, [], () => ({ zone: 'commercial', styleSlot: 0 }));
      expect(validateStreetParcels(net, geometry, parcels)).withContext(seed).toEqual([]);
      const gardens = parcels.placements.filter(placement => placement.use.endsWith('/garden'));
      const murals = parcels.placements.filter(placement => /\/mural(Left|Right)$/.test(placement.use));
      expect(gardens.length).withContext(seed).toBeGreaterThan(0);
      expect(murals.length).withContext(seed).toBeGreaterThan(0);
      expect(gardens.length + murals.length).withContext(seed).toBeLessThan(parcels.placements.length);
      for (const placement of gardens) {
        const native = materializeOrganicDistrictNative(placement.use, placement.seed, { x: 0, y: 0, z: 0, yaw: 0 })!;
        const grass = native.parts.filter(part => part.key === 'pilotGrass');
        expect(grass.length).toBe(2);
        for (const part of grass) {
          const lawnCenterZ = part.matrix.elements[14];
          expect(native.colliders.every(collider => collider.maxZ < lawnCenterZ)).withContext(placement.id).toBeTrue();
        }
      }
      for (const placement of murals) {
        const native = materializeOrganicDistrictNative(placement.use, placement.seed, { x: 0, y: 0, z: 0, yaw: placement.yaw })!;
        const art = native.parts.filter(part => part.key === MURAL_ART);
        expect(art.length).withContext(placement.id).toBe(1);
        expect(art[0]!.matrix.elements[8] + art[0]!.matrix.elements[10]).withContext(placement.id).toBeGreaterThan(0);
      }
    }
  });

  it('is deterministic and frozen', () => {
    for (const seed of MAIN_SEEDS) {
      const net = network(seed);
      const again = buildStreetParcels(net, geometryOf(net), measure);
      expect(JSON.stringify(again)).withContext(seed).toBe(JSON.stringify(parcelsOf(seed)));
      expect(frozen(again)).withContext(seed).toBeTrue();
    }
  });

  it('follows the face edge with the lot front when land use is given', () => {
    for (const seed of MAIN_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      const parcels = buildStreetParcels(net, geometry, measure, [], () => ({ zone: 'residential', styleSlot: 0 }));
      expect(validateStreetParcels(net, geometry, parcels)).withContext(seed).toEqual([]);
      const shaped = parcels.lots.filter(lot => lot.outer.length > 4);
      expect(shaped.length).withContext(seed).toBeGreaterThan(0);
      for (const lot of shaped) {
        const face = geometry.faces.find(f => f.id === lot.faceId)!;
        for (const p of lot.outer.slice(2)) {
          const near = Math.min(...face.outer.map((a, i) => segmentDistance(p, a, face.outer[(i + 1) % face.outer.length]!)));
          expect(near).withContext(lot.id).toBeLessThanOrEqual(EDGE_CM + 1);
        }
      }
    }
  });

  it('leaves passages between successive buildings on straight residential frontages', () => {
    let passages = 0;
    for (const seed of MAIN_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      const parcels = buildStreetParcels(net, geometry, measure, [], () => ({ zone: 'residential', styleSlot: 0 }));
      const lots = new Map(parcels.lots.map(lot => [lot.id, lot]));
      for (const [i, a] of parcels.placements.entries()) {
        const b = parcels.placements[i + 1];
        if (!b || a.yaw !== b.yaw || a.recipeId.includes('/row-') || a.lotId.endsWith(':c')) continue;
        const first = lots.get(a.lotId)!, second = lots.get(b.lotId)!;
        if (first.faceId !== second.faceId || first.runIndex !== second.runIndex) continue;
        const along = Math.abs((b.xCm - a.xCm) * Math.cos(a.yaw) - (b.zCm - a.zCm) * Math.sin(a.yaw));
        expect(along - a.halfWidthCm - b.halfWidthCm).withContext(a.id).toBeGreaterThanOrEqual(348);
        passages++;
      }
    }
    expect(passages).toBeGreaterThan(0);
  });

  it('places detached yard houses on residential and suburb runs only', () => {
    for (const zone of ['residential', 'suburb', 'commercial'] as const) {
      let yards = 0;
      for (const seed of MAIN_SEEDS) {
        const net = network(seed), geometry = geometryOf(net);
        const parcels = buildStreetParcels(net, geometry, measure, [], () => ({ zone, styleSlot: 0 }));
        expect(validateStreetParcels(net, geometry, parcels)).withContext(`${zone} ${seed}`).toEqual([]);
        yards += parcels.placements.filter(placement => placement.recipeId.includes('/yard-')).length;
      }
      if (zone === 'commercial') expect(yards).withContext(zone).toBe(0);
      else expect(yards).withContext(zone).toBeGreaterThan(0);
    }
  });

  it('shapes corner lots to the curb when land use is residential or commercial', () => {
    let houses = 0;
    for (const zone of ['residential', 'commercial'] as const) {
      for (const seed of MAIN_SEEDS) {
        const net = network(seed), geometry = geometryOf(net), context = `${zone} ${seed}`;
        const parcels = buildStreetParcels(net, geometry, measure, [], () => ({ zone, styleSlot: 0 }));
        expect(validateStreetParcels(net, geometry, parcels)).withContext(context).toEqual([]);
        const corners = parcels.lots.filter(lot => lot.id.endsWith(':c'));
        expect(corners.length).withContext(context).toBeGreaterThan(0);
        for (const lot of corners) {
          const house = parcels.placements.find(placement => placement.lotId === lot.id)!;
          if (house.zone === 'residential') {
            expect(house.use).withContext(lot.id).toMatch(/\/corner-\d+$/);
            houses++;
          }
          const face = geometry.faces.find(f => f.id === lot.faceId)!;
          const near = (p: { x: number; z: number }, ring: readonly { x: number; z: number }[]): number =>
            Math.min(...ring.map((a, i) => segmentDistance(p, a, ring[(i + 1) % ring.length]!)));
          const front = lot.outer.slice(2);
          for (const p of front) expect(near(p, face.outer)).withContext(lot.id).toBeLessThanOrEqual(EDGE_CM + 1);
          const turns = face.runs.filter(run => run.source.kind === 'corner').map(run => runPoints(face.outer, run));
          expect(front.some(p => turns.some(points => points.length > 1 && Math.min(...points.slice(1).map((b, i) => segmentDistance(p, points[i]!, b))) <= EDGE_CM + 1)))
            .withContext(lot.id).toBeTrue();
        }
      }
    }
    expect(houses).toBeGreaterThan(0);
  });

  it('leaves corner lots out without land use', () => {
    for (const seed of MAIN_SEEDS) expect(parcelsOf(seed).lots.some(lot => lot.id.endsWith(':c'))).withContext(seed).toBeFalse();
  });

  it('turns every face into a park when no kit fits', () => {
    const net = network(MAIN), geometry = geometryOf(net);
    const empty = buildStreetParcels(net, geometry, () => null);
    expect(empty.lots.length).toBe(0);
    expect(empty.openSpaces.every(space => space.kind === 'park' && space.holes.length === 0)).toBeTrue();
    expect(validateStreetParcels(net, geometry, empty)).toEqual([]);
  });

  it('reports a bowtie lot', () => {
    const copy = clone(parcelsOf(MAIN));
    const outer = copy.lots[0]!.outer;
    [outer[0], outer[1]] = [outer[1]!, outer[0]!];
    expect(kinds(MAIN, copy)).toContain('lot-not-simple');
  });

  it('reports a lot outside its face', () => {
    const copy = clone(parcelsOf(MAIN));
    for (const p of copy.lots[0]!.outer) p.x += 100000;
    expect(kinds(MAIN, copy)).toContain('lot-outside-face');
  });

  it('reports overlapping lots', () => {
    const copy = clone(parcelsOf(MAIN));
    const lot = copy.lots[0]!;
    copy.lots.push({ ...lot, id: `${lot.id}-copy`, outer: lot.outer.map(p => ({ x: p.x + 30, z: p.z })) });
    expect(kinds(MAIN, copy)).toContain('lot-overlap');
  });

  it('reports a missing hole', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.openSpaces.find(space => space.holes.length > 0)!.holes.pop();
    expect(kinds(MAIN, copy)).toContain('coverage-mismatch');
  });

  it('reports a footprint wider than its lot', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.placements[0]!.halfWidthCm += 500;
    expect(kinds(MAIN, copy)).toContain('footprint-outside-lot');
  });

  it('reports a collider that drifts from its placement', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.colliders[0]!.yaw += 0.1;
    expect(kinds(MAIN, copy)).toContain('obb-mismatch');
  });

  it('reports overlapping colliders', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.colliders[1]!.center = { ...copy.colliders[0]!.center };
    expect(kinds(MAIN, copy)).toContain('obb-overlap');
  });

  it('reports a collider on the carriageway', () => {
    const copy = clone(parcelsOf(MAIN));
    const strip = geometryOf(network(MAIN)).surfaces.find(surface => surface.kind === 'carriageway')!;
    copy.colliders[0]!.center = { ...strip.outer[0]! };
    expect(kinds(MAIN, copy)).toContain('obb-road-overlap');
  });

  it('reports a lot with no frontage edge', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.lots[0]!.edgeId = 'missing';
    expect(kinds(MAIN, copy)).toContain('no-frontage');
  });

  it('reports a non-integer lot point', () => {
    const copy = clone(parcelsOf(MAIN));
    copy.lots[0]!.outer[0]!.x += 0.5;
    expect(kinds(MAIN, copy)).toContain('non-integer');
  });

  it('reports a lot below the minimum size', () => {
    const copy = clone(parcelsOf(MAIN));
    const lot = copy.lots[0]!, origin = lot.outer[0]!;
    lot.outer = lot.outer.map(p => ({ x: Math.round(origin.x + (p.x - origin.x) / 10), z: Math.round(origin.z + (p.z - origin.z) / 10) }));
    expect(kinds(MAIN, copy)).toContain('lot-too-small');
  });
});
