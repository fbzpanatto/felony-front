import { measureOrganicDistrictNative } from '../services/city/organic-district-native';
import { districtCellsFor } from './organic-district-geometry';
import type { NativeParcelAsset, NativeParcelMeasure } from './organic-district-parcels';
import { buildStreetCity, sliceStreetParcels, streetParcelReferences, type StreetCity } from './organic-street-city';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];

const assets = new Map<string, NativeParcelAsset | null>();
const measure: NativeParcelMeasure = (use, seed) => {
  const key = `${use}/${seed}`;
  if (!assets.has(key)) assets.set(key, measureOrganicDistrictNative(use, seed));
  return assets.get(key)!;
};

const cities = new Map<string, StreetCity>();
function cityOf(seed: string): StreetCity {
  const cached = cities.get(seed);
  if (cached) return cached;
  const result = buildStreetCity(seed, measure);
  if ('status' in result) throw new Error(`${seed}: ${result.reason}`);
  cities.set(seed, result);
  return result;
}

function framedCells(city: StreetCity) {
  const { x, z } = city.network.halfExtentCm;
  return districtCellsFor({ minX: -x / 100, maxX: x / 100, minZ: -z / 100, maxZ: z / 100 });
}

describe('organic street city', () => {
  for (const seed of MAIN_SEEDS) {
    it(`builds a clean city for ${seed}`, () => {
      const city = cityOf(seed);
      expect(city.parcels.placements.length).toBeGreaterThan(0);
      expect(city.network.seed).toBe(seed);
    });

    it(`partitions placements by owner and references every crossing cell for ${seed}`, () => {
      const city = cityOf(seed);
      const owned = new Map<string, number>();
      const seen = new Set<string>();
      const index = new Map<string, ReturnType<typeof sliceStreetParcels>['references']>();
      for (const { cell, ...ref } of streetParcelReferences(city.parcels)) {
        const key = `${cell.i},${cell.j}`;
        const refs = index.get(key) ?? [];
        refs.push(ref);
        index.set(key, refs);
      }
      for (const cell of framedCells(city)) {
        const { references } = sliceStreetParcels(city.parcels, cell);
        expect(index.get(`${cell.i},${cell.j}`) ?? []).toEqual(references);
        for (const ref of references) {
          if (ref.owned) owned.set(ref.id, (owned.get(ref.id) ?? 0) + 1);
          else seen.add(ref.id);
          expect(ref.owned).toBe(ref.owner.i === cell.i && ref.owner.j === cell.j);
        }
      }
      expect([...owned.keys()].sort()).toEqual(city.parcels.placements.map(placement => placement.id).sort());
      expect([...owned.values()].every(count => count === 1)).toBeTrue();
      expect([...seen].every(id => owned.has(id))).toBeTrue();
    });
  }

  it('rejects cells outside the safe range', () => {
    const { parcels } = cityOf(MAIN_SEEDS[0]);
    expect(() => sliceStreetParcels(parcels, { i: Number.NaN, j: 0 })).toThrowError(RangeError);
    expect(() => sliceStreetParcels(parcels, { i: 0, j: 1.5 })).toThrowError(RangeError);
    expect(() => sliceStreetParcels(parcels, { i: Number.MAX_SAFE_INTEGER, j: 0 })).toThrowError(RangeError);
  });

  it('normalises negative zero cells', () => {
    const { parcels } = cityOf(MAIN_SEEDS[0]);
    expect(Object.is(sliceStreetParcels(parcels, { i: -0, j: -0 }).cell.i, 0)).toBeTrue();
  });
});
