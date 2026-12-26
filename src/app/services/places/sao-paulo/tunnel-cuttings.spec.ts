import * as THREE from 'three';
import { drain } from '../../city/street-pacer';
import type { TownPack, TownSpan } from '../campos-town/town-pack';
import { carveTerrain } from './cut-ground';
import { sinkUnderDecks } from './deck-ground';
import { crest, tunnelSite, type TunnelSite } from './tunnel-edges';

describe('São Paulo tunnel terrain', () => {
  function fixture() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0,4,0, 8,4,0, 0,4,8, 8,4,8], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1], 2));
    geometry.setIndex([0,2,1, 1,2,3]);
    // A cutting along the north edge, 3 m wide.
    const hole = jasmine.createSpy('hole').and.callFake((_: number, z: number) => z - 3);
    return { geometry, hole };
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

  it('cuts the ground on the line of the hole without publishing partial buffers', () => {
    const { geometry, hole } = fixture();
    const index = geometry.index, position = geometry.getAttribute('position');
    advanceClock();
    let pauses = 0;
    for (const _ of carveTerrain(geometry, hole)) {
      pauses++;
      expect(geometry.index).toBe(index);
      expect(geometry.getAttribute('position')).toBe(position);
    }
    expect(pauses).toBeGreaterThan(3);
    expect(hole.calls.count()).toBeLessThan(1500);
    expect(area(geometry)).toBeCloseTo(40, 0);
    const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    for (const k of new Set(geometry.index!.array)) {
      expect(p.getZ(k)).toBeGreaterThan(2.7);
      expect(uv.getX(k)).toBeCloseTo(p.getX(k) / 8, 6);
      expect(uv.getY(k)).toBeCloseTo(p.getZ(k) / 8, 6);
    }
  });

  it('leaves the source intact when cancelled during a split', () => {
    const { geometry, hole } = fixture();
    const index = geometry.index, uv = geometry.getAttribute('uv');
    advanceClock();
    const job = carveTerrain(geometry, hole);
    while (!hole.calls.any() && !job.next().done) {}
    job.return();
    expect(hole.calls.any()).toBeTrue();
    expect(geometry.index).toBe(index);
    expect(geometry.getAttribute('uv')).toBe(uv);
    expect(geometry.getAttribute('position').count).toBe(4);
  });

  it('keeps the triangles far from the hole whole', () => {
    const { geometry } = fixture(), index = geometry.index;
    drain(carveTerrain(geometry, () => 100));
    expect(geometry.index).toBe(index);
    expect(area(geometry)).toBeCloseTo(64, 6);
  });

  it('preserves winding and UVs across pages when the cut needs 32-bit indices', () => {
    const { geometry, hole } = fixture(), one = fixture();
    drain(carveTerrain(one.geometry, one.hole));
    const single = one.geometry.index!.count, added = one.geometry.getAttribute('position').count - 4, repeats = 200;
    geometry.setIndex(Array.from({ length: repeats }, () => [0,2,1, 1,2,3]).flat());
    drain(carveTerrain(geometry, hole));
    const index = geometry.index!.array, uv = geometry.getAttribute('uv');
    expect(index instanceof Uint32Array).toBeTrue();
    expect(index.length).toBe(repeats * single);
    const first = one.geometry.index!.array, last = (repeats - 1) * added;
    for (let k = 0; k < single; k++) {
      const n = first[k], m = index[(repeats - 1) * single + k];
      expect(m).toBe(n < 4 ? n : n + last);
      expect(uv.getX(m)).toBe(one.geometry.getAttribute('uv').getX(n));
    }
  });

  it('gives a shallow stretch walls where its bank would take the ground off the roof of the next mouth', () => {
    // A level road from west to east, open until the hill at x = 0 covers it.
    const hill = (x: number) => Math.min(9, Math.max(.3, 9 + x * .87));
    const road = [-30, -20, -10, 0, 10].map((x, k) => ({
      x, y: 0, z: 0, dx: 10, dy: 0, dz: 0, a: k, b: k + 1, radius: 5, endRadius: 5, invLengthSq: .01, road: { level: -1 },
    }) as unknown as TownSpan);
    const connections = new Map(Array.from({ length: 6 }, (_, node) => [node, road.filter(s => s.a === node || s.b === node)]));
    const tile = { minX: -240, minZ: -180 }, layer = { level: -1, connections, tile: () => tile, spans: () => new Set(road) } as unknown as TownPack;
    const ground = { level: 0, tile: () => tile, height: (_: unknown, x: number) => hill(x), clearance: () => 1 } as unknown as TownPack;
    const site = tunnelSite(ground, [layer], 0, 0, hill);
    expect([...site.open].map(s => s.x)).toEqual([-30, -20, -10]);
    expect(site.cuts.map(s => s.x)).toEqual([-20, -10]);
    expect(site.limit(5, 0)).toBe(Infinity);
    expect(site.limit(-28, 0)).toBeLessThan(0);
  });

  it('never ends a wall below the ground behind it', () => {
    const site = { ground: { clearance: () => 1 } as unknown as TownPack, floor: () => 3, ceiling: () => 2.5 } as unknown as TunnelSite;
    expect(crest(site, 0, 0, 0)).toBeGreaterThan(3);
    expect(crest({ ...site, ceiling: () => 9 }, 0, 0, 0)).toBeCloseTo(3.96, 6);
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
