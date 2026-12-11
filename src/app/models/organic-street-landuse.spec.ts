import { measure } from '../services/city/street-world';
import type { StreetCity } from './organic-street-city';
import { parseStreetUse, streetLandUse, styleSlotAt, type StreetZone } from './organic-street-landuse';
import { STREET_HALF_EXTENT_CM, type StreetPointCm } from './organic-street-network';
import { planStreetPockets } from './organic-street-pockets';
import { strictlyInside } from './organic-street-parcels';
import { assembleStreetRegion, buildStreetTile, STREET_REGION_RADIUS, streetRegionCells, type StreetTile } from './organic-street-region';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';
const FRONT_SAMPLES = 9;

function distanceToRing(p: StreetPointCm, ring: readonly StreetPointCm[]): number {
  return Math.min(...ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const f = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
    return Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f);
  }));
}

describe('street land use', () => {
  const tiles: StreetTile[] = [];
  let city: StreetCity;

  beforeAll(() => {
    for (const { i, j } of streetRegionCells(STREET_REGION_RADIUS)) {
      const built = buildStreetTile(WORLD, i, j);
      if ('status' in built) throw new Error(`tile ${i},${j}: ${built.reason}`);
      tiles.push(built);
    }
    const region = assembleStreetRegion(WORLD, tiles, measure);
    if ('status' in region) throw new Error(region.reason);
    city = region.city;
  }, 120000);

  it('is deterministic and ignores which other tiles are loaded', () => {
    const all = streetLandUse(WORLD, tiles), again = streetLandUse(WORLD, tiles);
    const centre = tiles.find(tile => tile.i === 0 && tile.j === 0)!;
    const alone = streetLandUse(WORLD, [centre]);
    for (let x = -22000; x <= 22000; x += 1700) {
      for (let z = -16000; z <= 16000; z += 1300) {
        expect(again({ x, z })).toEqual(all({ x, z }));
        expect(alone({ x, z })).toEqual(all({ x, z }));
      }
    }
  });

  it('gives neighbouring tiles different style slots', () => {
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    const here = styleSlotAt(WORLD, { x: 0, z: 0 });
    expect(styleSlotAt(WORLD, { x: 2 * hx, z: 0 })).not.toBe(here);
    expect(styleSlotAt(WORLD, { x: 0, z: 2 * hz })).not.toBe(here);
  });

  it('stamps every placement with the zone and slot of its frontage', () => {
    const landUse = streetLandUse(WORLD, tiles);
    const lots = new Map(city.parcels.lots.map(lot => [lot.id, lot]));
    const zones = new Set<StreetZone>();
    for (const placement of city.parcels.placements) {
      const parsed = parseStreetUse(placement.use);
      expect(parsed).withContext(placement.id).not.toBeNull();
      expect(parsed!.zone).withContext(placement.id).toBe(placement.zone);
      expect(parsed!.slot).withContext(placement.id).toBe(placement.styleSlot);
      const [a, b] = lots.get(placement.lotId)!.outer;
      const found = Array.from({ length: FRONT_SAMPLES }, (_, k): StreetPointCm => ({ x: a!.x + (b!.x - a!.x) * k / (FRONT_SAMPLES - 1), z: a!.z + (b!.z - a!.z) * k / (FRONT_SAMPLES - 1) }))
        .concat(lots.get(placement.lotId)!.outer, [{ x: placement.xCm, z: placement.zCm }])
        .map(p => landUse(p));
      expect(found.some(use => use.styleSlot === placement.styleSlot)).withContext(placement.id).toBeTrue();
      expect(found.some(use => use.zone === placement.zone || placement.zone === 'commercial' || placement.zone === 'civic')).withContext(placement.id).toBeTrue();
      zones.add(placement.zone);
    }
    expect(zones.size).toBeGreaterThanOrEqual(3);
  });

  it('turns whole block faces into squares with no lots and straight gates on the frontage', () => {
    const { pockets, parcels, geometry } = city;
    expect(pockets.length).toBeGreaterThan(0);
    const faces = new Map(geometry.faces.map(face => [face.id, face]));
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    for (const pocket of pockets) {
      const face = faces.get(pocket.faceId)!;
      expect(parcels.lots.filter(lot => lot.faceId === pocket.faceId).length).withContext(pocket.id).toBe(0);
      expect(parcels.openSpaces.find(space => space.faceId === pocket.faceId)).withContext(pocket.id).toEqual(jasmine.objectContaining({ kind: 'park', holes: [] }));
      expect([pocket.hub.x, pocket.hub.z, pocket.roll, ...pocket.gates.flatMap(gate => [gate.x, gate.z])].every(Number.isInteger)).withContext(pocket.id).toBeTrue();
      expect(strictlyInside([{ x: pocket.hub.x - 450, z: pocket.hub.z - 450 }, { x: pocket.hub.x + 450, z: pocket.hub.z - 450 }, { x: pocket.hub.x + 450, z: pocket.hub.z + 450 }, { x: pocket.hub.x - 450, z: pocket.hub.z + 450 }], face.outer)).withContext(pocket.id).toBeTrue();
      expect(pocket.gates.length).withContext(pocket.id).toBeGreaterThan(0);
      for (const gate of pocket.gates) expect(distanceToRing(gate, face.outer)).withContext(pocket.id).toBeLessThanOrEqual(2);
    }
    for (const tile of tiles) {
      const own = pockets.filter(({ hub }) => Math.abs(hub.x - tile.i * 2 * hx) <= hx && Math.abs(hub.z - tile.j * 2 * hz) <= hz);
      expect(own.length).toBeLessThanOrEqual(2);
    }
  });

  it('plans squares deterministically, window-independent, and rolls them from the world seed', () => {
    const landUse = streetLandUse(WORLD, tiles);
    const again = planStreetPockets(WORLD, tiles, city.network, city.geometry, city.parcels, city.landmarks, landUse);
    expect(again.pockets).toEqual(city.pockets);
    expect(again.parcels).toEqual(city.parcels);
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    for (const tile of tiles) {
      const alone = planStreetPockets(WORLD, [tile], city.network, city.geometry, city.parcels, city.landmarks, landUse).pockets;
      expect(alone).toEqual(city.pockets.filter(({ hub }) => Math.abs(hub.x - tile.i * 2 * hx) <= hx && Math.abs(hub.z - tile.j * 2 * hz) <= hz));
    }
    const other = planStreetPockets('another-world', tiles, city.network, city.geometry, city.parcels, city.landmarks, landUse).pockets;
    const shared = other.filter(pocket => city.pockets.some(mine => mine.id === pocket.id));
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.some(pocket => pocket.roll !== city.pockets.find(mine => mine.id === pocket.id)!.roll)).toBeTrue();
  });
});
