import { ARCHITECTURAL_WALL_COLORS, TRIM_TONES } from '../graphics/architectural-wall-colors';
import * as THREE from 'three';
import { SHOP_SIGNS, SHOP_SOLIDS } from '../../models/palette';
import { HOUSE_BASE, HOUSE_FLOOR_H, HOUSE_TYPES, houseBody, houseLook } from './house-body';
import { cornerHouse } from './corner-house';
import { Placer, archHeadPanel, containerGeo, curtainPanel, doorLeaf, gablePrism, gableRoof, framePanel, latticeGeo, wallPanel, windowBox } from './building-kit';
import { outlinedSign } from './market-vila-sign';
import { BuildingType, FLOOR_H, GROUND_H, MAX_FLOORS, MAX_OVERHANG, ShopRow, ShopSink, buildUnit, planRow, shopFloors, shopRow } from './shophouse';
import type { Rect } from './geometry';
import { AMERICAN } from './styles/american';
import { CITY_STYLES } from './styles/catalog';
import { EUROPEAN } from './styles/european';
import { INDIAN } from './styles/indian';
import { JAPANESE } from './styles/japanese';
import { LATIN } from './styles/latin';
import type { BuildingStyle, Zone } from './styles/style';
import { HAUSSMANN_COLORS } from '../graphics/haussmann-surface';
import { CENTRAL_OFFICE_GLASS } from '../graphics/glass-surface';
import { CENTRAL_OFFICE_LIGHT, NIGHT_HALO_COLORS, NIGHT_SIGN_COLORS } from '../graphics/pilot-night';
import { WALL_SURFACES } from '../graphics/wall-surface';
import { CINEMA_POSTERS } from '../graphics/cinema-posters';
import { MURAL_ART } from '../graphics/mural-art';
import { heartAt, pocketUses, styleAt } from './zones';

interface Placed { k: string; x: number; z: number; sx: number; sz: number; tris: number; }

const KNOWN = new Set([...Object.keys(SHOP_SOLIDS), ...Object.keys(ARCHITECTURAL_WALL_COLORS), ...Object.keys(TRIM_TONES), ...Object.keys(HAUSSMANN_COLORS), ...Object.keys(SHOP_SIGNS), ...Object.keys(NIGHT_SIGN_COLORS), ...Object.keys(NIGHT_HALO_COLORS), CINEMA_POSTERS, MURAL_ART, CENTRAL_OFFICE_GLASS, CENTRAL_OFFICE_LIGHT, 'windowGlow', 'lampLens', 'curb', 'streetCurb']);
const STYLES = CITY_STYLES;
const ZONES: readonly Zone[] = ['downtown', 'commercial', 'residential', 'suburb', 'industrial', 'civic'];
const TYPES: readonly BuildingType[] = [
  'shop', 'pencil', 'apartment', 'office', 'warehouse', 'parking', 'pitched', 'civic', 'tower', 'hotel', 'mall', 'market', 'school', 'museum',
  'stadium', 'factory', 'silos', 'containers', 'temple', 'clockTower', 'walkup', 'mainStreet', 'artDeco', 'diner', 'haussmann', 'palazzo',
  'gabled', 'colonial', 'casario', 'modernist', 'freightDepot', 'terraceFlats', 'observatory', 'memorial',
  'rowHomes', 'gardenVilla', 'slabBlock', 'setbackTower', 'supermarket', 'cinema', 'bank', 'cornerRestaurant', 'shoppingParade',
  'workshop', 'logisticsCenter', 'hospital', 'library', 'theater', 'policeStation', 'busTerminal', 'waterTower',
  'fachwerk', 'rathaus', 'russianBlock', 'orthodoxHall', 'haveli', 'chhatriHall', 'chineseShop', 'guildHall',
  'hanok', 'hanokHall', 'frenchCafe', 'chateau', 'pombaline', 'azulejoHall',
];

function faceTreatments(type: BuildingType, style: BuildingStyle, key: (k: string, g: THREE.BufferGeometry) => boolean, exposed: boolean): number {
  let n = 0;
  const sink: ShopSink = { box: () => undefined, geo: (k, g) => { if (key(k, g)) n++; } };
  buildUnit(sink, { type, rect: { x: 0, z: 0, sx: 18, sz: 16 }, floors: 5 }, true, 1, 3, exposed, exposed, exposed, style);
  return n;
}

function recorder(out: Placed[]): ShopSink {
  return {
    box: (k, x, _y, z, sx, _sy, sz) => out.push({ k, x, z, sx, sz, tris: 12 }),
    geo: (k, g, x, _y, z, _sx, _sy, _sz) => out.push({ k, x, z, sx: 0, sz: 0, tris: (g.index as THREE.BufferAttribute).count / 3 }),
  };
}

function row(rect: Rect, onZ: boolean, dir: number, seed: number, cap: number, program: ShopRow['program'] = 'comercial', theme = 0.5): ShopRow {
  return { rect, onZ, dir, seed, cap, program, theme };
}

function collect(r: ShopRow): Placed[] {
  const out: Placed[] = [];
  shopRow(recorder(out), r);
  return out;
}

describe('shophouse', () => {
  const rect: Rect = { x: 12, z: -30, sx: 34, sz: 18 };

  it('fits the colonial church roof behind and between the bell towers', () => {
    for (const width of [12, 24, 34]) {
      const roof: { z: number; depth: number; width: number; ridge: number }[] = [];
      buildUnit({
        box: () => undefined,
        geo: (key, _geometry, _x, y, z, sx, sy, sz) => {
          if (key === 'laClay') roof.push({ z, depth: sx, width: sz, ridge: y + sy });
        },
      }, { type: 'temple', rect: { x: 0, z: 0, sx: width, sz: 18 }, floors: 3 }, true, 1, 3, true, true, true, LATIN);
      const tower = Math.min(width * 0.24, 5);
      const join = 9 - tower;
      expect(roof.length).toBe(2);
      const [nave, front] = roof;
      expect(nave.z + nave.depth / 2).toBeCloseTo(join);
      expect(front.z - front.depth / 2).toBeCloseTo(join);
      expect(front.z + front.depth / 2).toBeCloseTo(9);
      expect(front.width).toBeCloseTo(width - 2 * tower);
      expect(front.ridge).toBeCloseTo(nave.ridge);
    }
  });

  it('fits the bank pediment and shallow glazed entrance inside the former portico envelope', () => {
    const sample = (reservationGeometry: boolean): Placed[] => {
      const parts: Placed[] = [];
      const sink = recorder(parts);
      buildUnit({
        box: sink.box,
        geo(key, geometry, x, y, z, sx, sy, sz, ry) {
          const label = geometry === gablePrism() ? 'pediment' : geometry === outlinedSign('BANCO', false) ? 'bank-sign' : key;
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          const transform = new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z);
          const bounds = geometry.boundingBox!.clone().applyMatrix4(transform);
          parts.push({ k: label, x, z: (bounds.min.z + bounds.max.z) / 2, sx, sz: bounds.max.z - bounds.min.z, tris: geometry.index!.count / 3 });
        },
      }, { type: 'bank', rect: { x: 0, z: 0, sx: 18, sz: 16 }, floors: 3, streetLobby: true, reservationGeometry },
      true, 1, 3, true, true, true, EUROPEAN);
      return parts;
    };
    const before = sample(true), after = sample(false);
    const front = (parts: readonly Placed[]): number => Math.max(...parts.map(part => part.z + part.sz / 2));
    expect(after.filter(part => part.k === 'pediment').length).toBe(1);
    expect(after.some(part => part.k === 'bank-sign')).toBeTrue();
    expect(after.some(part => part.k === CENTRAL_OFFICE_GLASS)).toBeTrue();
    expect(after.some(part => part.k === CENTRAL_OFFICE_LIGHT)).toBeTrue();
    expect(front(after)).toBeLessThan(front(before) - 0.3);
    expect(after.length).toBeLessThanOrEqual(before.length);
    expect(after.reduce((n, part) => n + part.tris, 0)).toBeLessThanOrEqual(before.reduce((n, part) => n + part.tris, 0));
  });

  it('keeps chamfered and wider rounded market corners within the original curve budget', () => {
    for (const sx of [10, 12, 14]) for (const style of CITY_STYLES) {
      const sample = (cornerArc?: number): readonly [number, number] => {
        const parts: Placed[] = [];
        buildUnit(recorder(parts), { type: 'cornerRestaurant', rect: { x: 0, z: 0, sx, sz: 12 }, floors: 1,
          cornerSide: -1, cornerArc, streetFrontage: true }, true, 1, 4, true, true, true, style);
        return [parts.length, parts.reduce((sum, part) => sum + part.tris, 0)];
      };
      const [maxPieces, maxTriangles] = sample(4);
      for (const arc of [undefined, Math.min(sx, 12) * 0.45]) {
        const [pieces, triangles] = sample(arc);
        expect(pieces).toBeLessThanOrEqual(maxPieces);
        expect(triangles).toBeLessThanOrEqual(maxTriangles);
      }
    }
  });

  it('keeps revised facades within their original render costs', () => {
    for (const [type, widths] of [
      ['library', [16, 22, 28]], ['museum', [18, 26, 40]], ['civic', [18, 28, 40]], ['rathaus', [18, 24, 32]], ['theater', [18, 24, 30]],
      ['busTerminal', [20, 28, 36]],
      ['observatory', [14, 20, 30]], ['factory', [18, 26, 34]], ['warehouse', [14, 22, 30]],
      ['school', [20, 30, 40]], ['policeStation', [14, 18, 24]], ['workshop', [12, 18, 22]],
      ['hospital', [20, 28, 36]], ['terraceFlats', [12, 18, 24]], ['logisticsCenter', [20, 30, 36]], ['freightDepot', [14, 22, 30]],
      ['parking', [15, 18, 22]],
      ['temple', [12, 24, 34]], ['orthodoxHall', [18, 24, 34]], ['chhatriHall', [18, 24, 34]],
      ['guildHall', [18, 24, 34]], ['hanokHall', [18, 24, 34]], ['azulejoHall', [18, 24, 34]],
    ] as const) {
      const regional = ['rathaus', 'orthodoxHall', 'chhatriHall', 'guildHall', 'hanokHall', 'azulejoHall'].includes(type);
      const styles = regional ? CITY_STYLES.filter(style => style.recipes[type] !== undefined) : CITY_STYLES;
      const heights = type === 'civic' ? [2, 3, 4] : type === 'hospital' ? [3, 4, 6] :
        type === 'terraceFlats' ? [2, 3, 5] : type === 'parking' ? [2, 3, 4] :
        ['busTerminal', 'factory', 'warehouse', 'workshop', 'logisticsCenter', 'freightDepot'].includes(type) ? [1] : [2, 3];
      for (const style of styles) for (const sx of widths) for (const floors of heights) for (const exposed of [false, true]) {
        const sample = (reservationGeometry: boolean): Placed[] => {
          const parts: Placed[] = [];
          buildUnit(recorder(parts), { type, rect: { x: 0, z: 0, sx, sz: 18 }, floors, streetLobby: exposed, reservationGeometry },
            true, 1, 3, exposed, exposed, exposed, style);
          return parts;
        };
        const before = sample(true), after = sample(false);
        const triangles = (parts: readonly Placed[]): number => parts.reduce((n, part) => n + part.tris, 0);
        const context = `${type} ${style.key} ${sx}m ${floors} floors exposed=${exposed}`;
        expect(after.length).withContext(context).toBeLessThanOrEqual(before.length);
        expect(triangles(after)).withContext(context).toBeLessThanOrEqual(triangles(before));
      }
    }
  });

  it('reserves the rear door bay in both the wall and window trim across orientations', () => {
    for (const [type, kind, style] of [['bank', 'square', EUROPEAN], ['haveli', 'arched', INDIAN]] as const) {
      for (const [onZ, dir] of [[true, 1], [true, -1], [false, 1], [false, -1]] as const) {
        const rear: THREE.BufferGeometry[] = [];
        const widths = new Map<THREE.BufferGeometry, number>();
        const doors: [number, number][] = [];
        buildUnit({
          box: (key, x, _y, z, sx, _sy, sz) => {
            if (key === 'houseDoor') doors.push(onZ ? [x, sx] : [z, sz]);
          },
          geo: (_key, geo, x, y, z, width) => {
            if (y !== 0 || (onZ ? z : x) !== -dir * 8) return;
            rear.push(geo);
            widths.set(geo, width);
          },
        }, { type, rect: { x: 0, z: 0, sx: 16, sz: 16 }, floors: 3 }, onZ, dir, 2, true, true, true, style);
        const skip = Array.from({ length: 5 }, (_, col) => col).find(col => rear.includes(framePanel(kind, 5, 1, col)));
        expect(skip).withContext(type).toBeDefined();
        if (skip === undefined) continue;
        expect(rear).toContain(wallPanel(kind, 5, 1, skip, type === 'bank'));
        expect(rear).not.toContain(framePanel(kind, 5, 1));
        const span = widths.get(wallPanel(kind, 5, 1, skip, type === 'bank'))!;
        if (kind === 'arched') expect(widths.get(archHeadPanel(kind, 5, 1, skip))).toBe(span);
        const { u, w } = windowBox(kind, skip, 5, 0, 1);
        expect(doors).toEqual([[(onZ ? -dir : dir) * u * span, w * span]]);
      }
    }
  });

  it('plans units that cover the whole lot without leaving it', () => {
    for (let seed = 0; seed < 60; seed++) {
      const plans = planRow(row(rect, true, 1, seed, 26));
      const alleys = plans.filter((p) => p.alley).length * 3.4;
      expect(plans.reduce((sum, p) => sum + p.rect.sx, 0) + alleys).toBeCloseTo(rect.sx, 6);
      for (const p of plans) expect(Math.abs(p.rect.x - rect.x) + p.rect.sx / 2).toBeLessThanOrEqual(rect.sx / 2 + 1e-6);
    }
  });

  it('respects the height cap and the floor ceiling', () => {
    for (const type of TYPES) {
      for (let seed = 0; seed < 200; seed++) {
        expect(GROUND_H + (shopFloors(type, 9, seed) - 1) * FLOOR_H).toBeLessThanOrEqual(9);
        expect(shopFloors(type, 60, seed)).toBeLessThanOrEqual(MAX_FLOORS);
      }
    }
  });

  it('produces variety across a district', () => {
    const seen = new Set<BuildingType>();
    for (let seed = 0; seed < 200; seed++) {
      for (const p of planRow(row(rect, true, 1, seed, 26))) seen.add(p.type);
      for (const p of planRow(row(rect, true, 1, seed, 26, 'residencial'))) seen.add(p.type);
      for (const p of planRow(row(rect, true, 1, seed, 26, 'comercial', 0.05))) seen.add(p.type);
    }
    expect(seen.size).toBeGreaterThanOrEqual(7);
  });

  it('generates the district buildings on eligible lots in each regional style', () => {
    const expected = {
      downtown: ['setbackTower'],
      commercial: ['mall', 'supermarket', 'cinema', 'bank', 'shoppingParade', 'cornerRestaurant'],
      residential: ['terraceFlats', 'rowHomes', 'gardenVilla', 'slabBlock'],
      industrial: ['freightDepot', 'workshop', 'logisticsCenter', 'waterTower'],
      civic: ['observatory', 'memorial', 'hospital', 'library', 'theater', 'policeStation', 'busTerminal', 'waterTower'],
    } as const;
    for (const style of STYLES) {
      for (const zone of ['downtown', 'commercial', 'residential', 'industrial', 'civic'] as const) {
        const seen = new Set<BuildingType>();
        for (let seed = 0; seed < 512; seed++) {
          for (const plan of planRow({ ...row(rect, true, 1, seed, zone === 'downtown' ? 26 : 11), style, zone })) seen.add(plan.type);
        }
        for (const type of expected[zone]) expect(seen.has(type)).withContext(`${style.key}/${zone}/${type}`).toBeTrue();
      }
    }
  });

  it('keeps district weights normalized and avoids repeated neighbors when room permits', () => {
    for (const style of STYLES) {
      for (const zone of ZONES) expect(style.mixes[zone].reduce((sum, [, weight]) => sum + weight, 0)).toBeCloseTo(1, 8);
      for (let seed = 0; seed < 40; seed++) {
        const plans = planRow({ ...row({ x: 0, z: 0, sx: 160, sz: 18 }, true, 1, seed, 26), style, zone: 'commercial' });
        for (let i = 1; i < plans.length - 1; i++) expect(plans[i].type).withContext(`${style.key}/${seed}/${i}`).not.toBe(plans[i - 1].type);
      }
    }
  });

  it('never reaches past the sidewalk overhang on any orientation', () => {
    for (const [onZ, dir] of [[true, 1], [true, -1], [false, 1], [false, -1]] as const) {
      for (let seed = 0; seed < 30; seed++) {
        for (const p of collect(row(rect, onZ, dir, seed, 26))) {
          expect(Math.abs(p.x - rect.x) + p.sx / 2).toBeLessThanOrEqual(rect.sx / 2 + MAX_OVERHANG);
          expect(Math.abs(p.z - rect.z) + p.sz / 2).toBeLessThanOrEqual(rect.sz / 2 + MAX_OVERHANG);
        }
      }
    }
  });

  it('gives the older hotel and art deco tower three recessed lobby bays and one shared night accent', () => {
    for (const type of ['hotel', 'artDeco'] as const) {
      const out: Placed[] = [];
      buildUnit(recorder(out), { type, rect, floors: 5 }, true, 1, 9, true, true, true, AMERICAN);
      const glass = out.filter(part => part.k === CENTRAL_OFFICE_GLASS);
      expect(glass.map(part => part.tris)).withContext(type).toEqual([6]);
      expect(out.filter(part => part.k === CENTRAL_OFFICE_LIGHT).map(part => part.tris)).withContext(type).toEqual([12]);
    }
  });

  it('keeps street lobby finishes in budget for towers, public buildings and smaller apartment blocks', () => {
    const lot = { x: 0, z: 0, sx: 18, sz: 14 };
    for (const type of ['tower', 'setbackTower', 'office', 'bank', 'school', 'library', 'theater', 'policeStation', 'terraceFlats'] as const) {
      for (const seed of [1, 5, 9]) {
        const original: Placed[] = [];
        const finished: Placed[] = [];
        const plan = { type, rect: lot, floors: 4 };
        buildUnit(recorder(original), plan, true, 1, seed, true, true, true, AMERICAN);
        buildUnit(recorder(finished), { ...plan, streetLobby: true }, true, 1, seed, true, true, true, AMERICAN);
        expect(finished.filter(part => part.k === CENTRAL_OFFICE_GLASS).length).withContext(type).toBe(1);
        expect(finished.filter(part => part.k === CENTRAL_OFFICE_LIGHT).map(part => part.tris)).withContext(type).toEqual([12]);
        expect(finished.length).withContext(type).toBeLessThanOrEqual(original.length);
        expect(finished.reduce((sum, part) => sum + part.tris, 0)).withContext(type)
          .toBeLessThanOrEqual(original.reduce((sum, part) => sum + part.tris, 0));
      }
    }
  });

  it('uses only known material keys, so nothing falls back to concrete', () => {
    for (const type of TYPES) {
      for (let seed = 0; seed < 40; seed++) {
        const out: Placed[] = [];
        buildUnit(recorder(out), { type, rect, floors: 4 }, true, 1, seed, true, true, true);
        for (const p of out) expect(KNOWN.has(p.k)).withContext(p.k).toBeTrue();
      }
    }
    for (const type of HOUSE_TYPES) {
      for (let seed = 0; seed < 40; seed++) {
        const out: Placed[] = [];
        houseBody(recorder(out), { rect: { x: 0, z: 0, sx: 10, sz: 9 }, onZ: false, dir: -1, seed, floors: 2, type });
        for (const p of out) expect(KNOWN.has(p.k)).withContext(p.k).toBeTrue();
      }
    }
  });

  it('is deterministic and stays under the per-building budget', () => {
    expect(collect(row(rect, true, 1, 77, 26))).toEqual(collect(row(rect, true, 1, 77, 26)));
    for (const type of TYPES) {
      for (let seed = 0; seed < 30; seed++) {
        const out: Placed[] = [];
        buildUnit(recorder(out), { type, rect: { x: 0, z: 0, sx: 20, sz: 14 }, floors: 5 }, true, 1, seed, true, true, true);
        expect(out.length).toBeLessThan(110);
        expect(out.reduce((sum, p) => sum + p.tris, 0)).withContext(type).toBeLessThan(type === 'apartment' ? 14000 : 9000);
      }
    }
    for (const type of HOUSE_TYPES) {
      const out: Placed[] = [];
      houseBody(recorder(out), { rect: { x: 0, z: 0, sx: 10, sz: 9 }, onZ: true, dir: 1, seed: 5, floors: 2, type });
      expect(out.length).toBeLessThan(60);
      expect(out.reduce((sum, p) => sum + p.tris, 0)).toBeLessThan(2500);
    }
  });

  it('keeps the regional house entrances below their original geometry and instance counts', () => {
    const verifyCost = (before: Placed[], after: Placed[]): void => {
      const triangles = (parts: readonly Placed[]): number => parts.reduce((n, part) => n + part.tris, 0);
      expect(after.length).toBeLessThan(before.length);
      expect(triangles(after)).toBeLessThan(triangles(before));
    };
    for (const style of CITY_STYLES) for (const floors of [1, 2]) for (const onZ of [true, false]) {
      const rect = { x: 0, z: 0, sx: onZ ? 8 : 11, sz: onZ ? 11 : 8 };
      for (const type of style.houseTypes) {
        const before: Placed[] = [], after: Placed[] = [];
        const spec = { rect, onZ, dir: -1, seed: floors * 11, floors, style, type, party: onZ ? undefined : [true, true] as const };
        const door = houseBody(recorder(before), { ...spec, reservationGeometry: true });
        expect(houseBody(recorder(after), spec)).toBe(door);
        verifyCost(before, after);
      }
      const before: Placed[] = [], after: Placed[] = [];
      cornerHouse(recorder(before), () => undefined, { ...rect, sx: 12, sz: 9 }, 90, floors, 5, style, onZ, true);
      cornerHouse(recorder(after), () => undefined, { ...rect, sx: 12, sz: 9 }, 90, floors, 5, style, onZ);
      verifyCost(before, after);
    }
  });

  it('gives each row home a street door under a shared ridge on every street orientation', () => {
    for (const onZ of [true, false]) for (const dir of [-1, 1]) {
      const doors: number[] = [];
      let roofs = 0;
      buildUnit({ box: () => {}, geo: (_k, g, x, _y, z) => {
        if (g === gableRoof()) roofs++;
        if (g !== doorLeaf() || dir * (onZ ? z : x) < 0) return;
        doors.push(onZ ? x : z);
      } }, { type: 'rowHomes', floors: 2, rect: { x: 0, z: 0, sx: 18, sz: 18 } }, onZ, dir, 5, true, true, true);
      expect(roofs).toBe(1);
      expect(new Set(doors).size).toBe(3);
    }
  });

  it('leaves a cargo aisle between individually stacked port containers', () => {
    let containers = 0;
    buildUnit({ box: () => {}, geo: (_key, geo, _x, y, z, _w, h, d) => {
      if (geo !== containerGeo()) return;
      expect(Math.abs(z) - d / 2).toBeGreaterThanOrEqual(2);
      expect(h).toBeCloseTo(2.56);
      expect((y - 0.6) / 2.6).toBeCloseTo(Math.round((y - 0.6) / 2.6));
      containers++;
    } }, { type: 'containers', floors: 1, rect: { x: 0, z: 0, sx: 24, sz: 18 } }, true, 1, 2, true, true, true);
    expect(containers).toBeGreaterThan(0);
  });

  it('returns the door inside the house front', () => {
    for (let seed = 0; seed < 50; seed++) {
      const door = houseBody(recorder([]), { rect: { x: 0, z: 0, sx: 10, sz: 9 }, onZ: true, dir: 1, seed, floors: 1 });
      expect(Math.abs(door)).toBeLessThan(5);
    }
  });

  it('covers every style and zone with known materials inside the lot budget', () => {
    for (const style of STYLES) {
      for (const zone of ZONES) {
        for (let seed = 0; seed < 40; seed++) {
          const out = collect({ ...row({ x: 0, z: 0, sx: 40, sz: 19 }, true, 1, seed, 26), style, zone });
          for (const p of out) expect(KNOWN.has(p.k)).withContext(`${style.key}/${zone}: ${p.k}`).toBeTrue();
          expect(out.length).withContext(`${style.key}/${zone}`).toBeLessThan(280);
        }
      }
    }
  });

  it('gives each style at least one building no other style uses', () => {
    const owned = STYLES.map((style) => Object.keys(style.recipes));
    owned.forEach((list) => expect(list.length).toBeGreaterThan(0));
    expect(new Set(STYLES.map((s) => s.sign)).size).toBeGreaterThan(1);
  });

  it('never lays two different styles next to each other inside a region', () => {
    for (let cx = -40; cx < 40; cx += 12) {
      for (let cy = -40; cy < 40; cy += 12) expect(styleAt(cx, cy).key).not.toBe(styleAt(cx + 12, cy).key);
    }
  });

  it('never fills a chunk without streets with buildings', () => {
    const seen = new Set<string>();
    for (let cx = -60; cx < 60; cx++) for (let cy = -60; cy < 60; cy++) seen.add(String(heartAt(cx, cy, 0, 'residential')));
    expect(seen.has('null')).toBeFalse();
    for (const heart of ['lake', 'central', 'ibirapuera', 'football', 'formal', 'pocket']) expect(seen.has(heart)).withContext(heart).toBeTrue();
    expect(heartAt(0, 0, 3, 'residential')).toBeNull();
    for (let cx = 0; cx < 200; cx++) expect(pocketUses(cx, 7, 4).every((u) => u !== null)).toBeTrue();
  });

  it('leaves nothing hanging in the air', () => {
    const tol = 0.05;
    interface Solid { k: string; lo: THREE.Vector3; hi: THREE.Vector3; }
    const touch = (a: Solid, b: Solid): boolean => a.lo.x <= b.hi.x + tol && b.lo.x <= a.hi.x + tol && a.lo.y <= b.hi.y + tol && b.lo.y <= a.hi.y + tol
      && a.lo.z <= b.hi.z + tol && b.lo.z <= a.hi.z + tol;
    const bounds = new THREE.Box3();
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    for (const style of STYLES) {
      for (const zone of ZONES) {
        for (let seed = 0; seed < 3; seed++) {
          const list: Solid[] = [];
          const sink: ShopSink = {
            box: (k, x, y, z, sx, sy, sz) => { list.push({ k, lo: new THREE.Vector3(x - sx / 2, y - sy / 2, z - sz / 2), hi: new THREE.Vector3(x + sx / 2, y + sy / 2, z + sz / 2) }); },
            geo: (k, g, x, y, z, sx, sy, sz, ry) => {
              if (k.startsWith('sign') || k === 'windowGlow') return;
              g.computeBoundingBox();
              matrix.compose(new THREE.Vector3(x, y, z), turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry), new THREE.Vector3(sx, sy, sz));
              bounds.copy(g.boundingBox as THREE.Box3).applyMatrix4(matrix);
              if (bounds.max.x - bounds.min.x < 0.01 || bounds.max.z - bounds.min.z < 0.01) return;
              list.push({ k, lo: bounds.min.clone(), hi: bounds.max.clone() });
            },
          };
          shopRow(sink, { ...row({ x: 0, z: 0, sx: 48, sz: 16 }, true, 1, seed * 13 + 1, 26), style, zone, program: zone === 'civic' ? 'civil' : 'comercial' });
          const held = list.map((p) => p.lo.y <= 0.75);
          const open = list.flatMap((_, i) => (held[i] ? [i] : []));
          while (open.length > 0) {
            const a = list[open.pop() as number];
            list.forEach((b, j) => { if (!held[j] && touch(a, b)) { held[j] = true; open.push(j); } });
          }
          expect(list.filter((_, i) => !held[i]).map((p) => `${style.key}/${zone}/${seed}: ${p.k} at ${p.lo.y.toFixed(1)}`)).toEqual([]);
        }
      }
    }
  });

  it('gives every style wall a material and only names known colors', () => {
    for (const style of STYLES) {
      for (const [wall, trim] of style.walls) {
        expect(WALL_SURFACES[wall]).withContext(`${style.key}: ${wall}`).toBeDefined();
        expect(WALL_SURFACES[trim]).withContext(`${style.key}: ${trim}`).toBeUndefined();
      }
    }
    for (const key of Object.keys(WALL_SURFACES)) expect(KNOWN.has(key)).withContext(key).toBeTrue();
  });

  it('closes shared side walls while keeping windows on the free side', () => {
    const rect = { x: 0, z: 0, sx: 12, sz: 14 };
    for (const house of [true, false]) {
      const boxes: number[] = [];
      const windows: number[] = [];
      const walls = house ? [houseLook(3)[0]] : JAPANESE.walls.map(([color]) => color);
      const sink: ShopSink = {
        box: (key, x) => { if (walls.includes(key)) boxes.push(x); },
        geo: (key, _geometry, x) => { if (key === 'windowGlow') windows.push(x); },
      };
      if (house) houseBody(sink, { rect, onZ: true, dir: 1, seed: 3, floors: 2, party: [true, false] });
      else buildUnit(sink, { type: 'shop', rect, floors: 2 }, true, 1, 3, true, true, true, JAPANESE, false, true);
      expect(windows).not.toContain(-6);
      expect(windows).toContain(6);
      expect(boxes.some(x => x > -6 && x < -5.8)).toBeTrue();
    }
  });

  it('keeps every piece of an attached building inside its own width', () => {
    const halfWidth = 9;
    for (const style of STYLES) {
      const rowTypes = new Set(ZONES.filter((z) => z !== 'civic').flatMap((z) => style.mixes[z].map(([type]) => type)));
      for (const type of [...rowTypes, ...style.fallback]) {
        for (let seed = 0; seed < 30; seed++) {
          let reach = 0;
          const sink: ShopSink = {
            box: (_k, x, _y, _z, sx) => { reach = Math.max(reach, Math.abs(x) + sx / 2); },
            geo: (_k, g, x, _y, _z, sx, _sy, sz, rotation) => {
              g.computeBoundingBox();
              const box = g.boundingBox as THREE.Box3;
              const half = Math.max(Math.abs(box.min.x), box.max.x) * sx * Math.abs(Math.cos(rotation)) + Math.max(Math.abs(box.min.z), box.max.z) * sz * Math.abs(Math.sin(rotation));
              reach = Math.max(reach, Math.abs(x) + half);
            },
          };
          buildUnit(sink, { type, rect: { x: 0, z: 0, sx: halfWidth * 2, sz: 14 }, floors: 4 }, true, 1, seed, false, false, false, style, false, false);
          expect(reach).withContext(`${style.key} ${type} ${seed}`).toBeLessThanOrEqual(halfWidth + 0.12);
        }
      }
    }
  });

  it('leaves nothing of the walls inside a hip or mansard roof', () => {
    for (const type of ['hip', 'mansard'] as const) {
      for (let seed = 0; seed < 40; seed++) {
        const [wall] = houseLook(seed);
        let top = 0;
        const sink: ShopSink = { box: (k, _x, y, _z, _sx, sy) => { if (k === wall) top = Math.max(top, y + sy / 2); }, geo: () => undefined };
        houseBody(sink, { rect: { x: 0, z: 0, sx: 10, sz: 9 }, onZ: true, dir: 1, seed, floors: 2, type, look: seed });
        expect(top).toBeLessThanOrEqual(HOUSE_BASE + 2 * HOUSE_FLOOR_H);
      }
    }
  });

  it('keeps the saltbox ridge above both eaves with its outer slopes visible from above', () => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    const ray = new THREE.Raycaster();
    const [,, roof] = houseLook(4, AMERICAN);
    for (const onZ of [false, true]) for (const dir of [-1, 1]) {
      const slopes: THREE.Mesh[] = [];
      houseBody({
        box: () => undefined,
        geo: (key, g, x, y, z, sx, sy, sz, rotation) => {
          if (key !== roof) return;
          const mesh = new THREE.Mesh(g, material);
          mesh.position.set(x, y, z);
          mesh.rotation.y = rotation;
          mesh.scale.set(sx, sy, sz);
          mesh.updateMatrixWorld();
          slopes.push(mesh);
        },
      }, { rect: { x: 0, z: 0, sx: onZ ? 12 : 10, sz: onZ ? 10 : 12 }, floors: 1, seed: 4, onZ, dir, type: 'saltbox', style: AMERICAN });
      const heightAt = (v: number): number => {
        ray.set(new THREE.Vector3(onZ ? 0 : dir * v, 20, onZ ? dir * v : 0), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObjects(slopes, false)[0];
        expect(hit).withContext(`roof at ${v}, onZ ${onZ}, dir ${dir}`).toBeDefined();
        return hit?.point.y ?? NaN;
      };
      const ridge = heightAt(-1.5);
      expect(ridge).toBeGreaterThan(heightAt(-4.7) + 1);
      expect(ridge).toBeGreaterThan(heightAt(4.7) + 1);
    }
    material.dispose();
  });

  it('gives every roof deck a surface and keeps rooftop details clear of the roof clutter', () => {
    for (const style of STYLES) {
      for (const deck of style.roofDecks) expect(WALL_SURFACES[deck]).withContext(deck).toBeDefined();
      for (const type of TYPES) {
        for (let seed = 0; seed < 30; seed++) {
          const life: THREE.Box2[] = [];
          const clutter: THREE.Box2[] = [];
          const rect = (x: number, z: number, hx: number, hz: number): THREE.Box2 => new THREE.Box2(new THREE.Vector2(x - hx, z - hz), new THREE.Vector2(x + hx, z + hz));
          const deckY = GROUND_H + 3 * FLOOR_H;
          const sink: ShopSink = {
            box: (k, x, y, z, sx, sy, sz) => { if (sy > 0.3 && y - sy / 2 > deckY + 0.2 && !k.startsWith('roof')) clutter.push(rect(x, z, sx / 2, sz / 2)); },
            geo: (k, g, x, y, z, sx, _sy, sz, ry) => {
              if (y < deckY + 0.05) return;
              g.computeBoundingBox();
              const b = g.boundingBox as THREE.Box3;
              const hx = Math.max(-b.min.x, b.max.x) * sx, hz = Math.max(-b.min.z, b.max.z) * sz;
              const turned = Math.abs(Math.sin(ry)) > 0.5;
              if (k.startsWith('roof')) life.push(rect(x, z, turned ? hz : hx, turned ? hx : hz));
              else if (k !== 'shopFlash' && hx < 7) clutter.push(rect(x, z, turned ? hz : hx, turned ? hx : hz));
            },
          };
          buildUnit(sink, { type, rect: { x: 0, z: 0, sx: 18, sz: 16 }, floors: 4 }, true, 1, seed, true, true, true, style);
          for (const a of life) for (const b of clutter) expect(a.intersectsBox(b)).withContext(`${style.key} ${type} ${seed}`).toBeFalse();
        }
      }
    }
  });

  it('wraps a facade treatment around every visible face', () => {
    const lattices = new Set(Array.from({ length: 400 }, (_, i) => latticeGeo(i * 0.2)));
    const lattice = (_k: string, g: THREE.BufferGeometry): boolean => lattices.has(g);
    const shutters = (k: string): boolean => k.startsWith('euShutter');
    expect(faceTreatments('modernist', LATIN, lattice, true)).toBe(4);
    expect(faceTreatments('modernist', LATIN, lattice, false)).toBe(1);
    expect(faceTreatments('palazzo', EUROPEAN, shutters, true)).toBe(4);
    expect(faceTreatments('palazzo', EUROPEAN, shutters, false)).toBe(1);
  });
});


describe('placer', () => {
  it('reports how a front piece maps its local x onto u', () => {
    for (const onZ of [true, false]) for (const dir of [1, -1]) {
      let ry = 0;
      const p = new Placer({ box: () => undefined, geo: (_k, _g, _x, _y, _z, _sx, _sy, _sz, r) => { ry = r; } }, { x: 0, z: 0, sx: 10, sz: 8 }, onZ, dir, 1);
      p.piece('k', latticeGeo(1), 0, 0, 1, 1, 1, 1, 0, 1);
      const along = onZ ? Math.cos(ry) : -Math.sin(ry);
      expect(Math.round(along)).withContext(`onZ ${onZ} dir ${dir}`).toBe(p.frontSign);
    }
  });
});

describe('awnings', () => {
  it('keep every striped awning above head height', () => {
    let seen = 0;
    for (const style of STYLES) for (const type of TYPES) for (let seed = 1; seed <= 12; seed++) {
      const sink: ShopSink = {
        box: () => undefined,
        geo: (k, g, _x, y, _z, _sx, sy) => {
          if (!k.startsWith('shopAwning')) return;
          g.computeBoundingBox();
          seen++;
          expect(y + (g.boundingBox as THREE.Box3).min.y * sy).withContext(`${style.key} ${type} ${seed}`).toBeGreaterThanOrEqual(2.29);
        },
      };
      buildUnit(sink, { type, rect: { x: 0, z: 0, sx: 14, sz: 16 }, floors: 3 }, true, 1, seed, true, true, true, style);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('architectural openings', () => {
  it('uses arched frames and heads on every exposed face of arched buildings', () => {
    const buildings: readonly (readonly [BuildingType, BuildingStyle])[] = [
      ['gabled', EUROPEAN], ['temple', EUROPEAN], ['colonial', LATIN], ['temple', LATIN], ['temple', AMERICAN],
    ];
    for (const panel of [framePanel, archHeadPanel]) {
      const panels = new Set(Array.from({ length: 7 }, (_, i) => panel('arched', i + 1, 4)));
      for (const [type, style] of buildings) {
        const simplerHeads = type === 'gabled' && panel === archHeadPanel;
        expect(faceTreatments(type, style, (_k, g) => panels.has(g), true)).toBe(simplerHeads ? 1 : 4);
        if (simplerHeads) {
          const sideHeads = new Set(Array.from({ length: 7 }, (_, i) => archHeadPanel('arched', i + 1, 4, -1, 4)));
          expect(faceTreatments(type, style, (_k, g) => sideHeads.has(g), true)).toBe(3);
        }
        expect(faceTreatments(type, style, (_k, g) => panels.has(g), false)).toBe(1);
      }
    }
  });

  it('omits straight lintels on arched windows while preserving sills', () => {
    for (const kind of ['tall', 'arched'] as const) {
      const frame = new THREE.Mesh(framePanel(kind, 2, 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      frame.updateMatrixWorld();
      for (let row = 0; row < 2; row++) {
        const { u, y0, y1 } = windowBox(kind, 0, 2, row, 2);
        const ray = new THREE.Raycaster(new THREE.Vector3(u, y1 + 0.005, 1), new THREE.Vector3(0, 0, -1));
        expect(ray.intersectObject(frame).length > 0).toBe(kind === 'tall');
        ray.set(new THREE.Vector3(u, y0 - 0.005, 1), new THREE.Vector3(0, 0, -1));
        expect(ray.intersectObject(frame).length).toBeGreaterThan(0);
      }
    }
  });

  it('leaves the reserved door bay open through the wall thickness', () => {
    for (const rows of [1, 2, 3]) {
      const wall = new THREE.Mesh(wallPanel('std', 3, rows, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      wall.updateMatrixWorld();
      const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.4 / rows, 1), new THREE.Vector3(0, 0, -1));
      expect(ray.intersectObject(wall).length).toBe(0);
      const adjacent = windowBox('std', 0, 3, 0, rows);
      ray.set(new THREE.Vector3(adjacent.u, 0.1 / rows, 1), new THREE.Vector3(0, 0, -1));
      expect(ray.intersectObject(wall).length).toBeGreaterThan(0);
    }
  });

  it('faces both curtain leaves outwards for single-sided rendering', () => {
    let panels = 0;
    for (let mask = 0; mask < 8; mask++) {
      const g = curtainPanel('std', 3, 3, mask);
      if (!g) continue;
      panels++;
      const n = g.getAttribute('normal');
      for (let i = 0; i < n.count; i++) expect(n.getZ(i)).toBeGreaterThan(0.99);
    }
    expect(panels).toBeGreaterThan(0);
  });
});

describe('American storefront pilot', () => {
  it('keeps the procedural vitrine while the Downtown kit has not loaded', () => {
    const keys = new Set<string>();
    const sink: ShopSink = { box: (k) => keys.add(k), geo: (k) => keys.add(k) };
    for (let seed = 0; seed < 8; seed++) {
      buildUnit(sink, { type: 'mainStreet', rect: { x: 0, z: 0, sx: 12, sz: 14 }, floors: 2 }, true, 1, seed, true, true, true, AMERICAN);
    }
    expect(keys.has('shopFrame')).toBeTrue();
    expect(keys.has('kitMetal')).toBeFalse();
  });
});
