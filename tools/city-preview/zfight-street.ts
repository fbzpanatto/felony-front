import * as THREE from 'three';
import { buildStreetCity } from '../../src/app/models/organic-street-city';
import type { NativeParcelAsset, NativeParcelMeasure } from '../../src/app/models/organic-district-parcels';
import type { GraphicsService } from '../../src/app/services/graphics.service';
import { measureOrganicDistrictNative } from '../../src/app/services/city/organic-district-native';
import { StreetCityChunkSource } from '../../src/app/services/city/organic-street-chunks';
import { distanceModel } from '../../src/app/services/city/building-lod';
import { CONFIG } from '../../src/app/models/constants';
import { TriangleScan } from './triangle-scan';
import { Coplanar } from './coplanar';

const SEED = process.env['SEED'] ?? '00000000000000000000000000000000';
const LIMIT = Number(process.env['CHUNKS'] ?? 40);
const MIN_AREA = Number(process.env['MIN_AREA'] ?? 0.05);
const detail = process.env['DETAIL'];
const SAME = !!process.env['SAME'];
const MAX_GAP = Number(process.env['MAX_GAP'] ?? 0.001);

const material = new THREE.MeshBasicMaterial();
const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane, roadPlane: plane },
  mat: { solid: material },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as unknown as GraphicsService;

const assets = new Map<string, NativeParcelAsset | null>();
const measure: NativeParcelMeasure = (use, seed) => {
  const key = `${use}/${seed}`;
  if (!assets.has(key)) assets.set(key, measureOrganicDistrictNative(use, seed));
  return assets.get(key)!;
};
const city = buildStreetCity(SEED, measure);
if ('status' in city) throw new Error(city.reason);
const feed = new StreetCityChunkSource(graphics, city);

const ground = process.env['GROUND'] ? new TriangleScan() : undefined;
const flora = !!process.env['FLORA'];
let plants = 0;
const totals = new Map<string, { area: number; chunks: number; gap: number; at: string }>();
const keys = [...feed.cells.keys()].sort().slice(0, LIMIT);
for (const key of keys) {
  const { i, j } = feed.cells.get(key)!;
  const work = feed.prepare(i, j, key);
  let step = work.next();
  while (!step.done) step = work.next();
  if (ground) {
    const world = new THREE.Matrix4().makeTranslation(i * CONFIG.CHUNK, 0, j * CONFIG.CHUNK);
    for (const [mat, list] of step.value.bk.b) {
      if (!/^(pilotGrass|pilotCurb|pilotPave|pilotAsphalt|pilotPaint|street|parkRock|parkGravel|parkPath|parkTile|parkWater|parkSoil|sidewalk|asphalt|curb|road|grass|lawn|paving|paint|river|water|crosswalk|apron|driveway)/i.test(mat)) continue;
      for (const { geo, matrix } of list) ground.add(mat, geo, world.clone().multiply(matrix));
    }
    continue;
  }
  if (flora) {
    const scan = new TriangleScan();
    for (const [mat, list] of step.value.bk.b) {
      if (!/^(pilotLeaf|pilotBark|tree|bush|shrub|hedge|roofPlant|parkSoil|parkRock|pilotGrass|lawn)/.test(mat)) continue;
      for (const { geo, matrix } of list) {
        scan.add(mat, process.env['FAR'] ? distanceModel(geo) ?? geo : geo, matrix, mat.startsWith('pilotLeaf') || mat.startsWith('bushCards'));
        plants++;
      }
    }
    scan.check(key);
    continue;
  }
  const finder = new Coplanar();
  let n = 0;
  for (const [mat, list] of step.value.bk.b)
    for (const entry of list) finder.add(`${mat}#${entry.color?.toString(16) ?? ''}${SAME ? `|${n++}` : ''}`, entry.geo, entry.matrix);
  const perPair = new Map<string, { area: number; at: THREE.Vector3; gap: number }>();
  for (const hit of finder.overlaps()) {
    if (hit.gap > MAX_GAP) continue;
    if (detail && new RegExp(detail).test(hit.pair) && hit.area > 0.02)
      console.log(`  ${key} a=${hit.area.toFixed(2)} gap=${(hit.gap * 1e3).toFixed(0)}mm at ${hit.point.x.toFixed(2)},${hit.point.y.toFixed(2)},${hit.point.z.toFixed(2)}  ${hit.sources}`);
    const pairKey = hit.pair.replace(/\|\d+/g, '');
    const cur = perPair.get(pairKey) ?? { area: 0, at: hit.point, gap: hit.gap };
    cur.area += hit.area;
    cur.gap = Math.min(cur.gap, hit.gap);
    perPair.set(pairKey, cur);
  }
  for (const [pair, { area, at, gap }] of perPair) {
    if (area < MIN_AREA) continue;
    const t = totals.get(pair) ?? { area: 0, chunks: 0, gap, at: `${key} @ ${at.x.toFixed(1)},${at.y.toFixed(2)},${at.z.toFixed(1)}` };
    t.gap = Math.min(t.gap, gap);
    t.area += area;
    t.chunks++;
    totals.set(pair, t);
  }
}
const rows = [...totals.entries()].sort((a, b) => b[1].area - a[1].area);
for (const [pair, t] of rows) console.log(`${t.area.toFixed(2).padStart(9)} m2 ${String(t.chunks).padStart(3)} ch ${(t.gap * 1e3).toFixed(0).padStart(2)} mm  ${pair}  first ${t.at}`);
if (ground) {
  console.log(`CHUNKS ${keys.length} GROUND ${SEED}`);
  ground.check(SEED);
} else if (flora) console.log(`CHUNKS ${keys.length} VEGETATION AND GROUND INSTANCES ${plants}`);
else console.log(`CHUNKS ${keys.length} PAIRS ${rows.length} AREA ${rows.reduce((s, [, t]) => s + t.area, 0).toFixed(1)}`);
