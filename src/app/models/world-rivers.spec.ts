import { STREET_HALF_EXTENT_CM } from './organic-street-network';
import { SPINE_BORDER_RANGE_CM, streetTileContract } from './organic-street-region';
import {
  inRiverBed, inRiverCorridor, inRiverWater, RIVER_CORRIDOR_HALF_CM, RIVER_MARGINAL_OFFSET_CM, RIVER_STEP_CM, RIVER_WATER_HALF_CM, riverBankOfRow,
  riverCentreZ, riverTileContract, worldRiver,
} from './world-rivers';

const SEEDS = ['deadbeefdeadbeefdeadbeefdeadbeef', '12345678901234567890123456789012', '00000000000000000000000000000000', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const { x: HX, z: HZ } = STREET_HALF_EXTENT_CM;

describe('world rivers', () => {
  it('is a pure function of the world seed', () => {
    for (const seed of SEEDS) {
      const first = worldRiver(seed);
      expect(JSON.stringify(worldRiver(seed))).toBe(JSON.stringify(first));
      expect(Number.isInteger(first.seamZCm) && first.points.every(p => Number.isInteger(p.x) && Number.isInteger(p.z))).toBeTrue();
    }
    expect(JSON.stringify(worldRiver(SEEDS[0]!).points)).not.toBe(JSON.stringify(worldRiver(SEEDS[1]!).points));
  });

  it('runs along a horizontal tile seam and both seams occur across seeds', () => {
    const seams = new Set(SEEDS.map(seed => worldRiver(seed).seamZCm));
    expect([...seams].sort((a, b) => a - b)).toEqual([-HZ, HZ]);
    for (const seed of SEEDS) {
      const { points, seamZCm } = worldRiver(seed);
      expect(points[0]!.x).toBeLessThanOrEqual(-4.5 * 2 * HX);
      expect(points[points.length - 1]!.x).toBeGreaterThanOrEqual(4.5 * 2 * HX);
      for (const [k, p] of points.entries()) {
        expect(p.x % RIVER_STEP_CM).toBe(0);
        expect(Math.abs(p.z - seamZCm)).toBeLessThanOrEqual(1000);
        if (k > 0) expect(p.x - points[k - 1]!.x).toBe(RIVER_STEP_CM);
      }
    }
  });

  it('keeps the whole corridor clear of the central arterials of both banks', () => {
    for (const seed of SEEDS) for (const j of [-1, 0, 1]) {
      const bank = riverBankOfRow(seed, j);
      if (bank === 0) continue;
      const centre = j * 2 * HZ;
      for (const { x, z } of worldRiver(seed).points) {
        const edge = z - bank * RIVER_CORRIDOR_HALF_CM;
        expect(Math.abs(edge - centre)).withContext(`${seed} row ${j} x ${x}`).toBeGreaterThan(SPINE_BORDER_RANGE_CM + 3000);
      }
    }
  });

  it('touches exactly the two rows beside the seam', () => {
    for (const seed of SEEDS) {
      const rows = [-3, -2, -1, 0, 1, 2, 3].filter(j => riverBankOfRow(seed, j) !== 0);
      expect(rows.length).toBe(2);
      expect(riverBankOfRow(seed, rows[0]!) + riverBankOfRow(seed, rows[1]!)).toBe(0);
    }
  });

  it('tells water, bed and corridor apart', () => {
    for (const seed of SEEDS) {
      const x = 12000, z = riverCentreZ(seed, x);
      expect(inRiverWater(seed, { x, z })).toBeTrue();
      expect(inRiverWater(seed, { x, z: z + RIVER_WATER_HALF_CM })).toBeFalse();
      expect(inRiverBed(seed, { x, z: z + RIVER_WATER_HALF_CM })).toBeTrue();
      expect(inRiverBed(seed, { x, z: z + RIVER_MARGINAL_OFFSET_CM })).toBeFalse();
      expect(inRiverCorridor(seed, { x, z: z - RIVER_MARGINAL_OFFSET_CM })).toBeTrue();
      expect(inRiverCorridor(seed, { x, z: z - RIVER_CORRIDOR_HALF_CM })).toBeFalse();
    }
  });

  it('reads the marginal crossing from the polyline alone, equal on both sides of a vertical seam', () => {
    for (const seed of SEEDS) for (const j of [-1, 0, 1]) {
      if (riverBankOfRow(seed, j) === 0) continue;
      for (let i = -4; i < 4; i++) {
        const a = riverTileContract(seed, i, j)!, b = riverTileContract(seed, i + 1, j)!;
        expect(a.marginal[a.marginal.length - 1]).toEqual({ x: HX, z: b.marginal[0]!.z });
        expect(b.marginal[0]!.x).toBe(-HX);
        expect(streetTileContract(seed, i, j).river).toEqual(a);
        expect(a.marginal.every(p => Number.isInteger(p.z))).toBeTrue();
      }
    }
  });

  it('leaves the river seam without local portals and the dry rows untouched', () => {
    for (const seed of SEEDS) {
      for (const j of [-1, 0, 1]) {
        const bank = riverBankOfRow(seed, j);
        const contract = streetTileContract(seed, 0, j);
        if (bank === 0) { expect(contract.river).toBeUndefined(); continue; }
        expect(bank === 1 ? contract.locals!.north : contract.locals!.south).toEqual([]);
        expect(bank === 1 ? contract.locals!.south : contract.locals!.north).not.toEqual([]);
      }
    }
  });
});
