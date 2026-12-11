import { CITY_STYLES } from '../../src/app/services/city/styles/catalog';
import * as THREE from 'three';
import { SHOP_SIGNS } from '../../src/app/models/palette';
import { WALL_SURFACES, wallSurfaceShader } from '../../src/app/services/graphics/wall-surface';
import { loadFacadeSurface } from '../../src/app/services/graphics/facade-surface';
import { BuildingType, ShopPlan, ShopSink, buildUnit, shopRow } from '../../src/app/services/city/shophouse';
import { HOUSE_TYPES, houseBody } from '../../src/app/services/city/house-body';
import { cornerHouse } from '../../src/app/services/city/corner-house';
import { AMERICAN } from '../../src/app/services/city/styles/american';
import { EUROPEAN } from '../../src/app/services/city/styles/european';
import { JAPANESE } from '../../src/app/services/city/styles/japanese';
import { LATIN } from '../../src/app/services/city/styles/latin';
import type { BuildingStyle } from '../../src/app/services/city/styles/style';
import { GOLDEN_HOUR } from '../../src/app/models/daytime';
import { PILOT_EXPOSURE, PILOT_FOG_DENSITY, PILOT_SUN_DIR, makePilotDaylight, pilotRooms, samplePilotDaylight } from '../../src/app/models/pilot-daylight';
import { applyIsoFrustum, createSceneLights } from '../../src/app/services/graphics/scene-rig';
import { CONFIG } from '../../src/app/models/constants';
import { SIDEWALK_H } from '../../src/app/models/city-levels';
import { Faces } from '../../src/app/services/city/building-kit';
import { cityBatch } from '../../src/app/services/graphics/facade-lookup';
import { CINEMA_POSTERS, CINEMA_POSTER_ASSET, cinemaPosterMaterial } from '../../src/app/services/graphics/cinema-posters';
import { MURAL_ART, MURAL_ASSET, muralMaterial } from '../../src/app/services/graphics/mural-art';
import { CENTRAL_OFFICE_LIGHT, NIGHT_SIGN_COLORS, centralOfficeLightMaterial, pilotNightUniforms, pilotWindowGlow } from '../../src/app/services/graphics/pilot-night';
import { buildBlockPilot, checkBlockPilotBudget } from './block-pilot';
import { CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from '../../src/app/services/city/central-office';
import { CENTRAL_OFFICE_GLASS, centralOfficeGlassMaterial } from '../../src/app/services/graphics/glass-surface';

import { COMMERCIAL_REWORKS, commercialReworkMeshes } from '../../src/app/services/city/commercial-reworks';
import { streetArchitecture, streetArchitecturePart } from '../../src/app/services/city/street-architecture';

const query = new URLSearchParams(location.search);
const mode = query.get('mode') ?? 'street';
const centralPreview = mode === 'centralOffice';
const commercialPreview = mode === 'commercialRework';
const cornerPreview = mode === 'storefrontPilot' || mode === 'blockPilot' || mode === 'marketReference' || centralPreview;
const WIDTH = Number(query.get('w') ?? 1040);
const HEIGHT = Number(query.get('h') ?? 634);
const hour = query.get('time') ?? 'afternoon';
const LIGHT: Record<string, { sun: number; sunI: number; sky: number; gnd: number; hemi: number; pos: [number, number, number]; bg: number }> = {
  day: { sun: 0xfff3dc, sunI: 2.64, sky: 0xbfd8ff, gnd: 0x66728c, hemi: 5.76, pos: [-40, 60, -30], bg: 0x8aa0b8 },
  afternoon: { sun: 0xffe2c4, sunI: Number(query.get('sun') ?? 2.5), sky: 0xcfd6e0, gnd: 0x7f7a78, hemi: Number(query.get('hemi') ?? 2.3), pos: [75, 42, 60], bg: 0x6a5a58 },
  golden: { sun: 0xffb866, sunI: Number(query.get('sun') ?? 2.8), sky: 0xf2c9a0, gnd: 0x8a6a5c, hemi: Number(query.get('hemi') ?? 3.4), pos: [90, 32, 55], bg: 0x8a5a48 },
  night: { sun: 0x33406b, sunI: 0.18, sky: 0xbfd8ff, gnd: 0x66728c, hemi: 2.16, pos: [50, 40, 30], bg: 0x0b1020 },
};
const legacy = query.get('light') === 'legacy';
const HOURS: Record<string, number> = { day: 11, afternoon: 15.5, golden: GOLDEN_HOUR, night: 22 };
const gameHour = HOURS[hour] ?? Number(hour);
const daylight = samplePilotDaylight(gameHour, makePilotDaylight());
const isNight = legacy ? hour === 'night' : daylight.street > 0.5;
pilotNightUniforms.uRooms.value = pilotRooms(gameHour);
pilotNightUniforms.uStreet.value = daylight.street;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
if (!legacy) renderer.toneMappingExposure = PILOT_EXPOSURE;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(WIDTH, HEIGHT);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
let sun: THREE.DirectionalLight;
if (legacy) {
  const light = LIGHT[hour];
  scene.background = new THREE.Color(light.bg);
  scene.add(new THREE.HemisphereLight(light.sky, light.gnd, light.hemi));
  sun = new THREE.DirectionalLight(light.sun, light.sunI);
  sun.position.set(...light.pos);
  scene.add(sun);
} else {
  const lights = createSceneLights(scene);
  sun = lights.sun;
  scene.background = new THREE.Color(daylight.background);
  if (query.get('fog') === 'on') scene.fog = new THREE.FogExp2(daylight.background, PILOT_FOG_DENSITY);
  sun.position.set(PILOT_SUN_DIR.x * 150, PILOT_SUN_DIR.y * 150, PILOT_SUN_DIR.z * 150);
  sun.color.setHex(daylight.sun);
  sun.intensity = daylight.sunPower;
  sun.shadow.intensity = 1;
  lights.hemi.color.setHex(daylight.sky);
  lights.hemi.groundColor.setHex(daylight.ground);
  lights.hemi.intensity = daylight.ambient;
  lights.moonFill.intensity = 0;
}
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = sun.shadow.camera.bottom = -90;
sun.shadow.camera.right = sun.shadow.camera.top = 90;
sun.shadow.camera.far = 300;
sun.shadow.bias = -0.0008;
sun.shadow.camera.updateProjectionMatrix();

const solid = new Map<string, THREE.Material>();
const material = (k: string): THREE.Material => {
  let m = solid.get(k);
  if (m) return m;
  const neon = SHOP_SIGNS[k];
  if (k === CINEMA_POSTERS) {
    m = cinemaPosterMaterial(`../../../public/${CINEMA_POSTER_ASSET}`, renderer.capabilities.getMaxAnisotropy(), () => renderer.render(scene, cam));
  } else if (k === MURAL_ART) {
    m = muralMaterial(`../../../public/${MURAL_ASSET}`, renderer.capabilities.getMaxAnisotropy(), () => renderer.render(scene, cam));
  } else if (k === CENTRAL_OFFICE_GLASS) {
    m = centralOfficeGlassMaterial();
  } else if (k === CENTRAL_OFFICE_LIGHT) {
    m = centralOfficeLightMaterial();
  } else if (k === 'windowGlow' && !legacy) {
    m = new THREE.MeshBasicMaterial({ toneMapped: false });
    pilotWindowGlow(m as THREE.MeshBasicMaterial);
  } else if (k === 'windowGlow' || k === 'lampLens') m = new THREE.MeshBasicMaterial({ color: 0xffc078, toneMapped: false });
  else if (NIGHT_SIGN_COLORS[k] !== undefined) {
    const power = THREE.MathUtils.smoothstep(daylight.street, 0.02, 0.85);
    const color = new THREE.Color(NIGHT_SIGN_COLORS[k]).multiplyScalar(0.23 + power * 1.42);
    m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  }
  else if (neon !== undefined) m = new THREE.MeshBasicMaterial({ color: neon, toneMapped: false });
  else {
    m = new THREE.MeshStandardMaterial({ color: cityBatch({ atlas: {} }, k).color ?? 0xff00ff, roughness: 0.85, metalness: 0.03 });
    if (query.get('surface') !== '0') wallSurfaceShader(m, WALL_SURFACES[k] ?? 0);
  }
  solid.set(k, m);
  return m;
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
let tris = 0;
let pieces = 0;
const add = (k: string, g: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number): void => {
  if (k === 'windowGlow' && (legacy || centralPreview || commercialPreview) && !isNight) return;
  if (k === CENTRAL_OFFICE_LIGHT && !isNight) return;
  if (k === 'lampLens' && !isNight) return;
  const mesh = new THREE.Mesh(g, material(k));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.y = ry;
  mesh.receiveShadow = !(mesh.material instanceof THREE.MeshBasicMaterial);
  mesh.castShadow = mesh.receiveShadow && k !== MURAL_ART && k !== CENTRAL_OFFICE_GLASS;
  scene.add(mesh);
  tris += (g.index ? g.index.count : g.attributes['position'].count) / 3;
  pieces++;
};
const sink: ShopSink = {
  proceduralOnly: cornerPreview || commercialPreview,
  box: (k, x, y, z, sx, sy, sz) => add(k, unitBox, x, y, z, sx, sy, sz, 0),
  geo: (k, g, x, y, z, sx, sy, sz, ry) => add(k, g, x, y, z, sx, sy, sz, ry),
};

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: cornerPreview ? 0x3e4044 : 0x5e5a58, roughness: 0.92 }));
ground.receiveShadow = true;
scene.add(ground);

const walk = new THREE.MeshStandardMaterial({ color: 0x908a84, roughness: 0.92 });
if ((centralPreview || commercialPreview) && query.get('surface') !== '0') wallSurfaceShader(walk, WALL_SURFACES['laDeckLime']);
const reworkKey = query.get('set');
const rework = reworkKey === 'hotel' || reworkKey === 'tower' ? reworkKey : 'mall';
const reworkLot = COMMERCIAL_REWORKS[rework].rect;
const walkBounds = cornerPreview ? [] : commercialPreview ? [[0, 0, reworkLot.sx + 7, reworkLot.sz + 7]] : [[0, 21, 240, 8], [0, -21, 240, 8], [-29, 60, 8, 90], [29, 60, 8, 90], [-29, -60, 8, 90], [29, -60, 8, 90]];
for (const [x, z, sx, sz] of walkBounds) {
  const s = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.18, sz), walk);
  s.position.set(x, 0.09, z);
  s.receiveShadow = true;
  scene.add(s);
}

const SEED = Number(query.get('seed') ?? 4);
const STYLES: Record<string, BuildingStyle> = Object.fromEntries(CITY_STYLES.map(style => [style.key, style]));
const style = STYLES[query.get('style') ?? 'japanese'];

if (commercialPreview) {
  if (query.get('baseline') === '1') buildUnit(sink, COMMERCIAL_REWORKS[rework], true, 1, 9, true, true, true, LATIN);
  else for (const [key, geometry] of commercialReworkMeshes(rework, query.get('architecture') === '1')) {
    sink.geo(key, geometry, 0, 0, 0, 1, 1, 1, 0);
  }
  for (const x of [-18, -12, -6, 0, 6, 12, 18]) sink.box('shopTrimCream', x, 0.012, reworkLot.sz / 2 + 7.5, 2.5, 0.014, 0.11);
}

if (cornerPreview) {
  const outline = centralPreview
    ? [[-30, -28], [-30, 13.0], [8.3, 13.0], [15.0, 6.3], [15.0, -28]] as const
    : [[-19.5, -20], [-19.5, 9.7], [4.9, 9.7], [8.7, 5.9], [8.7, -20]] as const;
  const groundFaces = new Faces();
  groundFaces.poly(outline.map(([x, z]) => [x, SIDEWALK_H, z]));
  outline.forEach(([x, z], i) => {
    const [nextX, nextZ] = outline[(i + 1) % outline.length];
    groundFaces.poly([[x, 0, z], [nextX, 0, nextZ], [nextX, SIDEWALK_H, nextZ], [x, SIDEWALK_H, z]]);
  });
  const sidewalk = new THREE.Mesh(groundFaces.build(), walk);
  sidewalk.receiveShadow = true;
  scene.add(sidewalk);
  tris += sidewalk.geometry.getIndex()!.count / 3 + ground.geometry.getIndex()!.count / 3;
  pieces += 2;
  const paint = new THREE.MeshStandardMaterial({ color: 0xa69e87, roughness: 0.9 });
  const marking = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  for (const [x, z, width, length] of centralPreview ? [
    ...[-10.5, -9.5, -8.5, -7.5, -6.5, -5.5].map(x => [x, 17, 0.58, 6.1]),
    ...[-8.5, -7.5, -6.5, -5.5, -4.5, -3.5].map(z => [19, z, 6.1, 0.58]),
    ...[-30, -24, 4, 10, 29].map(x => [x, 19, 3.0, 0.10]),
    ...[-27, -20, 8, 15, 28].map(z => [21, z, 0.10, 3.0]),
  ] : [
    ...[-24, -18, -12, -6, 0, 24, 30].map((x) => [x, 16, 2.7, 0.12]),
    ...[-24, -18, -12, -6, 0, 30].map((z) => [15, z, 0.12, 2.7]),
    ...[10, 11.3, 12.6, 13.9, 15.2, 16.5, 17.8, 19.1].map((x) => [x, 6, 0.47, 2.6]),
    ...[11, 12.3, 13.6, 14.9, 16.2, 17.5, 18.8, 20.1].map((z) => [1.8, z, 2.6, 0.47]),
  ]) {
    const line = new THREE.Mesh(marking, paint);
    line.position.set(x, 0.008, z);
    line.scale.set(width, 1, length);
    scene.add(line);
    tris += marking.getIndex()!.count / 3;
    pieces++;
  }
}

if (mode === 'blockPilot') {
  checkBlockPilotBudget();
  buildBlockPilot(sink, query.get('baseline') === '1');
}

if (mode === 'marketReference') {
  const plan: ShopPlan = { type: 'cornerRestaurant', rect: { x: 0, z: 1, sx: 12, sz: 12 }, floors: 2, cornerSide: 1,
    storefrontPilot: query.has('baseline') ? undefined : 'market' };
  buildUnit(sink, plan, true, 1, 9, false, true, true, { ...LATIN, walls: [['laBrick', 'laTrimConcrete']] });
}

if (centralPreview) {
  buildUnit(sink, {
    type: 'office', rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true,
  }, true, 1, SEED, true, true, true, LATIN);
}

if (mode === 'storefrontPilot') {
  const shops: readonly [ShopPlan, boolean, number, boolean, boolean, BuildingStyle['walls'][number]][] = [
    [{ type: 'shop', storefrontPilot: 'bakery', rect: { x: -11.5, z: 1, sx: 11, sz: 12 }, floors: 2 }, true, 11, true, false, ['laWhite', 'laBlue']],
    [{ type: 'cornerRestaurant', storefrontPilot: 'market', rect: { x: 0, z: 1, sx: 12, sz: 12 }, floors: 2, cornerSide: 1 }, true, 9, false, true, ['laBrick', 'laTrimConcrete']],
    [{ type: 'shop', storefrontPilot: 'bookshop', rect: { x: 0, z: -10.25, sx: 12, sz: 10.5 }, floors: 2 }, false, 19, true, false, ['laWallOchre', 'laTrimOchre']],
  ];
  const stats: Record<string, { tris: number; pieces: number }> = {};
  const baseline = query.get('baseline') === '1';
  for (const [plan, onZ, seed, left, right, wall] of shops) {
    const firstTriangle = tris, firstPiece = pieces;
    buildUnit(sink, baseline ? { ...plan, storefrontPilot: 'legacy' } : plan, onZ, 1, seed, left, right, true, { ...LATIN, walls: [wall] });
    stats[plan.storefrontPilot!] = { tris: tris - firstTriangle, pieces: pieces - firstPiece };
  }
  document.body.dataset['storefronts'] = JSON.stringify(stats);
}

const CATALOG: Record<string, [BuildingType, number, number][]> = {
  zones: [['tower', 20, 7], ['hotel', 18, 6], ['mall', 34, 3], ['market', 26, 1], ['school', 26, 2], ['museum', 26, 3], ['stadium', 36, 3], ['factory', 26, 1], ['silos', 16, 4], ['containers', 22, 1], ['clockTower', 10, 6], ['temple', 22, 3]],
  japanese: [['temple', 18, 3], ['tower', 20, 7], ['hotel', 18, 6], ['shop', 12, 4], ['pencil', 7, 7], ['pitched', 10, 2]],
  american: [['walkup', 14, 5], ['mainStreet', 11, 2], ['artDeco', 22, 7], ['diner', 12, 1], ['walkup', 12, 3], ['mainStreet', 9, 1]],
  european: [['haussmann', 20, 6], ['palazzo', 16, 4], ['gabled', 8, 4], ['temple', 24, 3], ['gabled', 7, 5], ['shop', 12, 3]],
  rooftops: [['apartment', 16, 4], ['pencil', 8, 4], ['walkup', 14, 4], ['modernist', 18, 4], ['hotel', 18, 4], ['office', 18, 4]],
  district: [['mall', 30, 2], ['freightDepot', 22, 1], ['terraceFlats', 15, 4], ['memorial', 16, 4], ['observatory', 18, 2]],
  housing: [['rowHomes', 20, 2], ['gardenVilla', 14, 2], ['slabBlock', 24, 5], ['setbackTower', 22, 6]],
  retail: [['supermarket', 24, 1], ['cinema', 18, 2], ['bank', 18, 3], ['cornerRestaurant', 12, 1], ['shoppingParade', 24, 1]],
  services: [['hospital', 28, 4], ['library', 22, 2], ['theater', 24, 3], ['policeStation', 18, 2], ['busTerminal', 28, 1]],
  production: [['workshop', 18, 1], ['logisticsCenter', 30, 1], ['waterTower', 16, 4]],
  german: [['fachwerk', 12, 3], ['fachwerk', 9, 2], ['rathaus', 24, 3], ['rowHomes', 20, 2]],
  russian: [['russianBlock', 22, 5], ['russianBlock', 18, 3], ['orthodoxHall', 24, 3], ['gardenVilla', 14, 2]],
  indian: [['haveli', 18, 3], ['haveli', 14, 2], ['chhatriHall', 24, 3], ['gardenVilla', 14, 2]],
  chinese: [['chineseShop', 14, 3], ['chineseShop', 10, 2], ['guildHall', 24, 3], ['rowHomes', 20, 2]],
  korean: [['hanok', 18, 1], ['hanok', 14, 1], ['hanokHall', 24, 2], ['gardenVilla', 14, 2]],
  french: [['frenchCafe', 14, 3], ['haussmann', 20, 5], ['chateau', 24, 3], ['gardenVilla', 14, 2]],
  portuguese: [['pombaline', 14, 4], ['pombaline', 10, 3], ['azulejoHall', 24, 3], ['gardenVilla', 14, 2]],
  museum: [['museum', 26, 3], ['museum', 20, 2], ['museum', 34, 2], ['museum', 30, 3]],
  latin: [['colonial', 14, 2], ['casario', 8, 3], ['modernist', 20, 6], ['temple', 24, 3], ['casario', 7, 4], ['shop', 12, 3]],
};
if (mode === 'catalog') {
  const list = CATALOG[query.get('set') ?? 'zones'];
  const perRow = Math.ceil(list.length / 2);
  let x = -70;
  list.forEach(([type, w, floors], i) => {
    if (i === perRow) x = -70;
    const row = i < perRow ? 6 : -30;
    x += w / 2;
    buildUnit(sink, { type, rect: { x, z: row, sx: w, sz: 18 }, floors }, true, 1, SEED * 7 + i, true, true, true, style);
    x += w / 2 + 7;
  });
  if (query.get('set') === 'district') {
    houseBody(sink, { rect: { x: x + 6, z: -30, sx: 12, sz: 10 }, onZ: true, dir: 1, seed: SEED, floors: 1, type: 'saltbox', style: AMERICAN });
  }
}
if (mode === 'row') {
  const items = (query.get('items') ?? '').split(',').map(item => item.split(':'));
  const total = items.reduce((sum, item) => sum + Number(item[1]) + 6, -6);
  let x = -total / 2;
  items.forEach(([type, w, floors, corner, side, arc, regional], i) => {
    const sx = Number(w);
    const cornerSide = corner ? Number(corner) : undefined;
    const muralSide = side === '-1' ? -1 : side === '1' ? 1 : undefined;
    const rect = { x: x + sx / 2, z: 0, sx, sz: 18 };
    const architecture = query.get('architecture') === '1';
    const original = query.get('facade') === 'original';
    const seed = SEED * 7 + i;
    const itemStyle = STYLES[regional] ?? style;
    const look = streetArchitecture(type as BuildingType, undefined, type === 'house', seed, itemStyle.key);
    const output: ShopSink = !architecture ? sink : {
      proceduralOnly: true,
      box(key, cx, cy, cz, sw, sh, sd) {
        sink.box(streetArchitecturePart({ key, geo: unitBox }, look).key, cx, cy, cz, sw, sh, sd);
      },
      geo(key, geo, cx, cy, cz, sw, sh, sd, ry) {
        const part = streetArchitecturePart({ key, geo }, look);
        sink.geo(part.key, part.geo, cx, cy, cz, sw, sh, sd, ry);
      },
    };
    if (type === 'house') houseBody(output, { rect: { ...rect, sz: 11 }, onZ: true, dir: 1, seed, floors: Number(floors),
      type: HOUSE_TYPES.find(house => house === corner), style: itemStyle, reservationGeometry: original });
    else if (type === 'cornerHouse') cornerHouse(output, () => undefined, { ...rect, sz: 9 }, cornerSide ?? 90, Number(floors), seed, itemStyle, side === 'round', original);
    else buildUnit(output, { type: type as BuildingType, rect, floors: Number(floors), cornerSide, cornerArc: arc === 'arc' ? 4 : Number(arc) || undefined, muralSide,
      streetFrontage: architecture, streetLobby: architecture, reservationGeometry: original }, true, 1, seed, true, true, true, itemStyle);
    x += sx + 6;
  });
}
if (mode === 'street') {
  const rows: [number, number, number, number, number][] = [
    [0, 41, 50, 32, -1], [0, -41, 50, 32, 1], [60, 41, 62, 32, -1], [60, -41, 62, 32, 1], [-60, 41, 62, 32, -1], [-60, -41, 62, 32, 1],
    [0, 76, 50, 32, 1], [0, -76, 50, 32, -1], [60, 76, 62, 32, 1], [60, -76, 62, 32, -1], [-60, 76, 62, 32, 1], [-60, -76, 62, 32, -1],
  ];
  rows.forEach(([x, z, sx, sz, dir], i) => {
    shopRow(sink, { rect: { x, z, sx, sz }, onZ: true, dir, seed: SEED * 13 + i, cap: 26 - (i % 3) * 7, program: i % 2 === 0 ? 'comercial' : 'residencial', theme: 0.5, style });
  });
}
if (mode === 'types') {
  const types: [BuildingType, number, number][] = [['shop', 11, 4], ['pencil', 7, 7], ['apartment', 18, 5], ['office', 20, 6], ['warehouse', 22, 1], ['parking', 18, 3], ['pitched', 10, 2], ['civic', 28, 3]];
  let x = -62;
  for (const [i, [type, w, floors]] of types.entries()) {
    const row = i < 4 ? -6 : -34;
    if (i === 4) x = -62;
    x += w / 2;
    buildUnit(sink, { type, rect: { x, z: row, sx: w, sz: 14 }, floors }, true, 1, SEED * 7 + i, true, true, true, style);
    x += w / 2 + 6;
  }
}
if (mode === 'houses') {
  HOUSE_TYPES.forEach((type, i) => {
    const x = -33 + (i % 3) * 16;
    const z = -30 + Math.floor(i / 3) * 16;
    houseBody(sink, { rect: { x, z, sx: 10, sz: 9 }, onZ: true, dir: 1, seed: SEED * 11 + i, floors: i % 2 === 0 ? 2 : 1, type, style });
  });
}

const d = Number(query.get('zoom') ?? 27);
const aspect = WIDTH / HEIGHT;
const gameIso = query.get('camera') === 'iso';
const cam = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, 1, 600);
const focus = new THREE.Vector3(mode === 'street' ? 2 : mode === 'catalog' ? -18 : -12, 0, mode === 'street' ? -24 : mode === 'catalog' ? -10 : -16);
const at = query.get('at')?.split(',').map(Number);
if (at?.length === 2) focus.set(at[0], 0, at[1]);
if (mode === 'row') focus.set(0, gameIso ? 0 : 5, 0);
if (gameIso) applyIsoFrustum(cam, d, aspect);
if (cornerPreview) {
  if (at?.length !== 2) focus.set(-3.8, 0.6, -1.3);
  applyIsoFrustum(cam, d, aspect);
}
if (mode === 'marketReference') focus.set(0, query.has('cam') ? 3.45 : 0.65, 1.8);
if (centralPreview) focus.set(0, query.has('cam') ? 10.4 : 6.5, 0);
const eye = query.get('cam')?.split(',').map(Number);
if (commercialPreview) {
  focus.set(0, rework === 'tower' ? 11.4 : rework === 'hotel' ? 8 : 5.2, 1.1);
  applyIsoFrustum(cam, d, aspect);
}
const offset = cornerPreview || commercialPreview || gameIso ? CONFIG.CAM_ISO_OFFSET : [84, 100, 84];
cam.position.set(eye?.[0] ?? offset[0], eye?.[1] ?? offset[1], eye?.[2] ?? offset[2]).add(focus);
cam.lookAt(focus);
renderer.render(scene, cam);
void loadFacadeSurface(renderer.capabilities.getMaxAnisotropy(), '../../../public/assets/facades/').then(() => renderer.render(scene, cam));
document.title = JSON.stringify({ tris, pieces });
document.body.dataset['stats'] = document.title;
