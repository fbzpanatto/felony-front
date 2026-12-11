import { measure } from '../services/city/street-world';
import type { StreetCity } from './organic-street-city';
import { landmarkRing } from './organic-street-density';
import { LANDMARK_STREET_REACH_CM, planStreetLandmarks } from './organic-street-landmarks';
import { parseStreetUse, streetLandUse } from './organic-street-landuse';
import { STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm } from './organic-street-network';
import { ringsTouch, strictlyInside } from './organic-street-parcels';
import { assembleStreetRegion, buildStreetTile, STREET_REGION_RADIUS, streetRegionCells, streetTileOrigin, type StreetTile } from './organic-street-region';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';
const CIVIC_REACH_CM = 6000;
const TOWER_TYPES = ['tower', 'setbackTower', 'office', 'hotel'];

describe('street landmarks and towers', () => {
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

  it('plans the same landmarks every time, whichever other tiles are asked for', () => {
    const landUse = streetLandUse(WORLD, tiles);
    expect(planStreetLandmarks(WORLD, tiles, city.network, city.geometry, landUse)).toEqual(city.landmarks);
    for (const tile of tiles) {
      expect(planStreetLandmarks(WORLD, [tile], city.network, city.geometry, landUse)).toEqual(city.landmarks.filter(landmark => landmark.ci === tile.i && landmark.cj === tile.j));
    }
  });

  it('puts each landmark square inside one block face of its tile, a few metres from a street', () => {
    expect(city.landmarks.length).toBeGreaterThan(0);
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    for (const landmark of city.landmarks) {
      const origin = streetTileOrigin(landmark.ci, landmark.cj), half = landmark.sizeCm / 2;
      expect(Math.abs(landmark.xCm - origin.x) + half).withContext(landmark.id).toBeLessThanOrEqual(hx);
      expect(Math.abs(landmark.zCm - origin.z) + half).withContext(landmark.id).toBeLessThanOrEqual(hz);
      const ring = landmarkRing(landmark);
      expect(city.geometry.faces.some(face => strictlyInside(ring, face.outer))).withContext(landmark.id).toBeTrue();
      const gaps = city.network.edges.flatMap(edge => {
        const b = streetHalfWidthsCm(edge.class).b;
        return streetEdgeSamples(city.network, edge, 200).map(p => Math.hypot(Math.max(landmark.xCm - half - p.x, 0, p.x - (landmark.xCm + half)), Math.max(landmark.zCm - half - p.z, 0, p.z - (landmark.zCm + half))) - b);
      });
      const nearest = Math.min(...gaps);
      expect(nearest).withContext(landmark.id).toBeGreaterThanOrEqual(300);
      expect(nearest).withContext(landmark.id).toBeLessThanOrEqual(LANDMARK_STREET_REACH_CM);
      expect(city.parcels.lots.some(lot => ringsTouch(ring, lot.outer))).withContext(landmark.id).toBeFalse();
      expect(city.pockets.some(pocket => ringsTouch(ring, city.geometry.faces.find(face => face.id === pocket.faceId)!.outer))).withContext(landmark.id).toBeFalse();
    }
  });

  it('makes lots civic only close to a landmark, and some of them are', () => {
    const rings = city.landmarks.map(landmarkRing);
    const lots = new Map(city.parcels.lots.map(lot => [lot.id, lot]));
    const civic = city.parcels.placements.filter(placement => placement.zone === 'civic');
    expect(civic.length).toBeGreaterThan(0);
    for (const placement of civic) {
      const [a] = lots.get(placement.lotId)!.outer;
      const near = rings.some(ring => {
        const xs = ring.map(p => p.x), zs = ring.map(p => p.z);
        return Math.hypot(Math.max(Math.min(...xs) - a!.x, 0, a!.x - Math.max(...xs)), Math.max(Math.min(...zs) - a!.z, 0, a!.z - Math.max(...zs))) < CIVIC_REACH_CM + 4000;
      });
      expect(near).withContext(placement.id).toBeTrue();
    }
  });

  it('keeps towers of ten floors or more in downtown only', () => {
    let towers = 0;
    for (const placement of city.parcels.placements) {
      const [, , , type, floors] = placement.recipeId.split('/');
      if (!TOWER_TYPES.includes(type ?? '') || Number(floors) < 10) continue;
      towers++;
      expect(parseStreetUse(placement.use)!.zone).withContext(placement.id).toBe('downtown');
      expect(parseStreetUse(placement.use)!.tier).withContext(placement.id).toBe('full');
    }
    expect(towers).toBeGreaterThan(0);
  });
});
