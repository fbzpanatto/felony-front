import { Mesh, Raycaster, Vector3 } from 'three';
import { CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from './central-office';
import { cityBatch } from '../graphics/facade-lookup';
import { CENTRAL_OFFICE_GLASS } from '../graphics/glass-surface';
import { CENTRAL_OFFICE_LIGHT, NIGHT_CITY_BATCHES } from '../graphics/pilot-night';
import { buildUnit } from './shophouse';
import { LATIN } from './styles/latin';

describe('Central Office pilot', () => {
  it('stays within the triangle and instance budgets of the same office lot', () => {
    const count = (centralOfficePilot: boolean) => {
      const result = { triangles: 0, instances: 0 };
      buildUnit({
        proceduralOnly: true,
        box: () => { result.instances++; result.triangles += 12; },
        geo: (_key, geo) => {
          result.instances++;
          result.triangles += geo.getIndex()!.count / 3;
        },
      }, { type: 'office', rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot },
      true, 1, 9, true, true, true, LATIN);
      return result;
    };
    const original = count(false);
    const pilot = count(true);
    expect(pilot.triangles).toBeLessThanOrEqual(original.triangles);
    expect(pilot.instances).toBeLessThanOrEqual(original.instances);
  });

  it('gives the three ground-floor interiors usable depth behind transparent glazing', () => {
    const depths: number[] = [];
    let panes = 0;
    buildUnit({
      box: () => undefined,
      geo: (key, geometry) => {
        if (key === CENTRAL_OFFICE_GLASS) panes = geometry.getIndex()!.count / 6;
        if (key !== 'centralFloor') return;
        const points = geometry.getAttribute('position');
        for (let i = 0; i < points.count; i += 4) {
          const frontX = (points.getX(i) + points.getX(i + 1)) / 2;
          const frontZ = (points.getZ(i) + points.getZ(i + 1)) / 2;
          const backX = (points.getX(i + 2) + points.getX(i + 3)) / 2;
          const backZ = (points.getZ(i + 2) + points.getZ(i + 3)) / 2;
          depths.push(Math.hypot(frontX - backX, frontZ - backZ));
        }
      },
    }, { type: 'office', rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true },
    true, 1, 9, true, true, true, LATIN);
    expect(depths.length).toBe(3);
    expect(Math.min(...depths)).toBeGreaterThan(4.5);
    expect(panes).toBe(3);
    expect(cityBatch({ atlas: {} }, CENTRAL_OFFICE_GLASS))
      .toEqual({ key: CENTRAL_OFFICE_GLASS, shadow: false });
  });

  it('closes the ledge from above and routes baked light to the night batches', () => {
    const ledge: Mesh[] = [];
    const lit = new Set<string>();
    buildUnit({
      box: () => undefined,
      geo: (key, geometry) => {
        if (key === 'centralCornice' || key === 'centralStone') ledge.push(new Mesh(geometry));
        if (NIGHT_CITY_BATCHES.has(key)) lit.add(key);
      },
    }, { type: 'office', rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true },
    true, 1, 9, true, true, true, LATIN);
    for (const [x, z] of [[-9, 9.8], [0, 9.8], [9.2, 6.8], [-12.05, 10.05]]) {
      const ray = new Raycaster(new Vector3(x, 4.5, z), new Vector3(0, -1, 0), 0, 0.4);
      expect(ray.intersectObjects(ledge).length).withContext(`${x}, ${z}`).toBeGreaterThan(0);
    }
    expect(lit).toEqual(new Set(['windowGlow', CENTRAL_OFFICE_LIGHT]));
    expect(cityBatch({ atlas: {} }, CENTRAL_OFFICE_LIGHT))
      .toEqual({ key: CENTRAL_OFFICE_LIGHT, shadow: false });
  });
});
