import * as THREE from 'three';
import { balconyPanel, doorFrame, onionDome, storefrontAwningGeo, sweptHipRoof, timberPanel, wallPanel } from './building-kit';
import { CITY_STYLES } from './styles/catalog';
import { GROUND_H, buildUnit, planRow } from './shophouse';
import { houseBody } from './house-body';
import { JAPANESE } from './styles/japanese';
import type { BuildingType } from './styles/style';

const CULTURES = [
  ['german', 'fachwerk', 'rathaus'], ['russian', 'russianBlock', 'orthodoxHall'], ['indian', 'haveli', 'chhatriHall'],
  ['chinese', 'chineseShop', 'guildHall'], ['korean', 'hanok', 'hanokHall'], ['french', 'frenchCafe', 'chateau'],
  ['portuguese', 'pombaline', 'azulejoHall'],
] as const;

describe('cultural architecture', () => {
  it('keeps regional houses within the geometry budget', () => {
    for (const style of CITY_STYLES) for (const type of style.houseTypes) {
      let triangles = 0;
      houseBody({ box: () => { triangles += 12; }, geo: (_key, geo) => { triangles += geo.index!.count / 3; } },
        { rect: { x: 0, z: 0, sx: 10, sz: 9 }, onZ: true, dir: 1, seed: 5, floors: 2, style, type });
      expect(triangles).withContext(`${style.key}/${type}`).toBeLessThan(2500);
    }
  });
  it('builds distinct, bounded buildings with each culture registered in real district mixes', () => {
    const shapes = new Set<string>();
    for (const [key, home, civic] of CULTURES) {
      const style = CITY_STYLES.find(s => s.key === key)!;
      expect(style).toBeDefined();
      for (const [type, zone] of [[home, 'residential'], [civic, 'civic']] as const) {
        const seen = new Set<BuildingType>();
        for (let seed = 0; seed < 80; seed++) for (const plan of planRow({ rect: { x: 0, z: 0, sx: 42, sz: 18 }, onZ: true, dir: 1, seed, cap: 26, program: 'comercial', theme: 0.5, zone, style })) seen.add(plan.type);
        expect(seen.has(type)).withContext(`${key}/${type}`).toBeTrue();
        const parts: string[] = [];
        let triangles = 0;
        buildUnit({
          box: (key, ...args) => { parts.push(`${key}/${args.join(',')}`); triangles += 12; },
          geo: (key, geo, ...args) => { triangles += geo.index!.count / 3; parts.push(`${key}/${geo.attributes['position'].count}/${args.join(',')}`); },
        }, { type, floors: 3, rect: { x: 0, z: 0, sx: 20, sz: 16 } }, true, 1, 9, true, true, true, style);
        expect(parts.length).withContext(type).toBeLessThan(110);
        expect(triangles).withContext(type).toBeLessThan(9000);
        shapes.add(parts.join('|'));
      }
    }
    expect(shapes.size).toBe(CULTURES.length * 2);
  });

  it('uses one ground-floor wall per Haveli side and omits unsupported balcony slabs', () => {
    const sideWalls: THREE.BufferGeometry[] = [];
    const parts: THREE.BufferGeometry[] = [];
    const style = CITY_STYLES.find(s => s.key === 'indian')!;
    buildUnit({ box: () => {}, geo: (_key, geo, x, y) => {
      parts.push(geo);
      if (x === 10 && y === 0) sideWalls.push(geo);
    } }, { type: 'haveli', floors: 3, rect: { x: 0, z: 0, sx: 20, sz: 16 } }, true, 1, 9, true, true, true, style);
    const groundPanels = [wallPanel('arched', 5, 1), wallPanel('arched', 4, 1), wallPanel('square', 5, 1)];
    expect(sideWalls.filter(geo => groundPanels.includes(geo))).toEqual([groundPanels[0]]);
    expect(parts).not.toContain(balconyPanel(5, 2, false));
  });

  it('keeps cached cultural geometry finite and roofs upright', () => {
    for (const geo of [onionDome(), sweptHipRoof(), timberPanel(4, 3)]) {
      expect(geo.index).not.toBeNull();
      for (const key of ['position', 'normal', 'uv']) expect(Array.from(geo.attributes[key].array).every(Number.isFinite)).toBeTrue();
    }
    const roof = new THREE.Mesh(sweptHipRoof(), new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster();
    const heightAt = (z: number): number => {
      ray.set(new THREE.Vector3(0, 2, z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObject(roof);
      expect(hits.length).toBeGreaterThan(0);
      return hits[0]?.point.y ?? -1;
    };
    expect(heightAt(0.02)).toBeGreaterThan(heightAt(0.45) + 0.6);
    expect(sweptHipRoof()).toBe(sweptHipRoof());
    expect(onionDome()).toBe(onionDome());
    roof.material.dispose();
  });
});

describe('Porto Norte regional frontages', () => {
  it('builds one continuous awning per French cafe across frontage variants', () => {
    const style = CITY_STYLES.find(s => s.key === 'french')!;
    for (let seed = 0; seed < 12; seed++) {
      const panels: THREE.BufferGeometry[] = [];
      buildUnit({ box: () => {}, geo: (_key, geo) => panels.push(geo) },
        { type: 'frenchCafe', floors: 3, rect: { x: 0, z: 0, sx: 12, sz: 10 } },
        true, 1, seed, true, true, true, style);
      expect(panels.filter(g => g === storefrontAwningGeo()).length).toBe(1);
    }
  });

  it('separates the Portuguese shopfront sign and awning and keeps homes free of protruding balconies', () => {
    const style = CITY_STYLES.find(s => s.key === 'portuguese')!;
    const plan = { type: 'pombaline', floors: 3, rect: { x: 0, z: 0, sx: 16, sz: 10 } } as const;
    let awnings = 0;
    let neonSigns = 0;
    for (let seed = 0; seed < 24; seed++) {
      let signBottom = Infinity;
      let awningTop = -Infinity;
      buildUnit({
        box: (key, _x, y, z, _sx, height) => {
          if (z <= 5 || !(key.includes('Plate') || ['centralCornice', 'centralOlive', 'laBandOlive', 'centralBlue'].includes(key))) return;
          signBottom = y - height / 2;
          expect(y + height / 2).toBeLessThan(GROUND_H - 0.1);
        },
        geo: (key, geo, _x, y, _z, width, rise) => {
          expect(key).not.toBe('euIron');
          if (key.startsWith('shopNeon')) neonSigns++;
          if (geo !== storefrontAwningGeo()) return;
          geo.computeBoundingBox();
          awningTop = y + geo.boundingBox!.max.y * rise;
          expect(width).toBeLessThan(10);
          awnings++;
        },
      }, { ...plan, zone: 'commercial' }, true, 1, seed, true, true, true, style);
      expect(Number.isFinite(signBottom)).toBeTrue();
      expect(signBottom - awningTop).toBeGreaterThan(0.07);
    }
    expect(awnings).toBeGreaterThan(0);
    expect(neonSigns).toBeGreaterThan(0);
    const railings: number[] = [];
    buildUnit({
      box: () => {},
      geo: (key, _geo, _x, _y, z) => { if (key === 'euIron') railings.push(z); },
    }, { ...plan, zone: 'residential' }, true, 1, 4, true, true, true, style);
    expect(railings).toEqual([]);
  });

  it('alternates European shopfronts and residential doors on narrow gables', () => {
    const style = CITY_STYLES.find(s => s.key === 'european')!;
    const uses = new Set<string>();
    for (let seed = 0; seed < 16; seed++) {
      let door = false;
      buildUnit({ box: () => {}, geo: (_key, geo) => { if (geo === doorFrame()) door = true; } },
        { type: 'gabled', floors: 3, rect: { x: 0, z: 0, sx: 8, sz: 14 } }, true, 1, seed, true, true, true, style);
      uses.add(door ? 'residential' : 'shop');
    }
    expect(uses).toEqual(new Set(['shop', 'residential']));
  });

  it('uses the configured Chinese tiles consistently on both hall roofs', () => {
    const style = CITY_STYLES.find(s => s.key === 'chinese')!;
    for (const type of ['guildHall', 'chineseShop'] as const) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 18; seed++) {
        const tiles: string[] = [];
        buildUnit({ box: () => {}, geo: (key, geo) => {
          if (geo === sweptHipRoof()) tiles.push(key);
        } }, { type, floors: 3, rect: { x: 0, z: 0, sx: 16, sz: 15 } }, true, 1, seed, true, true, true, style);
        expect(tiles.length).toBe(type === 'guildHall' ? 2 : 1);
        expect(new Set(tiles).size).toBe(1);
        seen.add(tiles[0]);
      }
      expect(seen).toEqual(new Set(style.tileRoofs));
    }
  });

  it('generates veranda apartments alongside havelis in Indian residential rows', () => {
    const style = CITY_STYLES.find(s => s.key === 'indian')!;
    const rect = { x: 0, z: 0, sx: 40, sz: 16 };
    const seen = new Set<BuildingType>();
    for (let seed = 0; seed < 80; seed++) {
      for (const plan of planRow({ rect, onZ: true, dir: 1, seed, cap: 22, program: 'residencial', theme: 0.6, zone: 'residential', style })) seen.add(plan.type);
    }
    expect(seen.has('haveli')).toBeTrue();
    expect(seen.has('apartment')).toBeTrue();
    const doors: number[] = [];
    buildUnit({ box: () => {}, geo: (key, _geo, _x, y) => { if (key === 'houseDoor') doors.push(y); } },
      { type: 'apartment', floors: 4, rect }, true, 1, 3, true, true, true, style);
    expect(doors.length).toBe(4);
  });
});
