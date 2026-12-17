import { kilometerSigns } from '../real-road/kilometer-signs';
import '../../challenges/mountain/campos-fixture';
import * as THREE from 'three';
import { camposStage } from '../../challenges/mountain/campos-scene';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LANE_WIDTH, RAIL_OFFSET, type RealRoad } from '../real-road/real-road';
import { roadTile } from '../real-road/road-mesh';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, HALF_TILE_D, HALF_TILE_W, SP070_LABEL, sp070ExitX, type Sp070Road } from './sp070-road';

const AXIS_BUDGET_FAIL_MS = 250;
const AXIS_BUDGET_MS = 60;

const TURN_WINDOW = 8;

const turnBetween = (ax: number, az: number, bx: number, bz: number): number => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);

function maxRailKinkDegrees(road: RealRoad): number {
  let worst = 0;
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i + TURN_WINDOW < road.rails.length; i++) {
      const a = road.rails[i]![k]!, b = road.rails[i + TURN_WINDOW]![k]!;
      if (a.lengthSq < 1e-9 || b.lengthSq < 1e-9) continue;
      const sa = road.sections[i]!, sb = road.sections[i + TURN_WINDOW]!;
      const kink = Math.abs(turnBetween(a.dx, a.dz, b.dx, b.dz) - turnBetween(sa.tx, sa.tz, sb.tx, sb.tz));
      worst = Math.max(worst, kink * 180 / Math.PI);
    }
  }
  return worst;
}

describe('SP-070 pack and road', () => {
  const exitX = sp070ExitX(DEFAULT_STREET_SEED);
  const timings: Record<string, number> = {};
  let pack: Sp070Pack, west: RealRoad, east: RealRoad, road: Sp070Road;

  beforeAll(async () => {
    pack = await loadSp070();
    let started = performance.now();
    west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
    timings['w'] = performance.now() - started;
    started = performance.now();
    east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
    timings['e'] = performance.now() - started;
    started = performance.now();
    road = runToEnd(assembleSp070(pack, east, west, exitX));
    timings['assemble'] = performance.now() - started;
    console.info(`SP-070 exit X ${exitX} m; realRoad ms w ${timings['w']!.toFixed(1)} e ${timings['e']!.toFixed(1)}; assemble ms ${timings['assemble']!.toFixed(1)}`);
  }, 120000);

  it('fills every axis index', () => {
    for (const c of ['e', 'w'] as const) {
      const { count, points } = pack.axes[c];
      expect(points.length).toBe(count * 3);
      expect(points.slice(0, 3).every(Number.isFinite)).toBeTrue();
    }
    expect(pack.axes.e.points[2]).toBeCloseTo(-1980.46, 1);
  });

  it('keeps heightAt continuous across tile seams and zero at the city edge', () => {
    const e = 1e-4;
    expect(Math.abs(pack.heightAt(0, -3420 - e) - pack.heightAt(0, -3420 + e))).toBeLessThan(0.01);
    expect(Math.abs(pack.heightAt(240 - e, -3600) - pack.heightAt(240 + e, -3600))).toBeLessThan(0.01);
    expect(pack.heightAt(0, -1620.001)).toBeCloseTo(0, 6);
    expect(pack.heightAt(exitX, -1620.001)).toBeCloseTo(0, 6);
    expect(pack.heightAt(0, -1500)).toBe(0);
  });

  it('keeps the carriageways inside the budget', () => {
    expect(timings['w']).toBeLessThan(AXIS_BUDGET_FAIL_MS);
    expect(timings['e']).toBeLessThan(AXIS_BUDGET_FAIL_MS);
    if (Math.max(timings['w']!, timings['e']!) > AXIS_BUDGET_MS) console.warn(`SP-070 realRoad over ${AXIS_BUDGET_MS} ms budget`);
  });

  it('lays the lead-in from the city exit with inner rails 0.7 m apart', () => {
    const first = east.sections[0]!, last = west.sections[west.sections.length - 1]!;
    expect(first.p.z).toBeCloseTo(-1620, 1);
    expect(last.p.z).toBeCloseTo(-1620, 1);
    const gap = (first.p.x - first.radius - RAIL_OFFSET) - (last.p.x + last.radius + RAIL_OFFSET);
    expect(gap).toBeCloseTo(0.7, 0);
    expect(first.radius).toBeCloseTo(LANE_WIDTH + 0.3, 6);
  });

  it('picks the nearer carriageway for pair.sample', () => {
    const p = west.sections[400]!.p, q = east.sections[400]!.p;
    expect(road.sample(p.x, p.z).offset).toBeLessThan(0.5);
    expect(road.sample(q.x, q.z).offset).toBeLessThan(0.5);
    expect(road.sample(p.x, p.z).height).toBeCloseTo(west.sample(p.x, p.z).height, 6);
    expect(road.onRoad(p.x, p.z)).toBeTrue();
    expect(road.onRoad(p.x + 200, p.z)).toBeFalse();
  });

  it('orders the km marks ascending by metres and the signs along each carriageway', () => {
    for (const [name, r, direction] of [['e', east, 1], ['w', west, -1]] as const) {
      const marks = r.kilometerMarks;
      expect(marks.length).toBeGreaterThanOrEqual(2);
      marks.forEach((mark, i) => { if (i) expect(mark[0]).toBeGreaterThan(marks[i - 1]![0]!); });
      const signs = [...kilometerSigns(road.chunks).values()].flat().filter(sign => r.sections.includes(sign.section));
      expect(signs.length).withContext(name).toBeGreaterThan(10);
      const ordered = [...signs].sort((a, b) => a.section.meters - b.section.meters).map(sign => sign.km);
      ordered.forEach((km, i) => { if (i) expect((km - ordered[i - 1]!) * direction).toBeGreaterThan(0); });
    }
  });

  it('pushes a car back to the asphalt from either side of a rail', () => {
    const s = east.sections[300]!, side = 1, out = new THREE.Vector2();
    const rail = { x: s.p.x + side * s.tz * (s.radius + RAIL_OFFSET), z: s.p.z - side * s.tx * (s.radius + RAIL_OFFSET) };
    const inward = { x: -side * s.tz, z: side * s.tx };
    for (const depth of [0.4, -1]) {
      const pos = new THREE.Vector2(rail.x + inward.x * depth, rail.z + inward.z * depth);
      expect(road.collide(pos, 1.5, out)).toBeTrue();
      expect((pos.x - rail.x) * inward.x + (pos.y - rail.z) * inward.z).toBeCloseTo(1.5, 1);
      expect(out.x * inward.x + out.y * inward.z).toBeGreaterThan(0.99);
    }
    const free = new THREE.Vector2(s.p.x, s.p.z);
    expect(road.collide(free, 1.5, out)).toBeFalse();
  });

  it('leaves the asphalt at the city join free of rail pushes', () => {
    const out = new THREE.Vector2();
    for (const carriageway of [east, west]) carriageway.sections.forEach((a, i) => {
      const b = carriageway.sections[i + 1];
      if (!b || Math.max(a.p.z, b.p.z) < -1650) return;
      const span = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z);
      for (let d = 0; d < span; d += 0.25) {
        const f = d / span, x = a.p.x + (b.p.x - a.p.x) * f, z = a.p.z + (b.p.z - a.p.z) * f;
        const half = Math.min(a.radius, b.radius) - 1.6;
        for (let lateral = -half; lateral <= half; lateral += 0.5) {
          const pos = new THREE.Vector2(x + a.tz * lateral, z - a.tx * lateral);
          expect(road.collide(pos, 1.5, out)).withContext(`${pos.x.toFixed(1)},${pos.y.toFixed(1)}`).toBeFalse();
        }
      }
    });
  });

  it('starts both carriageways on the city border and exposes their frames', () => {
    expect(road.onRoad(exitX + 7.3, -1621)).toBeTrue();
    expect(road.onRoad(exitX - 7.3, -1621)).toBeTrue();
    expect(road.onRoad(exitX + 40, -1621)).toBeFalse();
    expect(road.frames.e.road).toBe(east);
    expect(road.frames.w.road).toBe(west);
    expect(road.frames.e.sections.every(section => section.maxspeed > 0)).toBeTrue();
  });

  it('keeps the terrain below the pavement across both carriageways', () => {
    const pair = road.pair;
    let checked = 0, over = 0, worst = 0, first = '';
    for (let i = 0; i < pair.sections.length; i += 4) {
      const a = pair.sections[i]!;
      for (let off = -a.radius; off <= a.radius; off += 1.5) {
        const x = a.p.x + a.tz * off, z = a.p.z - a.tx * off;
        const near = pair.sample(x, z);
        if (near.offset > near.radius) continue;
        const excess = pair.terrainHeight(x, z, near) - near.height;
        checked++;
        if (excess <= -0.05) continue;
        over++;
        if (excess > worst) { worst = excess; first = `${Math.round(x)},${Math.round(z)} section ${i}`; }
      }
    }
    console.info(`SP-070 terrain over pavement: ${over} of ${checked}, worst ${worst.toFixed(2)} m at ${first}`);
    expect(over).toBe(0);
  });

  it('tapers lane-count changes so a rail never kinks away from its axis by more than 3 degrees per 10 m', () => {
    const materials: Record<string, THREE.Material> = {};
    for (const name of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) materials[name] = new THREE.MeshStandardMaterial();
    const serra = maxRailKinkDegrees(camposStage('down', false, materials).route);
    const kinks = [maxRailKinkDegrees(east), maxRailKinkDegrees(west)];
    console.info(`SP-070 max rail kink per 10 m: east ${kinks[0]!.toFixed(2)} west ${kinks[1]!.toFixed(2)} deg, serra ${serra.toFixed(2)} deg`);
    for (const kink of kinks) expect(kink).toBeLessThanOrEqual(3);
  });

  it('builds a road half tile with no flora on the asphalt and times it', () => {
    const materials: Record<string, THREE.Material> = {};
    for (const name of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) materials[name] = new THREE.MeshStandardMaterial();
    const p = west.sections[400]!.p, ix = Math.floor(p.x / HALF_TILE_W), iz = Math.floor(p.z / HALF_TILE_D), key = `${ix},${iz}`;
    expect(road.chunks.spans.has(key)).toBeTrue();
    const started = performance.now();
    const tile = roadTile(road.pair, { ix, iz, sizeX: HALF_TILE_W, sizeZ: HALF_TILE_D }, key, road.chunks, materials, SP070_LABEL);
    console.info(`SP-070 roadTile ms ${(performance.now() - started).toFixed(1)}`);
    const m = new THREE.Matrix4(), at = new THREE.Vector3();
    let checked = 0;
    tile.traverse(part => {
      if (!(part instanceof THREE.InstancedMesh) || part.geometry instanceof THREE.BoxGeometry) return;
      for (let k = 0; k < part.count; k++) {
        part.getMatrixAt(k, m);
        at.setFromMatrixPosition(m);
        for (const r of [west, east]) {
          const near = r.sample(at.x, at.z);
          if (near.offset - near.radius < 1) expect(near.offset - near.radius).withContext(`${at.x},${at.z} ${part.geometry.type} ${part.count} ${(part.material as THREE.Material).type}`).toBeGreaterThanOrEqual(1);
        }
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(0);
  });
});
