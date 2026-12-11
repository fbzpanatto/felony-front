import { interiorGeo, letterRow, Placer, signIndex, storefrontAwningGeo, type InteriorKind, type SignWord } from './building-kit';
import { retailDisplay } from './market-vila-display';
import { outlinedSign } from './market-vila-sign';
import { buildUnit, type ShopPlan } from './shophouse';
import { LATIN } from './styles/latin';
import { fascia, GROUND_H, type Job } from './facade-parts';
import { JAPANESE } from './styles/japanese';

describe('storefront pilot', () => {
  it('uses the approved lettering for storefronts across regional styles', () => {
    const signs = [['PADARIA', 'PÃO DA LUZ'], ['CAFE', 'CAFÉ'], ['MERCADO', 'MERCADO VILA']] as const;
    for (const style of [LATIN, JAPANESE]) for (const [word, label] of signs) {
      let seen = 0;
      const p = new Placer({
        box: () => undefined,
        geo: (_key, geometry, _x, y) => {
          expect(geometry).toBe(outlinedSign(label));
          expect(y).toBeLessThan(GROUND_H);
          seen++;
        },
      }, { x: 0, z: 0, sx: 14, sz: 12 }, true, 1, 5);
      const [wall, trim] = style.walls[0];
      const job: Job = { p, style, h: 10, floors: 3, wall, trim, accent: trim, left: true, right: true, back: true, freeLeft: true, freeRight: true };
      fascia(job, 12, 3.4, 'shopCream', 'shopPlateDark', signIndex(word), 0.5);
      expect(seen).toBe(1);
    }
  });

  it('keeps the retail label on the ground floor of mixed-use towers', () => {
    const labels: number[] = [];
    const words = ['PÃO DA LUZ', 'CAFÉ', 'MERCADO VILA', 'LIVROS DO BAIRRO', 'FARMA', 'LANCHES', 'LANCHONETE', 'PIZZA', 'FLORES', 'BAR', 'OFICINA'] as const;
    const glyphs = new Set(words.flatMap(word => [outlinedSign(word), outlinedSign(word, false)]));
    buildUnit({
      box: () => undefined,
      geo: (_key, geometry, _x, y) => { if (glyphs.has(geometry)) labels.push(y); },
    }, { type: 'pencil', rect: { x: 0, z: 0, sx: 14, sz: 12 }, floors: 5 }, true, 1, 9, true, true, true, {
      ...LATIN,
      sign: (word, vertical) => {
        const geometry = letterRow(word, vertical);
        glyphs.add(geometry);
        return geometry;
      },
    });
    expect(labels.length).toBe(1);
    expect(labels.every(y => y < GROUND_H)).toBeTrue();
  });

  it('deepens street displays without growing the glazed core budget', () => {
    const plan: ShopPlan = { type: 'pencil', rect: { x: 0, z: 0, sx: 14, sz: 12 }, floors: 4, streetFrontage: true };
    const measure = (reservationGeometry: boolean) => {
      let glassTriangles = 0;
      let inset = 0;
      buildUnit({
        box: (key) => { if (key === 'shopGlass') glassTriangles += 12; },
        geo: (key, geometry, _x, y, z) => {
          if (key === 'shopGlass') glassTriangles += geometry.getIndex()!.count / 3;
          if (key !== 'shopFrame' || y !== 0 || z < 6) return;
          geometry.computeBoundingBox();
          inset = 6 - (z + geometry.boundingBox!.max.z);
        },
      }, { ...plan, reservationGeometry }, true, 1, 88 * 7, true, true, true, LATIN);
      return { glassTriangles, inset };
    };
    const reserved = measure(true);
    const finished = measure(false);
    expect(finished.inset - reserved.inset).toBeGreaterThan(0.1);
    expect(finished.glassTriangles).toBeLessThanOrEqual(reserved.glassTriangles);
  });
  it('fits the outline lettering and deeper shop displays into the existing parts', () => {
    const words: readonly SignWord[] = ['CAFE', 'MERCADO', 'PADARIA', 'FARMA', 'LANCHES', 'LANCHONETE', 'PIZZA', 'LIVROS', 'FLORES', 'BAR', 'OFICINA'];
    for (const word of words) {
      expect(outlinedSign(word).getIndex()!.count).withContext(word).toBeLessThan(letterRow(signIndex(word), false).getIndex()!.count);
    }
    const displays: readonly [Exclude<InteriorKind, 'lobby'>, SignWord][] = [
      ['goods', 'MERCADO'], ['goods', 'FARMA'], ['books', 'LIVROS'], ['tables', 'CAFE'], ['tables', 'BAR'], ['tables', 'PIZZA'],
      ['counter', 'PADARIA'], ['plants', 'FLORES'],
    ];
    for (const [kind, word] of displays) {
      const previous = interiorGeo(kind, 1, 2).reduce((total, geometry) => total + geometry.getIndex()!.count, 0);
      const parts = retailDisplay(kind, word, 1);
      expect(parts.length).toBe(2);
      expect(parts.reduce((total, geometry) => total + geometry.getIndex()!.count, 0)).withContext(word).toBeLessThanOrEqual(previous);
      parts[0].computeBoundingBox();
      expect(parts[0].boundingBox!.max.z - parts[0].boundingBox!.min.z).withContext(word).toBeGreaterThan(0.24);
    }
  });

  it('keeps the reference market within the approved pilot geometry budget', () => {
    const counts = { triangles: 0, instances: 0 };
    let recededDoor = false;
    buildUnit({
      proceduralOnly: true,
      box: () => { counts.triangles += 12; counts.instances++; },
      geo: (key, geometry, x, y, z, _sx, _sy, _sz, yaw) => {
        counts.triangles += geometry.getIndex()!.count / 3;
        counts.instances++;
        if (key === 'houseDoor' && yaw > 0.7 && yaw < 0.9) {
          expect(y).toBeCloseTo(0.2);
          expect(x + z).toBeLessThan(9.4);
          recededDoor = true;
        }
      },
    }, { type: 'cornerRestaurant', storefrontPilot: 'market', rect: { x: 0, z: 1, sx: 12, sz: 12 }, floors: 2, cornerSide: 1 },
    true, 1, 9, false, true, true, { ...LATIN, walls: [['laBrick', 'laTrimConcrete']] });
    expect(counts.triangles).toBeLessThanOrEqual(1498);
    expect(counts.instances).toBeLessThanOrEqual(47);
    expect(recededDoor).toBeTrue();
  });

  it('sets villa doors behind the wall and varies the entrance without sidewalk posts', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const plan: ShopPlan = { type: 'gardenVilla', rect: { x: 0, z: 0, sx: 16, sz: 14 }, floors: 2 };
      let door = false;
      buildUnit({
        box: (key, _x, y, z, _w, height) => {
          expect(key === 'shopSteel' && z > 7 && y < 2 && height > 2).toBeFalse();
        },
        geo: (key, _geometry, x, y, z) => {
          if (key !== 'houseDoor' || y > 0.22 || z < 0) return;
          door = true;
          positions.add(x);
          expect(z).toBeLessThan(6.35);
        },
      }, plan, true, 1, seed, true, true, true, LATIN);
      expect(door).toBeTrue();
    }
    expect(positions.size).toBe(2);
  });

  it('fits each building triangle budget with a single awning across the new block', () => {
    const shops: readonly [ShopPlan, boolean, number, boolean, boolean][] = [
      [{ type: 'shop', storefrontPilot: 'bakery', rect: { x: 0, z: 0, sx: 11, sz: 12 }, floors: 2 }, true, 11, true, false],
      [{ type: 'cornerRestaurant', storefrontPilot: 'market', rect: { x: 0, z: 0, sx: 12, sz: 12 }, floors: 2, cornerSide: 1 }, true, 9, false, true],
      [{ type: 'shop', storefrontPilot: 'bookshop', rect: { x: 0, z: 0, sx: 12, sz: 10.5 }, floors: 2 }, false, 19, true, false],
    ];
    let pieceDelta = 0;
    for (const [plan, onZ, seed, left, right] of shops) {
      const measure = (variant: ShopPlan): { triangles: number; pieces: number; awnings: number } => {
        const counts = { triangles: 0, pieces: 0, awnings: 0 };
        buildUnit({
          proceduralOnly: true,
          box: () => { counts.triangles += 12; counts.pieces++; },
          geo: (_key, geometry) => {
            counts.triangles += geometry.getIndex()!.count / 3;
            counts.pieces++;
            if (geometry === storefrontAwningGeo()) counts.awnings++;
          },
        }, variant, onZ, 1, seed, left, right, true, LATIN);
        return counts;
      };
      const original = measure({ ...plan, storefrontPilot: 'legacy' });
      const pilot = measure(plan);
      const storefront = plan.storefrontPilot!;
      expect(pilot.triangles).withContext(storefront).toBeLessThanOrEqual(original.triangles);
      expect(pilot.awnings).withContext(storefront).toBe(storefront === 'bakery' ? 1 : 0);
      pieceDelta += pilot.pieces - original.pieces;
    }
    expect(pieceDelta).toBeLessThanOrEqual(0);
  });
});
