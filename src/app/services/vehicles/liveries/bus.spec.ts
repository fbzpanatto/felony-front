import type { MeshStandardMaterial } from 'three';
import { BUS_LIVERY_COLORS } from '../../../models/vehicle-liveries';
import { busLiveryMaterial } from './bus';

describe('busLiveryMaterial', () => {
  it('creates each requested livery once and keeps the existing ID mapping', () => {
    const cache: MeshStandardMaterial[] = [];
    const parodyId = BUS_LIVERY_COLORS.length - 1;
    expect(busLiveryMaterial(-1, cache)).toBeUndefined();

    const parody = busLiveryMaterial(parodyId, cache);
    expect((parody?.map?.image as HTMLCanvasElement | undefined)?.width).toBe(512);
    expect(busLiveryMaterial(parodyId, cache)).toBe(parody);
    expect(cache.filter(Boolean)).toEqual([parody!]);

    const original = busLiveryMaterial(6, cache);
    expect((original?.map?.image as HTMLCanvasElement | undefined)?.width).toBe(1024);
    expect(busLiveryMaterial(6, cache)).toBe(original);
    expect(cache.filter(Boolean)).toEqual([original!, parody!]);
    expect(cache[0]).toBeUndefined();
  });
});
