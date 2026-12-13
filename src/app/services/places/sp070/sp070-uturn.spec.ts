import * as THREE from 'three';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LANE_WIDTH, RAIL_OFFSET, type RealRoad } from '../real-road/real-road';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';
import { placeRoadPush, setPlaceRoad } from '../../game/place-support';
import type { UTurnEnd, UTurnPath } from './sp070-uturn';

const CAR_RADIUS = 1.3;
const MAX_STEP_GRADE = 0.08;
const MAX_GRADE = 0.08;
const MIN_TURN_RADIUS_M = 7.1;
const CURVE_STEP_M = 1;
const MOUTH_REACH_M = 60;
const MAX_RAIL_SKEW_DEG = 20;

for (const seed of [DEFAULT_STREET_SEED, '384acc3a']) describe(`SP-070 far-end U-turn bulb (seed ${seed.slice(0, 8)})`, () => {
  const exitX = sp070ExitX(seed);
  let west: RealRoad, east: RealRoad, road: Sp070Road;
  const out = new THREE.Vector2();

  beforeAll(async () => {
    const pack: Sp070Pack = await loadSp070();
    west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
    east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
    road = runToEnd(assembleSp070(pack, east, west, exitX));
  }, 120000);

  const laneEnds = (): { from: UTurnEnd; to: UTurnEnd }[] => {
    const E = east.sections[east.sections.length - 1]!, W = west.sections[0]!;
    const ne = E.layout.lanes, nw = W.layout.lanes;
    return Array.from({ length: ne }, (_, lane) => {
      const oe = (ne / 2 - lane - 0.5) * LANE_WIDTH, ow = (nw / 2 - Math.min(lane, nw - 1) - 0.5) * LANE_WIDTH;
      return {
        from: { x: E.p.x + E.tz * oe, y: E.p.y, z: E.p.z - E.tx * oe },
        to: { x: W.p.x + W.tz * ow, y: W.p.y, z: W.p.z - W.tx * ow },
      };
    });
  };

  const walk = (xs: readonly number[], zs: readonly number[], ys: readonly number[], label: string): number => {
    let length = 0, minRadius = Infinity;
    for (let k = 1; k < xs.length; k++) {
      const step = Math.hypot(xs[k]! - xs[k - 1]!, zs[k]! - zs[k - 1]!);
      length += step;
      expect(Math.abs(ys[k]! - ys[k - 1]!)).withContext(`${label} step ${k}`).toBeLessThanOrEqual(MAX_STEP_GRADE * Math.max(step, CURVE_STEP_M) + 1e-9);
      expect(road.onRoad(xs[k]!, zs[k]!)).withContext(`${label} onRoad ${k}`).toBeTrue();
      expect(road.collide({ x: xs[k]!, y: zs[k]! }, CAR_RADIUS, out)).withContext(`${label} collide ${k}`).toBeFalse();
    }
    for (let k = 1; k + 1 < xs.length; k++) {
      const ax = xs[k]! - xs[k - 1]!, az = zs[k]! - zs[k - 1]!, bx = xs[k + 1]! - xs[k]!, bz = zs[k + 1]! - zs[k]!;
      const cross = Math.abs(ax * bz - az * bx);
      if (cross < 1e-9) continue;
      minRadius = Math.min(minRadius, Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(xs[k + 1]! - xs[k - 1]!, zs[k + 1]! - zs[k - 1]!) / (2 * cross));
    }
    console.info(`SP-070 bulb ${label} length ${length.toFixed(1)} m min radius ${minRadius.toFixed(2)} m`);
    return minRadius;
  };

  it('keeps the centreline and every connector on pavement, free of rails and gentler than 8%', () => {
    const { uturn } = road;
    const E = east.sections[east.sections.length - 1]!, W = west.sections[0]!;
    console.info(`SP-070 bulb d ${uturn.d.toFixed(2)} nose ${uturn.noseRadius.toFixed(2)} ramp ${uturn.ramp.toFixed(1)} length ${uturn.length.toFixed(1)} mouth ${(uturn.mouthAngle * 180 / Math.PI).toFixed(2)} deg dy ${(E.p.y - W.p.y).toFixed(2)}`);
    walk(uturn.centre.map(r => r.x), uturn.centre.map(r => r.z), uturn.centre.map(r => r.y), 'centre');
    for (const [lane, { from, to }] of laneEnds().entries()) {
      const path: UTurnPath = uturn.lanePath(from, to);
      expect(path.xs[0]).toBe(from.x);
      expect(path.zs[path.zs.length - 1]).toBe(to.z);
      const radius = walk(path.xs, path.zs, path.ys, `u${lane}`);
      expect(radius).withContext(`u${lane} radius`).toBeGreaterThanOrEqual(MIN_TURN_RADIUS_M);
      for (let k = 0; k < path.xs.length; k++) {
        expect(uturn.onBulb(path.xs[k]!, path.zs[k]!) || road.onRoad(path.xs[k]!, path.zs[k]!)).withContext(`u${lane} inside ${k}`).toBeTrue();
      }
    }
    const grades = uturn.centre.slice(1).map((r, k) => Math.abs(r.y - uturn.centre[k]!.y) / Math.max(CURVE_STEP_M, Math.hypot(r.x - uturn.centre[k]!.x, r.z - uturn.centre[k]!.z)));
    expect(Math.max(...grades)).toBeLessThanOrEqual(MAX_GRADE);
    console.info(`SP-070 bulb max centre grade ${(Math.max(...grades) * 100).toFixed(1)} %`);
  });

  it('starts its rails at the carriageway rail ends and blocks cars past the outer and nose rails', () => {
    const { uturn } = road;
    const mid = uturn.centre[Math.floor(uturn.centre.length / 2)]!;
    expect(uturn.inner.length).toBeGreaterThan(2);
    expect(uturn.outer.length).toBeGreaterThan(2);
    const outerEdge = uturn.outer[Math.floor(uturn.outer.length / 2)]!, noseEdge = uturn.inner[Math.floor(uturn.inner.length / 2)]!;
    const past = (edge: { x: number; z: number; hx: number; hz: number }): { x: number; y: number } => ({ x: edge.x - edge.hx * 0.3, y: edge.z - edge.hz * 0.3 });
    expect(road.collide(past(outerEdge), CAR_RADIUS, out)).withContext('outer rail').toBeTrue();
    expect(road.collide(past(noseEdge), CAR_RADIUS, out)).withContext('nose rail').toBeTrue();
    expect(Math.hypot(mid.x - outerEdge.x, mid.z - outerEdge.z)).toBeGreaterThan(RAIL_OFFSET);
  });

  it('leaves every straight lane continuation free of rails', () => {
    const { uturn } = road;
    const E = east.sections[east.sections.length - 1]!, W = west.sections[0]!;
    const bad: string[] = [];
    const probe = (x: number, z: number, label: string): void => {
      if (road.collide({ x, y: z }, CAR_RADIUS, out)) bad.push(label);
    };
    for (const [lane, { from, to }] of laneEnds().entries()) {
      for (let a = 0; a <= uturn.length; a += 2) {
        probe(from.x + E.tx * a, from.z + E.tz * a, `E lane ${lane} a ${a}`);
        probe(to.x - W.tx * a, to.z - W.tz * a, `W lane ${lane} a ${a}`);
      }
    }
    expect(bad).withContext(`mouth ${(uturn.mouthAngle * 180 / Math.PI).toFixed(2)} deg`).toEqual([]);
  });

  it('runs every rail near the mouths along the road, in collision and in the bulb mesh', () => {
    const { uturn } = road;
    const E = east.sections[east.sections.length - 1]!, W = west.sections[0]!;
    const rows = uturn.centre;
    const nearMouth = (x: number, z: number): boolean => Math.min(Math.hypot(x - E.p.x, z - E.p.z), Math.hypot(x - W.p.x, z - W.p.z)) <= MOUTH_REACH_M;
    const across = (s: typeof E, x: number, z: number): number => Math.abs((x - s.p.x) * s.tz - (z - s.p.z) * s.tx);
    const leg = (x: number, z: number): typeof E | null => {
      if ((x - E.p.x) * E.tx + (z - E.p.z) * E.tz > uturn.length) return null;
      return across(E, x, z) <= across(W, x, z) ? E : W;
    };
    const bad: string[] = [];
    const check = (x0: number, z0: number, x1: number, z1: number, t: { tx: number; tz: number }, label: string): void => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      if (length < 1e-6 || !nearMouth((x0 + x1) / 2, (z0 + z1) / 2)) return;
      const skew = Math.acos(Math.min(1, Math.abs((x1 - x0) * t.tx + (z1 - z0) * t.tz) / length)) * 180 / Math.PI;
      if (skew > MAX_RAIL_SKEW_DEG) bad.push(`${label} ${skew.toFixed(0)} deg at ${x0.toFixed(1)},${z0.toFixed(1)}`);
    };
    for (const [name, r] of [['e', east], ['w', west]] as const) {
      r.rails.forEach((pair, i) => pair.forEach((rail, side) => check(rail.x, rail.z, rail.x + rail.dx, rail.z + rail.dz, r.sections[i]!, `${name} rail ${i}/${side}`)));
    }
    for (const [name, line] of [['inner', uturn.inner], ['outer', uturn.outer]] as const) {
      line.slice(0, -1).forEach((a, k) => {
        const b = line[k + 1]!, t = leg((a.x + b.x) / 2, (a.z + b.z) / 2);
        if (t) check(a.x, a.z, b.x, b.z, t, `${name} ${k}`);
      });
    }
    rows.slice(0, -1).forEach((a, k) => {
      const b = rows[k + 1]!, t = leg((a.x + b.x) / 2, (a.z + b.z) / 2);
      if (!t) return;
      for (const side of [-1, 1]) {
        const oa = side * (a.hw + RAIL_OFFSET), ob = side * (b.hw + RAIL_OFFSET);
        check(a.x + a.tz * oa, a.z - a.tx * oa, b.x + b.tz * ob, b.z - b.tx * ob, t, `mesh ${k}/${side}`);
      }
    });
    expect(bad).toEqual([]);
  });

  it('keeps a walker on the side of the rail it stands on', () => {
    const i = Math.floor(east.rails.length / 2), a = east.sections[i]!, rail = east.rails[i]![1]!;
    const nx = -a.tz, nz = a.tx, mx = rail.x + rail.dx / 2, mz = rail.z + rail.dz / 2;
    setPlaceRoad(road);
    try {
      for (const side of [1, -1]) {
        const pos = { x: mx + nx * 0.3 * side, y: mz + nz * 0.3 * side };
        expect(placeRoadPush(pos as THREE.Vector2, 0.6, out)).withContext(`side ${side}`).toBeTrue();
        const signed = (pos.x - mx) * nx + (pos.y - mz) * nz;
        expect(signed * side).withContext(`side ${side} signed`).toBeGreaterThanOrEqual(0.59);
      }
    } finally {
      setPlaceRoad(null);
    }
  });

  it('answers a finite, road-structure sample on the bulb and none beyond it', () => {
    const { uturn } = road;
    const mid = uturn.centre[Math.floor(uturn.centre.length / 2)]!;
    const hit = uturn.sample(mid.x, mid.z);
    expect(hit.offset).toBeLessThan(0.01);
    expect(hit.structure).toBe('road');
    const far = uturn.sample(mid.x + 4000, mid.z + 4000);
    expect(far.offset).toBe(Infinity);
    expect(Number.isNaN(far.offset - far.radius)).toBeFalse();
  });
});
