import * as THREE from 'three';
import { BatchCuller } from '../../city/batch-cull';
import { Buckets } from '../../city/buckets';
import { ChunkMesh } from '../../city/chunk-mesh';
import type { GraphicsService } from '../../graphics.service';
import { Sp070Stream } from './sp070-stream';
import type { Vehicle } from '../../../models/vehicle';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LANE_WIDTH, RAIL_OFFSET, type RealRoad } from '../real-road/real-road';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { assembleSp070, buildCarriageway, HALF_TILE_D, HALF_TILE_W, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';
import { sitePlacement, tollSign } from './sp070-sites-mesh';
import { BOOTH_CAP_MPS, PAD_RAMP_M, SEPARATOR_REACH_M, SP070_FUEL_TARGET, SP070_TOLL_POIS, sectionAt, type Sp070Plaza } from './sp070-sites';

const CAR_RADIUS = 1.3;
const SUPPORT_TOLERANCE_M = 0.05;
const OUTLINE_GAP_M = 3.5;
const SECTION_STRIDE = 32;
const MEDIAN_LIMIT_M = 40;

describe('SP-070 toll plazas and service station', () => {
  const exitX = sp070ExitX(DEFAULT_STREET_SEED);
  let pack: Sp070Pack, west: RealRoad, east: RealRoad, road: Sp070Road;
  const out = new THREE.Vector2();

  beforeAll(async () => {
    pack = await loadSp070();
    west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
    east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
    road = runToEnd(assembleSp070(pack, east, west, exitX));
  }, 120000);

  const plazaOf = (c: 'e' | 'w'): Sp070Plaza => road.sites.plazas.find(plaza => plaza.c === c)!;
  const laneCentre = (plaza: Sp070Plaza, lane: number, along: number): { x: number; y: number } => {
    const offset = (plaza.lanes / 2 - lane - 0.5) * LANE_WIDTH;
    return { x: plaza.x + plaza.tz * offset + plaza.tx * along, y: plaza.z - plaza.tx * offset + plaza.tz * along };
  };

  it('keeps partial sites off scene and releases only their batches on cancellation', () => {
    const scene = new THREE.Scene(), box = new THREE.BoxGeometry(), solid = new THREE.MeshStandardMaterial();
    const graphics = {
      geo: { box, plane: new THREE.PlaneGeometry(), roadPlane: new THREE.PlaneGeometry() },
      mat: { solid }, cityBatch: () => ({ key: 'solid', color: 0xffffff, shadow: false }),
      batchCull: new BatchCuller(), pilotAsphalt: () => 'solid',
    } as unknown as GraphicsService;
    const mesh = new ChunkMesh(graphics, []);
    mesh.setScene(scene);
    const stream = new Sp070Stream(scene, { solid }, exitX, {
      add() {}, drop() {}, ports: () => null,
      site: draw => {
        const bk = new Buckets(graphics, true);
        draw(bk);
        return mesh.montarPassos({ key: 'sp070-site', cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [] });
      },
    });
    stream['road'] = road;
    const { x, z, id } = road.sites.plazas[0];
    const dispose = spyOn(THREE.BatchedMesh.prototype, 'dispose').and.callThrough();
    const geo = spyOn(box, 'dispose'), material = spyOn(solid, 'dispose');
    const attach = spyOn(graphics.batchCull, 'attach').and.callThrough();
    const advance = () => stream['mountSites'](x + 550, z);
    expect(advance()).toBeTrue();
    expect(advance()).toBeTrue();
    expect(scene.children.length).toBe(1);
    expect(scene.children[0].children.length).toBe(0);
    expect(attach).not.toHaveBeenCalled();
    expect(stream.tollArms(id)).toBeUndefined();
    expect(stream['mountSites'](x + 50000, z)).toBeFalse();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(advance()).toBeTrue();
    expect(stream['mountSites'](x, z)).toBeFalse();
    expect(stream.tollArms(id)).toBeDefined();
    expect(attach).toHaveBeenCalled();
    stream.dispose();
    expect(geo).not.toHaveBeenCalled();
    expect(material).not.toHaveBeenCalled();
  });

  it('does not restart a suspended site after disposal during a direct start', async () => {
    let starts = 0;
    const scene = new THREE.Scene();
    const stream = new Sp070Stream(scene, {}, exitX, {
      add() {}, drop() {}, ports: () => null,
      site: () => {
        starts++;
        return (function* () { throw new Error('Cancelled site resumed'); })();
      },
    });
    stream['road'] = road;
    stream['pack'] = pack;
    stream['phase'] = 'ready';
    stream['streamLanes'] = () => false;
    stream.covered = () => true;
    const loading = stream.prepare('toll');
    expect(starts).toBe(1);
    stream.dispose();
    expect(await loading).toBeNull();
    expect(starts).toBe(1);
    expect(scene.children.length).toBe(0);
  });

  it('places the advance sign on the approach of each carriageway', () => {
    for (const plaza of road.sites.plazas) {
      const approach = road.frames[plaza.c].road;
      const before = sectionAt(approach.sections, plaza.meters - 300);
      const sign = tollSign(plaza, approach);
      const reach = before.radius + 2;
      expect(sign.position.x).toBeCloseTo(before.p.x - before.tz * reach, 6);
      expect(sign.position.y).toBeCloseTo(before.p.y, 6);
      expect(sign.position.z).toBeCloseTo(before.p.z + before.tx * reach, 6);
      expect(sign.rotation.y).toBeCloseTo(Math.atan2(before.tx, before.tz) + Math.PI, 6);
    }
  });

  it('puts one booth lane per OSM lane and keeps the client points on the pack points', () => {
    expect(plazaOf('e').lanes).toBe(4);
    expect(plazaOf('w').lanes).toBe(5);
    for (const plaza of road.sites.plazas) expect(plaza.islands.length).toBe(plaza.lanes);
    for (const poi of pack.pois.filter(candidate => candidate.kind === 'toll')) {
      expect(poi.x).toBe(SP070_TOLL_POIS[poi.c].x);
      expect(poi.z).toBe(SP070_TOLL_POIS[poi.c].z);
    }
    const fuel = pack.pois.find(poi => poi.kind === 'fuel')!;
    expect(fuel.x).toBe(SP070_FUEL_TARGET.x);
    expect(fuel.z).toBe(SP070_FUEL_TARGET.z);
  });

  it('keeps islands clear of every lane centre and blocks cars that touch them', () => {
    for (const plaza of road.sites.plazas) {
      for (let lane = 0; lane < plaza.lanes; lane++) {
        for (let along = -11; along <= 11; along += 1) {
          const at = laneCentre(plaza, lane, along);
          expect(road.collide(at, CAR_RADIUS, out)).withContext(`${plaza.id} lane ${lane} at ${along}`).toBeFalse();
        }
      }
      const island = plaza.islands[1]!, probe = { x: island.cx, y: island.cz };
      expect(road.collide(probe, CAR_RADIUS, out)).toBeTrue();
      expect(Math.hypot(probe.x - island.cx, probe.y - island.cz)).toBeGreaterThan(island.hx);
    }
  });

  it('slows lane pieces around each booth only', () => {
    for (const plaza of road.sites.plazas) {
      expect(road.sites.capAt(plaza.c, plaza.meters)).toBe(BOOTH_CAP_MPS);
      expect(road.sites.capAt(plaza.c, plaza.meters + 31)).toBeNull();
      expect(road.sites.capAt(plaza.c === 'e' ? 'w' : 'e', plaza.meters)).toBeNull();
    }
  });

  it('leaves a gap between the two carriageways at both plazas so their rails cannot overlap', () => {
    for (const plaza of road.sites.plazas) {
      const other = (plaza.c === 'e' ? west : east).sample(plaza.x, plaza.z);
      expect(other.offset - other.radius - plaza.radius).withContext(plaza.id).toBeGreaterThanOrEqual(2 * RAIL_OFFSET);
    }
  });

  it('closes the pad with a continuous outline and opens the road edge inside the window', () => {
    const { outline, station } = road.sites;
    expect(outline.length).toBeGreaterThan(20);
    outline.forEach((point, k) => {
      const next = outline[k + 1];
      if (next) expect(Math.hypot(next.x - point.x, next.z - point.z)).withContext(`outline ${k}`).toBeLessThan(OUTLINE_GAP_M);
    });
    const s = sectionAt(east.sections, station.meters);
    for (const reach of [s.radius + 8, s.radius + 20]) {
      const probe = { x: s.p.x - s.tz * reach, y: s.p.z + s.tx * reach };
      expect(road.collide(probe, 0.9, out)).withContext(`reach ${reach}`).toBeFalse();
    }
    for (const meters of [station.from + 25, station.to - 25]) {
      const taper = sectionAt(east.sections, meters), reach = taper.radius + 0.7;
      const probe = { x: taper.p.x - taper.tz * reach, y: taper.p.z + taper.tx * reach };
      expect(road.collide(probe, 0.9, out)).withContext(`taper ${meters}`).toBeFalse();
    }
    const edge = { x: s.p.x - s.tz * (s.radius + 0.7), y: s.p.z + s.tx * (s.radius + 0.7) };
    expect(road.collide(edge, 0.9, out)).toBeTrue();
    const beyond = { x: s.p.x - s.tz * (s.radius + 34 + 0.3), y: s.p.z + s.tx * (s.radius + 34 + 0.3) };
    expect(road.collide(beyond, 1.2, out)).toBeTrue();
  });

  it('keeps a guardrail separator between the tapers, with open noses at both ends', () => {
    const { station, separator } = road.sites;
    expect(separator.from).toBe(station.from + PAD_RAMP_M);
    expect(separator.to).toBe(station.to - PAD_RAMP_M);
    const s = sectionAt(east.sections, station.meters), centre = s.radius + SEPARATOR_REACH_M;
    const reachOf = (p: { x: number; y: number }): number => -(p.x - s.p.x) * s.tz + (p.y - s.p.z) * s.tx;
    const at = (reach: number): { x: number; y: number } => ({ x: s.p.x - s.tz * reach, y: s.p.z + s.tx * reach });
    const road0 = at(centre - 0.3), pad0 = at(centre + 0.3);
    expect(road.collide(road0, 0.9, out)).toBeTrue();
    expect(reachOf(road0)).toBeLessThan(centre);
    expect(road.collide(pad0, 0.9, out)).toBeTrue();
    expect(reachOf(pad0)).toBeGreaterThan(centre);
    const first = east.sections.find(section => section.meters >= separator.from)!;
    const behind = (metres: number): { x: number; y: number } => {
      const reach = first.radius + SEPARATOR_REACH_M;
      return { x: first.p.x - first.tz * reach - first.tx * metres, y: first.p.z + first.tx * reach - first.tz * metres };
    };
    expect(road.collide(behind(0.5), 0.9, out)).toBeTrue();
    expect(road.collide(behind(2.5), 0.9, out)).toBeFalse();
  });

  it('draws every road span in a pack tile so no stretch of asphalt is dropped', () => {
    for (const key of road.chunks.spans.keys()) {
      const [ix, iz] = key.split(',').map(Number) as [number, number];
      const i = Math.round((ix + 0.5) * HALF_TILE_W / TILE_WIDTH_M), j = Math.round((iz + 0.5) * HALF_TILE_D / TILE_DEPTH_M);
      expect(road.hasTile(i, j)).withContext(`half tile ${key}`).toBeTrue();
    }
  });

  it('keeps terrain below the road under the carriageways and below the road level in the median', () => {
    const reaches = [-1, -0.5, 0, 0.5, 1];
    let tested = 0, rawAbove = 0;
    for (const [carriageway, own, other] of [['e', east, west], ['w', west, east]] as const) {
      for (let i = 0; i < own.sections.length; i += SECTION_STRIDE) {
        const s = own.sections[i]!;
        for (const k of reaches) {
          const lateral = k * (s.radius - 0.5), x = s.p.x + s.tz * lateral, z = s.p.z - s.tx * lateral;
          const near = road.sample(x, z);
          expect(road.pair.terrainHeight(x, z)).withContext(`${carriageway} ${i} under ${k}`).toBeLessThanOrEqual(near.height + 1e-6);
        }
        const b = other.sample(s.p.x, s.p.z);
        if (!Number.isFinite(b.offset) || b.offset - b.radius - s.radius > MEDIAN_LIMIT_M || b.offset <= b.radius) continue;
        const t = sectionAt(other.sections, b.along);
        const x = (s.p.x + t.p.x) / 2, z = (s.p.z + t.p.z) / 2;
        const ceiling = Math.max(s.p.y, t.p.y) + 1e-6;
        tested++;
        if (own.terrainHeight(x, z) > ceiling) rawAbove++;
        expect(road.pair.terrainHeight(x, z)).withContext(`${carriageway} ${i} median`).toBeLessThanOrEqual(ceiling);
      }
    }
    console.info(`SP-070 median probes: ${tested}, terrain above the road before the cap: ${rawAbove}`);
    expect(tested).toBeGreaterThan(0);
  });

  it('widens the right side of the eastbound road only inside the station window', () => {
    const { station, padAt } = road.sites;
    expect(padAt(station.from - 1)).toBe(0);
    expect(padAt(station.to + 1)).toBe(0);
    expect(padAt(station.meters)).toBe(34);
    const s = sectionAt(east.sections, station.meters);
    const right = { x: s.p.x - s.tz * (s.radius + 12), y: s.p.z + s.tx * (s.radius + 12) };
    const left = { x: s.p.x + s.tz * (s.radius + 12), y: s.p.z - s.tx * (s.radius + 12) };
    expect(road.onRoad(right.x, right.y)).toBeTrue();
    const natural = east.sample(left.x, left.y);
    expect(road.sites.widen(natural, left.x, left.y)).toBe(natural);
    const paved = east.sample(right.x, right.y);
    expect(road.sites.widen(paved, right.x, right.y).radius).toBeCloseTo(paved.radius + 34, 6);
    expect(s.layout.structure).toBe('road');
  });

  it('carries cars on the pad at the road height', () => {
    const { station } = road.sites;
    for (const meters of [station.from + 20, station.meters - 40, station.meters, station.meters + 40]) {
      const s = sectionAt(east.sections, meters);
      for (const reach of [s.radius + 3, s.radius + road.sites.padAt(meters) - 2]) {
        const x = s.p.x - s.tz * reach, z = s.p.z + s.tx * reach;
        const car = { pos: { x, y: z }, angle: Math.atan2(s.tx, s.tz), halfLen: 2, roadY: 0, roadGrade: 0, roadCurv: 1 } as unknown as Vehicle;
        road.support(car);
        expect(Math.abs(car.roadY - road.groundY(x, z)!)).withContext(`${meters} ${reach}`).toBeLessThan(SUPPORT_TOLERANCE_M);
        expect(car.roadY).toBeCloseTo(s.p.y, 0);
      }
    }
  });

  it('keeps the station site flat enough to sit on the pad', () => {
    const { station } = road.sites;
    const rise = sectionAt(east.sections, station.meters + 20).p.y - sectionAt(east.sections, station.meters - 20).p.y;
    expect(Math.abs(sitePlacement(station, east).pitch - Math.atan(rise / 40))).toBeLessThan(0.01);
    for (const plaza of road.sites.plazas) {
      const approach = road.frames[plaza.c].road;
      expect(Math.abs(sitePlacement(plaza, approach).pitch)).toBeLessThan(0.08);
    }
  });
});
