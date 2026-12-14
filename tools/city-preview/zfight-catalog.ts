import * as THREE from 'three';
import { SIDEWALK_H } from '../../src/app/models/city-levels';
import { visibleGeometry } from '../../src/app/services/city/building-kit/placer';
import { distanceModel } from '../../src/app/services/city/building-lod';
import { COMMERCIAL_REWORKS, commercialReworkMeshes, type CommercialModel } from '../../src/app/services/city/commercial-reworks';
import { CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from '../../src/app/services/city/central-office';
import { cornerHouse } from '../../src/app/services/city/corner-house';
import { houseBody } from '../../src/app/services/city/house-body';
import { buildUnit, floorsOf, sizeOf, type ShopSink } from '../../src/app/services/city/shophouse';
import { CITY_STYLES } from '../../src/app/services/city/styles/catalog';
import type { BuildingType, Zone } from '../../src/app/services/city/styles/style';
import { Coplanar, type Overlap } from './coplanar';

const box = new THREE.BoxGeometry();
const lot = new THREE.PlaneGeometry(64, 64).rotateX(-Math.PI / 2);
const types = new Set<BuildingType>();
const counts = new Map<string, { count: number; sample: Overlap; id: string }>();
let cases = 0;

function audit(id: string, draw: (sink: ShopSink) => void, ground = 0): void {
  const scan = new Coplanar(true);
  const geo: ShopSink['geo'] = (key, source, x, y, z, sx, sy, sz, ry = 0) => {
    const full = visibleGeometry(source);
    const mesh = process.env['FAR'] ? distanceModel(full) ?? full : full;
    scan.add(key, mesh, new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z));
  };
  draw({ proceduralOnly: true, geo, slab: (...args) => geo(...args, 0),
    box: (key, ...args) => geo(key, box, ...args, 0) });
  scan.add('lot', lot, new THREE.Matrix4().makeTranslation(0, ground, 0));
  cases++;
  for (const hit of scan.overlaps()) {
    const row = counts.get(hit.pair);
    if (!row || hit.area > row.sample.area) counts.set(hit.pair, { count: (row?.count ?? 0) + 1, sample: hit, id });
    else row.count++;
  }
}

const rect = { x: 0, z: 0, sx: 12, sz: 14 };
for (const style of CITY_STYLES) {
  const programs = new Map<BuildingType, Zone>();
  for (const [zone, mix] of Object.entries(style.mixes)) {
    for (const [type] of mix) if (!programs.has(type)) programs.set(type, zone as Zone);
  }
  for (const type of Object.keys(style.recipes) as BuildingType[]) if (!programs.has(type)) programs.set(type, 'civic');
  programs.set('stadium', 'civic');
  for (const [i, seed] of [1, 9, 18].entries()) {
    for (const [type, zone] of programs) {
      types.add(type);
      const plan = { type, zone, rect: { ...rect, sx: sizeOf(type)[i % 2], sz: 17 }, floors: floorsOf(type)[i % 2],
        streetFrontage: true, streetLobby: i !== 2 };
      audit(`${style.key}/${type}/${seed}`, sink => buildUnit(sink, plan, true, 1, seed, true, true, true, style));
    }
    const floors = i % 2 + 1;
    audit(`${style.key}/cornerRestaurant/${seed}`, sink => buildUnit(sink, {
      type: 'cornerRestaurant', zone: 'commercial', rect, floors: 1, cornerSide: i === 1 ? -1 : 1,
      cornerArc: i === 2 ? undefined : 4, streetFrontage: true,
    }, true, 1, seed, true, true, true, style));
    for (const type of style.houseTypes) audit(`${style.key}/${type}/${seed}`, sink =>
      houseBody(sink, { rect, type, floors, onZ: true, dir: 1, seed, style }), SIDEWALK_H);
    for (const rounded of [true, false]) audit(`${style.key}/corner/${seed}/${rounded}`, sink =>
      cornerHouse(sink, () => {}, rect, 60 + 30 * i, floors, seed, style, rounded));
  }
}
audit('centralOffice', sink => buildUnit(sink, { type: 'office', zone: 'downtown', rect: CENTRAL_OFFICE_RECT,
  floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true }, true, 1, 1, true, true, true, CITY_STYLES[0]));
for (const model of Object.keys(COMMERCIAL_REWORKS) as CommercialModel[]) for (const variant of [true, false]) {
  audit(`${model}/${variant}`, sink => {
    for (const [key, mesh] of commercialReworkMeshes(model, variant)) sink.geo(key, mesh, 0, 0, 0, 1, 1, 1, 0);
  });
}
for (const { count, sample, id } of [...counts.values()].sort((a, b) => b.sample.area - a.sample.area)) {
  console.log(id, count, sample.pair, sample.area.toFixed(5), sample.point.toArray().map(n => n.toFixed(3)).join(','), sample.sources);
}
console.log('Cases', cases, 'programs', types.size, 'pairs', counts.size);
if (counts.size) process.exitCode = 1;
