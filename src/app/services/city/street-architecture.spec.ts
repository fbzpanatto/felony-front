import { BoxGeometry, PlaneGeometry } from 'three';
import type { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { framePanel, wallPanel } from './building-kit';
import { commercialReworkMeshes, COMMERCIAL_REWORKS } from './commercial-reworks';
import { buildUnit } from './shophouse';
import { streetArchitecture, streetArchitecturePart } from './street-architecture';
import { LATIN } from './styles/latin';

describe('street architecture', () => {
  it('keeps legacy facade atlas coordinates and tints the actual render entry', () => {
    const uv = [0.25, 0.5, 0.125, 0.125] as [number, number, number, number];
    const bk = new Buckets({
      geo: { box: new BoxGeometry(), plane: new PlaneGeometry() },
      cityBatch: () => ({ key: 'facade', shadow: true, uvRect: uv }),
    } as unknown as GraphicsService);
    const look = streetArchitecture('office', 'downtown', false, 9, 'american');
    bk.architecture = part => streetArchitecturePart(part, look);
    bk.box('facade_8', 0, 1, 0, 2, 2, 2);
    expect(bk.b.get('facade')?.[0].uvRect).toEqual(uv);
    expect(bk.b.get('facade')?.[0].color).toBeDefined();
  });

  it('keeps distinctive roofs, timber and tiles in the regional finishes', () => {
    const geometry = new BoxGeometry();
    const core = streetArchitecture('hanokHall', 'civic', false, 1, 'korean');
    const china = streetArchitecture('guildHall', 'civic', false, 1, 'chinese');
    const portugal = streetArchitecture('azulejoHall', 'civic', false, 1, 'portuguese');
    expect(['houseRoofSlate', 'houseRoofBrown', 'amRoofDark']).toContain(streetArchitecturePart({ key: 'houseRoofSlate', geo: geometry }, core).key);
    expect(streetArchitecturePart({ key: 'cnTimberRed', geo: geometry }, china).key).toBe('cnTimberRed');
    expect(['ptTileBlue', 'ptTileGreen']).toContain(streetArchitecturePart({ key: 'ptTileBlue', geo: geometry }, portugal).key);
  });

  it('keeps brick and plaster distinct across ordinary commercial facades', () => {
    const geo = new BoxGeometry();
    for (let seed = 1; seed <= 12; seed++) {
      const shop = streetArchitecture('shop', 'commercial', false, seed, 'european');
      const corner = streetArchitecture('cornerRestaurant', 'commercial', false, seed, 'european');
      expect(shop.profile).toBe(corner.profile);
      const brick = streetArchitecturePart({ key: 'euDutchBrick', geo }, shop);
      const plaster = streetArchitecturePart({ key: 'euWallLime', geo }, shop);
      expect(brick.key).toBe('euDutchBrick');
      expect(plaster.key).not.toBe(brick.key);
      expect(plaster.geo).toBe(geo);
    }
  });

  it('keeps the geometry budget and treats factories, churches and homes by program', () => {
    const frame = framePanel('std', 4, 3);
    const wall = wallPanel('std', 4, 3);
    const industrial = streetArchitecture('factory', 'industrial', false, 1);
    const parish = streetArchitecture('temple', 'civic', false, 1);
    const home = streetArchitecture('gardenVilla', 'suburb', true, 1);
    const office = streetArchitecture('office', 'downtown', false, 1);
    expect(industrial.profile).toBe('industrial');
    expect(parish.sacred).toBeTrue();
    expect(home.domestic).toBeTrue();
    expect(office.profile).toBe('modern');
    for (const look of [industrial, parish, home, office]) {
      const trim = streetArchitecturePart({ key: 'laTrimConcrete', geo: frame }, look);
      const body = streetArchitecturePart({ key: 'laBrick', geo: wall }, look);
      expect(trim.geo).not.toBe(frame);
      expect(trim.geo.getIndex()!.count).toBe(frame.getIndex()!.count);
      expect(body.geo.getIndex()!.count).toBe(wall.getIndex()!.count);
      expect(streetArchitecturePart({ key: 'windowGlow', geo: wall.clone() }, look).key).toBe('windowGlow');
    }
  });

  it('keeps both versions of each commercial model below its original budget', () => {
    for (const model of ['hotel', 'tower', 'mall'] as const) {
      let triangles = 0, instances = 0;
      buildUnit({
        proceduralOnly: true,
        box: () => { triangles += 12; instances++; },
        geo: (_key, geometry) => { triangles += geometry.getIndex()!.count / 3; instances++; },
      }, COMMERCIAL_REWORKS[model], true, 1, 9, true, true, true, LATIN);
      for (const architectural of [false, true]) {
        const meshes = commercialReworkMeshes(model, architectural);
        const size = [...meshes.values()].reduce((sum, geo) => sum + geo.getIndex()!.count / 3, 0);
        expect(size).withContext(model).toBeLessThanOrEqual(triangles);
        expect(meshes.size).withContext(model).toBeLessThanOrEqual(instances);
      }
    }
  });
});
