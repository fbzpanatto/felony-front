import * as THREE from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { LANE_WIDTH, RAIL_OFFSET, type RealRoad } from '../real-road/real-road';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';
import { BOOTH_CAP_MPS, SP070_FUEL_TARGET, SP070_TOLL_POIS, sectionAt, type Sp070Plaza } from './sp070-sites';

const CAR_RADIUS = 1.3;
const SUPPORT_TOLERANCE_M = 0.05;
const OUTLINE_GAP_M = 3.5;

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
    for (const reach of [s.radius + 0.7, s.radius + 8, s.radius + 20]) {
      const probe = { x: s.p.x - s.tz * reach, y: s.p.z + s.tx * reach };
      expect(road.collide(probe, 0.9, out)).withContext(`reach ${reach}`).toBeFalse();
    }
    const beyond = { x: s.p.x - s.tz * (s.radius + 34 + 0.3), y: s.p.z + s.tx * (s.radius + 34 + 0.3) };
    expect(road.collide(beyond, 1.2, out)).toBeTrue();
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
    console.info(`SP-070 station grade over 40 m: ${rise.toFixed(2)} m; pitch ${station.pitch.toFixed(4)} rad`);
    expect(Math.abs(station.pitch - Math.atan(rise / 40))).toBeLessThan(0.01);
    for (const plaza of road.sites.plazas) expect(Math.abs(plaza.pitch)).toBeLessThan(0.08);
  });
});
