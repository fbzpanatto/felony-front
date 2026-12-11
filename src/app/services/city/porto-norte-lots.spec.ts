import { Scene, RectAreaLight, Vector3 } from 'three';
import { StationLights } from '../graphics/station-lights';
import { markDestroyed } from './breakables';
import { Buckets } from './buckets';
import { buildCourtyard } from './courtyard';
import { buildFuelStation } from './fuel-station';
import type { GraphicsService } from '../graphics.service';
import { EUROPEAN } from './styles/european';
import { Lot } from './lot';
import { buildUnit, GROUND_H, shopRow } from './shophouse';
import { SIDEWALK_H } from '../../models/city-levels';

describe('Porto Norte lots', () => {
  it('aligns the fuel station lights and keeps the center aisle open in all four orientations', () => {
    for (const onZ of [true, false]) for (const dir of [-1, 1]) {
      const bounds = { x: 3, z: 5, sx: 18, sz: 20 };
      const lot = new Lot(bounds.x, bounds.z, bounds.sx, bounds.sz, onZ ? [0, dir] : [dir, 0], 5, false, false);
      const bk = jasmine.createSpyObj<Buckets>('buckets', ['in', 'box', 'geo', 'quad', 'solid'], { stationCanopies: [] });
      bk.in.and.callFake((_layer, build) => build());
      buildFuelStation(bk, lot, bounds, { b: bounds, onZ, dir, axis: onZ ? 'z' : 'x', cx: 0, cy: 0, qi: 0 }, EUROPEAN);
      const [station] = bk.stationCanopies;
      const axis = onZ ? 'z' : 'x';
      const across = onZ ? 'x' : 'z';
      const [store] = lot.marks.filter((m) => m.c === 'built');
      expect(dir * (station[axis] - store.r[axis])).toBeGreaterThan(station.depth / 2);
      expect(bk.solid.calls.count()).toBe(2);
      for (const [x, z, hw, hd] of bk.solid.calls.allArgs()) {
        expect(Math.abs((onZ ? x : z) - station[across]) - (onZ ? hw : hd)).toBeGreaterThan(2.2);
        expect(dir * ((onZ ? z : x) - station[axis])).toBeGreaterThan(0);
      }

      const scene = new Scene();
      const pool = new StationLights();
      const chunk = { group: { visible: true }, stationCanopies: bk.stationCanopies };
      const chunks = new Map([['station', chunk]]);
      pool.update(scene, 1, station.x, station.z, chunks);
      const lights = scene.children.filter((child): child is RectAreaLight => child instanceof RectAreaLight);
      expect(lights.length).toBe(3);
      lights[0].updateMatrixWorld();
      expect(new Vector3(0, 0, -1).transformDirection(lights[0].matrixWorld).y).toBeCloseTo(-1);
      expect(lights[2].position[axis]).toBeCloseTo(station[axis] + dir * (station.depth / 2 + 0.045));
      pool.update(scene, 0, station.x, station.z, chunks);
      expect(lights.every((light) => !light.visible)).toBeTrue();
      pool.update(scene, 1, station.x + 80, station.z, chunks);
      expect(lights.every((light) => !light.visible)).toBeTrue();
      pool.update(scene, 1, station.x, station.z, chunks);
      expect(scene.children).toEqual(lights);
    }
  });

  it('reuses the nearest working street light and turns it off by day', () => {
    const scene = new Scene();
    const lights = new StationLights();
    const pole = { x: 2000, z: 2000 };
    const local = { x: 2004, z: 2000, y: 6, pole };
    const other = { x: 2010, z: 2000, y: 6 };
    const chunk = { group: { visible: true }, stationCanopies: [], streetLightSources: [other, local] };
    const chunks = new Map([['street', chunk]]);

    lights.update(scene, 1, pole.x, pole.z, chunks);
    const [lamp] = scene.children as RectAreaLight[];
    expect(lamp.position.x).toBe(local.x);
    expect(lamp.intensity).toBeGreaterThan(0);

    markDestroyed(pole.x, pole.z);
    lights.update(scene, 1, pole.x, pole.z, chunks);
    expect(lamp.position.x).toBe(other.x);
    expect(scene.children).toEqual([lamp]);

    lights.update(scene, 0, pole.x, pole.z, chunks);
    expect(lamp.visible).toBeFalse();
  });

  it('keeps courtyard benches beside the path with pedestrian access from the path', () => {
    for (const alongX of [true, false]) {
      const gfx = jasmine.createSpyObj<GraphicsService>('graphics', ['init']);
      const seats: Buckets['seats'] = [];
      const bk = jasmine.createSpyObj<Buckets>('buckets', ['in', 'geo', 'quad', 'solid', 'tree', 'bush'], { seats });
      bk.in.and.callFake((_layer, build) => build());
      const lot = new Lot(3, 5, 16, 16, [1, 1], 12, false, false);
      buildCourtyard(bk, lot, gfx, { x: 3, z: 5, sx: 16, sz: 16 }, alongX, 'residential', EUROPEAN, () => 0.75, true);
      const path = lot.marks.find(mark => mark.k === 'sidewalk')!.r;
      const offset = (x: number, z: number): number => alongX ? z - path.z : x - path.x;
      expect(seats.length).toBe(2);
      for (const seat of seats) {
        expect(offset(seat.x, seat.z)).toBeLessThan(-0.65);
        expect(Math.abs(offset(seat.ax, seat.az))).toBeLessThan(0.65);
      }
    }
  });

  it('wraps one flat canopy around the street end of the front row only', () => {
    for (const onZ of [true, false]) for (const dir of [-1, 1]) for (const cornerSide of [-1, 1]) {
      const rect = { x: 0, z: 0, sx: 20, sz: 20 };
      let canopies = 0;
      const doors: number[] = [];
      shopRow({ box: () => undefined, geo: (key, geometry, x, y, z, _sx, _sy, _sz, angle) => {
        if (key === 'houseDoor' && y === SIDEWALK_H && Math.abs(Math.abs(Math.sin(angle)) - Math.SQRT1_2) < 0.001) doors.push(angle);
        if (key !== 'laBandOlive') return;
        geometry.computeBoundingBox();
        if (geometry.boundingBox!.min.y < 3.3) return;
        canopies++;
        const points = geometry.getAttribute('position');
        let street = -Infinity, side = -Infinity;
        for (let i = 0; i < points.count; i++) {
          const point = new Vector3().fromBufferAttribute(points, i).applyAxisAngle(new Vector3(0, 1, 0), angle).add(new Vector3(x, y, z));
          street = Math.max(street, dir * (onZ ? point.z : point.x));
          side = Math.max(side, cornerSide * (onZ ? point.x : point.z));
        }
        expect(street).toBeCloseTo(10.84);
        expect(side).toBeCloseTo(10.84);
      } }, { rect, cap: 12, theme: 0.6, program: 'comercial', zone: 'commercial', onZ, dir, seed: 4, cornerSide });
      expect(doors.length).toBe(1);
      expect(onZ ? Math.sin(doors[0]) : Math.cos(doors[0])).toBeCloseTo(cornerSide * Math.SQRT1_2);
      expect(onZ ? Math.cos(doors[0]) : Math.sin(doors[0])).toBeCloseTo(dir * Math.SQRT1_2);
      expect(canopies).toBe(1);
    }
  });

  it('joins the entrance wall to both edges of the corner facade', () => {
    const rect = { x: 0, z: 0, sx: 12, sz: 14 };
    for (const cornerArc of [undefined, 4]) for (const cornerSide of [-1, 1]) {
      const [a, b] = cornerArc === undefined
        ? [[6 - 2.25, 7], [6, 7 - 2.25]]
        : [[2 + 4 * Math.cos(Math.PI / 3), 3 + 4 * Math.sin(Math.PI / 3)],
           [2 + 4 * Math.cos(Math.PI / 6), 3 + 4 * Math.sin(Math.PI / 6)]];
      let joins = 0;
      buildUnit({ box: () => undefined, geo: (_key, geometry, x, y, z, sx, sy, sz, ry) => {
        if (y !== 0 || Math.abs(Math.abs(Math.sin(ry)) - Math.SQRT1_2) > 0.001) return;
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox!;
        if (bounds.max.y !== Math.fround(GROUND_H)) return;
        const axis = new Vector3(0, 1, 0);
        const edges = [bounds.min.x, bounds.max.x].map(u =>
          new Vector3(u * sx, bounds.max.y * sy, bounds.max.z * sz).applyAxisAngle(axis, ry).add(new Vector3(x, y, z)));
        for (const [u, v] of [a, b]) {
          const target = new Vector3(u * cornerSide, GROUND_H, v);
          expect(Math.min(...edges.map(edge => edge.distanceTo(target)))).toBeLessThan(0.001);
          joins++;
        }
      } }, { type: 'cornerRestaurant', rect, floors: 1, cornerSide, cornerArc }, true, 1, 4, true, true, true, EUROPEAN);
      expect(joins).toBe(2);
    }
  });
});
