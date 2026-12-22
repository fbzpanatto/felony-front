import * as THREE from 'three';
import { drain } from '../../city/street-pacer';
import type { TownPack, TownSpan } from '../campos-town/town-pack';
import { sinkUnderDecks } from './deck-ground';
import { carveTerrain } from './tunnel-cuttings';

describe('São Paulo tunnel terrain', () => {
  const cut = { x: 0, y: 0, z: 0, dx: 8, dy: 0, dz: 0, invLengthSq: 1/64, radius: 1, endRadius: 1 } as TownSpan;

  function fixture() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0,4,0, 8,4,0, 0,4,8, 8,4,8], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1], 2));
    geometry.setIndex([0,2,1, 1,2,3]);
    const clearance = jasmine.createSpy('clearance').and.returnValue(1);
    const ground = { clearance } as unknown as TownPack;
    return { geometry, clearance, ground };
  }

  /** Ground left of the 8 × 8 m patch, in m². */
  function area(geometry: THREE.BufferGeometry) {
    const { array } = geometry.index!, p = geometry.getAttribute('position');
    let sum = 0;
    for (let k = 0; k < array.length; k += 3) {
      const [a, b, c] = [array[k], array[k+1], array[k+2]];
      sum += Math.abs((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))) / 2;
    }
    return sum;
  }

  function advanceClock() {
    let now = 0;
    spyOn(performance, 'now').and.callFake(() => now += 3);
  }

  it('resumes at the same triangles and UVs without publishing partial buffers', () => {
    const { geometry, ground, clearance } = fixture();
    const index = geometry.index, position = geometry.getAttribute('position');
    advanceClock();
    let pauses = 0;
    for (const _ of carveTerrain(geometry, [cut], ground, () => 4)) {
      pauses++;
      expect(geometry.index).toBe(index);
      expect(geometry.getAttribute('position')).toBe(position);
    }
    expect(pauses).toBeGreaterThan(3);
    expect(clearance.calls.count()).toBeLessThan(1500);
    expect(geometry.getAttribute('position').count).toBe(754);
    expect(geometry.index!.count).toBe(1104);
    expect(Array.from(geometry.index!.array.slice(0, 9))).toEqual([34,40,42, 40,4,41, 42,41,35]);
    expect(Array.from(geometry.getAttribute('uv').array.slice(8, 14))).toEqual([0,.5, .5,.5, .5,0]);
  });

  it('leaves the source intact when cancelled during a split', () => {
    const { geometry, ground, clearance } = fixture();
    const index = geometry.index, uv = geometry.getAttribute('uv');
    advanceClock();
    const job = carveTerrain(geometry, [cut], ground, () => 4);
    while (!clearance.calls.any() && !job.next().done) {}
    job.return();
    expect(clearance.calls.any()).toBeTrue();
    expect(geometry.index).toBe(index);
    expect(geometry.getAttribute('uv')).toBe(uv);
    expect(geometry.getAttribute('position').count).toBe(4);
  });

  it('skips the cut without nearby tunnels and retains street cover', () => {
    const { geometry, ground, clearance } = fixture();
    const index = geometry.index;
    drain(carveTerrain(geometry, [], ground, () => 4));
    expect(clearance).not.toHaveBeenCalled();
    expect(geometry.index).toBe(index);
    clearance.and.returnValue(-1);
    drain(carveTerrain(geometry, [cut], ground, () => 4));
    expect(area(geometry)).toBeCloseTo(64, 6);
  });

  it('stops on a line at the last span and ignores streets far from the cut', () => {
    const { geometry, ground, clearance } = fixture();
    const short = { ...cut, a: 1, b: 2, dx: 4, invLengthSq: 1/16 } as TownSpan;
    drain(carveTerrain(geometry, [short], ground, () => 4));
    const p = geometry.getAttribute('position'), used = new Set(geometry.index!.array);
    const kept = [...used].filter(k => p.getX(k) > 4.6 && p.getZ(k) < 2);
    expect(kept.length).toBeGreaterThan(0);
    clearance.calls.reset();
    const far = fixture();
    drain(carveTerrain(far.geometry, [{ ...cut, x: 100, a: 1, b: 2 } as TownSpan], far.ground, () => 4));
    expect(far.clearance).not.toHaveBeenCalled();
    expect(area(far.geometry)).toBeCloseTo(64, 6);
  });

  it('preserves winding and UVs across pages when the cut needs 32-bit indices', () => {
    const { geometry, ground } = fixture();
    const repeats = 100;
    geometry.setIndex(Array.from({ length: repeats }, () => [0,2,1, 1,2,3]).flat());
    drain(carveTerrain(geometry, [cut], ground, () => 4));
    const index = geometry.index!.array;
    expect(index instanceof Uint32Array).toBeTrue();
    expect(index.length).toBe(repeats * 1104);
    const last = 4 + (repeats - 1) * 750;
    expect(Array.from(index.slice(-3))).toEqual([last + 741, last + 742, last + 743]);
    expect(Array.from(geometry.getAttribute('uv').array.slice(last*2, last*2+6))).toEqual([0,.5, .5,.5, .5,0]);
  });

  it('resumes deck clearance without missing vertices at a slice boundary', () => {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(new Float32Array(3 * 513).fill(4), 3);
    geometry.setAttribute('position', position);
    advanceClock();
    const job = sinkUnderDecks(geometry, () => 3);
    expect(job.next().done).toBeFalse();
    drain(job);
    expect(position.version).toBe(1);
    for (let k = 0; k < position.count; k++) expect(position.getY(k)).toBe(3);
  });
});
