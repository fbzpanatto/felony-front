import { MeshStandardMaterial } from 'three';
import { drain } from '../../city/street-pacer';
import { roadTerrain } from '../../places/real-road/road-mesh';
import { switchbackTerrain } from './switchback-terrain';
import { EDGE_INSET, RAIL_OFFSET } from '../../places/real-road/real-road';
import { mountainRoute } from './campos-route';
import { loadTrack } from './mountain-tracks';

describe('Serra do Rio do Rastro', () => {
  beforeAll(() => loadTrack('rastro'));

  it('keeps the upper bank below the pavement of the lower switchback', () => {
    const road = switchbackTerrain(mountainRoute('rastro', 'down'));
    const lower = road.sections.filter(s => s.meters >= 2050 && s.meters <= 2110);
    const material = new MeshStandardMaterial();
    const size = 160, { x, z } = lower[Math.floor(lower.length / 2)].p;
    const rect = { ix: Math.floor(x / size), iz: Math.floor(z / size), sizeX: size, sizeZ: size };
    const { floor, mesh } = drain(roadTerrain(road, rect, material));
    let gap = Infinity;
    for (const { p, tx, tz, radius } of lower) {
      for (const d of [-radius, radius]) gap = Math.min(gap, p.y - floor(p.x + tz*d, p.z - tx*d));
    }
    mesh.geometry.dispose();
    material.dispose();
    expect(gap).toBeGreaterThan(.1);
  });

  it('reverses the same road and keeps both lanes and guardrails clear through every hairpin', () => {
    const laneWidth = 4.16;
    const down = mountainRoute('rastro', 'down'), up = mountainRoute('rastro', 'up');
    expect(down.course.length).toBeCloseTo(6683, 0);
    expect(up.course.length).toBeCloseTo(down.course.length, 3);
    for (const axis of [0, 1]) expect(down.course.start[axis]).toBeCloseTo(up.course.gates.at(-1)![axis], 6);
    const summit = down.telemetry(...down.course.start)!, base = up.telemetry(...up.course.start)!;
    expect(summit.altitude - base.altitude).toBeCloseTo(663, 0);
    expect(summit.km).toBeCloseTo(0, 2);
    expect(base.km).toBeCloseTo(6.76, 2);
    for (const route of [down, up]) {
      expect(route.layout.every(l => l.lanes === 2 && l.travelLanes === 1 && l.divider === 0 && l.radius === laneWidth + EDGE_INSET)).toBeTrue();
      let paint = Infinity, wall = Infinity, folds = 0;
      for (let i = 1; i < route.rails.length - 1; i++) {
        const a = route.sections[i], b = route.sections[i + 1];
        const x = (a.p.x + b.p.x) / 2, z = (a.p.z + b.p.z) / 2;
        const scale = Math.hypot(a.tx + b.tx, a.tz + b.tz) / 2;
        paint = Math.min(paint, (a.radius - EDGE_INSET) * scale);
        for (const edge of route.rails[i]) {
          if (edge.dx * (b.p.x - a.p.x) + edge.dz * (b.p.z - a.p.z) <= 0) folds++;
          const distance = Math.abs((x - edge.x) * edge.dz - (z - edge.z) * edge.dx) / Math.sqrt(edge.lengthSq);
          // The opposite approach can be closer than the section that owns this rail.
          const nearest = route.sample(edge.x + edge.dx / 2, edge.z + edge.dz / 2);
          wall = Math.min(wall, distance, nearest.offset);
        }
      }
      expect(folds).toBe(0);
      expect(paint).toBeGreaterThan(laneWidth - .02);
      expect(wall).toBeGreaterThan(laneWidth + EDGE_INSET + RAIL_OFFSET - .03);
    }
  });
});
