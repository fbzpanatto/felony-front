import { Box3, Raycaster, Vector2, Vector3 } from 'three';
import type { GameLoopService } from '../../../../src/app/services/game-loop.service';
import type { PreparoDeChunk } from '../../../../src/app/services/city/chunk-mesh';
import { buildCurvedCorridor, corridorCellFaces, projectCorridorPoint } from '../../../../src/app/models/curved-corridor';
import { SIGNAL_ARM } from '../../../../src/app/services/graphics/signal-lamp-geometry';
import { pilotViaduct } from '../../../../src/app/models/viaduct';

const road = buildCurvedCorridor();
const rows = [12, 13, 14, 15];
const core = [990, 1170];
const junction = [[940, 980], [1180, 1220]];
const half = road.carriagewayWidth / 2;
const cellSize = 80;
const wanted = [-1, 0, 1].flatMap(x => [11, 12, 13, 14, 15, 16].map(z => x + ',' + z));

type V2 = { x: number; z: number };
type Rect = { x0: number; x1: number; z0: number; z1: number };
type Area = 'newAsphalt' | 'newReservation' | 'oldAsphalt' | 'oldNewUnion' | 'retainedJunction';
const faces = rows.flatMap(row => corridorCellFaces(road, 0, row));
const asphalt = faces.filter(face => face.surface === 'carriageway').map(face => face.vertices);
const reservation = faces.map(face => face.vertices);

function intersects(polygon: readonly V2[], rect: Rect): boolean {
  const { x0, x1, z0, z1 } = rect;
  const corners = [{ x: x0, z: z0 }, { x: x0, z: z1 }, { x: x1, z: z0 }, { x: x1, z: z1 }];
  const axes = polygon.map((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    return { x: a.z - b.z, z: b.x - a.x };
  }).filter(a => Math.hypot(a.x, a.z) > 1e-9);
  axes.push({ x: 1, z: 0 }, { x: 0, z: 1 });
  return axes.every(axis => {
    const prj = (a: V2) => a.x * axis.x + a.z * axis.z;
    const a = polygon.map(prj), b = corners.map(prj);
    return Math.min(...a) < Math.max(...b) - 1e-8 && Math.min(...b) < Math.max(...a) - 1e-8;
  });
}

function overlap(rect: Rect): Area[] {
  const v = { ...rect, z0: Math.max(core[0], rect.z0), z1: Math.min(core[1], rect.z1) };
  const crossesCore = v.z1 > v.z0 || (v.z1 === v.z0 && rect.z1 === rect.z0);
  const tags: Area[] = [];
  if (crossesCore) {
    if (asphalt.some(poly => intersects(poly, v))) tags.push('newAsphalt');
    if (reservation.some(poly => intersects(poly, v))) tags.push('newReservation');
    if (v.x0 < half && v.x1 > -half) tags.push('oldAsphalt');
    if (tags.includes('newReservation') || tags.includes('oldAsphalt')) tags.push('oldNewUnion');
  }
  if (junction.some(([z0, z1]) => rect.z0 < z1 && rect.z1 > z0 && rect.x0 < 40 && rect.x1 > -40)) tags.push('retainedJunction');
  return tags;
}

function rectangle(cx: number, cz: number, dx: number, dz: number, rw: number, rd: number): Rect {
  const x = cx * cellSize + dx, z = cz * cellSize + dz;
  return { x0: x - rw, x1: x + rw, z0: z - rd, z1: z + rd };
}

function tagged(rect: Rect) { return { rect, overlap: overlap(rect) }; }
type Mark = PreparoDeChunk['lots'][number]['marks'][number];
function mark(cx: number, cz: number, m: Mark) {
  return { key: m.k, kind: m.c, y: m.y, ...tagged(rectangle(cx, cz, m.r.x, m.r.z, m.r.sx / 2, m.r.sz / 2)) };
}

function capturePrepared(prep: PreparoDeChunk) {
  const { cx, cy, key, arms, bk, lots, kinds } = prep;
  const box = new Box3();
  const materials: Record<string, { total: number; layers: Record<number, number>; overlapping: number; newAsphalt: number }> = {};
  const overlapEntries: { key: string; layer: number; index: number; tag?: number; area: Rect; y: [number, number]; overlap: Area[] }[] = [];
  for (const [material, elements] of bk.b) {
    const tally = { total: elements.length, layers: {} as Record<number, number>, overlapping: 0, newAsphalt: 0 };
    for (const [index, e] of elements.entries()) {
      const layer = e.layer ?? 0;
      tally.layers[layer] = (tally.layers[layer] ?? 0) + 1;
      if (cx !== 0) continue;
      e.geo.computeBoundingBox();
      box.copy(e.geo.boundingBox!).applyMatrix4(e.matrix);
      const area = { x0: box.min.x, x1: box.max.x, z0: box.min.z + cy * cellSize, z1: box.max.z + cy * cellSize };
      const tags = overlap(area);
      if (!tags.includes('oldNewUnion')) continue;
      tally.overlapping++;
      if (tags.includes('newAsphalt')) tally.newAsphalt++;
      overlapEntries.push({ key: material, layer, index, ...(e.tag === undefined ? {} : { tag: e.tag }),
        area, y: [box.min.y, box.max.y], overlap: tags });
    }
    materials[material] = tally;
  }
  return {
    key, arms,
    lots: lots.map((lot, index) => {
      const { x, z, sx, sz } = lot.bounds;
      return { builder: kinds[index], kind: lot.kind, facing: lot.facing, residential: lot.residential, openUse: lot.openUse,
        ...tagged(rectangle(cx, cy, x, z, sx / 2, sz / 2)),
        obstacles: lot.taken.map(r => tagged(rectangle(cx, cy, r.x, r.z, r.sx / 2, r.sz / 2))),
        marks: lot.marks.map(m => mark(cx, cy, m)) };
    }),
    materials,
    overlapEntries,
  };
}

const game = (window as unknown as { __nh: GameLoopService }).__nh;
const city = game['city'];
const prepared = new Map<string, ReturnType<typeof capturePrepared>>();
const updateRounds: { center: number; updates: number; ready: string[][] }[] = [];

function instrument() {
  const streaming = city['streaming'];
  const original = streaming['prepararChunk'];
  streaming['prepararChunk'] = function* (cx, cz, key) {
    const prep = yield* original(cx, cz, key);
    if (wanted.includes(key)) prepared.set(key, capturePrepared(prep));
    return prep;
  };
  return () => { streaming['prepararChunk'] = original; };
}

async function stream() {
  await city.kitSettled();
  const cleanup = instrument();
  try {
    // Center at row 13 on the first pass to make row 11 visible in the original streamer.
    for (const center of [1040, 1080]) {
      const stages: string[][] = [];
      let updates = 0;
      let previous = '';
      for (; updates < 900; updates++) {
        city.update(0, center);
        const ready = wanted.filter(key => city.chunks.has(key));
        if (ready.join(';') !== previous) {
          previous = ready.join(';');
          stages.push(ready);
        }
        if (wanted.every(key => city.chunks.has(key))) break;
        if (updates % 8 === 0) await new Promise(done => setTimeout(done, 0));
      }
      updateRounds.push({ center, updates: updates + 1, ready: stages });
    }
  } finally { cleanup(); }
  if (!wanted.every(key => city.chunks.has(key) && prepared.has(key))) {
    throw new Error('Missing actual chunks or preparer outputs: ' + wanted.filter(key => !city.chunks.has(key) || !prepared.has(key)).join(';'));
  }
}

function collectMounted(key: string) {
  const chunk = city.chunks.get(key)!;
  const data = chunk.group.userData;
  const cx = chunk.cx, cz = chunk.cy;
  const solids = (data['solidos'] as PreparoDeChunk['bk']['solids']).map(({x,z,hw,hd,tag}) =>
    ({ ...(tag === undefined ? {} : { tag }), ...tagged(rectangle(cx, cz, x, z, hw, hd)) }));
  const breakables = [...(data['breakables'] as Map<number, { x: number; z: number; entity?: unknown; parts: unknown[] }>)]
    .map(([tag,b]) => ({ tag, position: [cx * cellSize + b.x, cz * cellSize + b.z], entity: b.entity,
      parts: b.parts.length, overlap: overlap(rectangle(cx, cz, b.x, b.z, 0.3, 0.3)) }));
  const view = prepared.get(key)!;
  if (view.lots.length !== (data['lotes'] as unknown[]).length) throw Error('Mounted lot count changed at ' + key);
  return {
    ...view,
    solids, breakables,
    owner: { parentMatchesScene: chunk.group.parent === game['scene'], batches: chunk.ownedBatches.length, ownedGeometry: chunk.ownedGeos.length },
    seats: (data['seats'] as { x: number; z: number; ax: number; az: number }[]).map(s => ({ x: s.x, z: s.z, ax: s.ax, az: s.az })),
    services: chunk.services.map(({ type, x, z, r }) => ({ type, x, z, r })),
    busStops: chunk.busStops.map(({ id, x, z, r }) => ({ id, x, z, r })),
    landmarks: chunk.landmarks.length,
    lightSources: chunk.streetLightSources?.map(({ x, y, z, pole }) => ({ x, y, z, pole })) ?? [],
    canopies: chunk.stationCanopies.length,
  };
}

function collectRays() {
  const ray = new Raycaster();
  const samples = [[-12, 1080], [18, 1080], [-12, 1080.01], [18, 1080.01], [0, 1079.999], [0, 1080.001],
    [20.5, 1076], [14.35, 1068], [14.35, 1012], [14.35, 1148], [14.35, 1092], [14.75, 1086.82], [0, 979], [0, 1181]];
  const materials = Object.entries(game['graphics'].mat);
  return samples.map(([x, z]) => {
    const key = Math.round(z / cellSize);
    const cells = [key - 1, key, key + 1].flatMap(row => city.chunks.get('0,' + row)?.group ?? []);
    ray.set(new Vector3(x, 120, z), new Vector3(0, -1, 0));
    const hits = ray.intersectObjects(cells, true);
    return {
      x, z, legacyRoad: city.isOnRoad(x, z), proposedHeight: projectCorridorPoint(road, { x, z })?.y ?? null,
      mountedHighest: hits.slice(0, 5).map(hit => {
        const material = 'material' in hit.object ? hit.object.material : null;
        return { y: hit.point.y, batch: (hit as typeof hit & { batchId?: number }).batchId ?? null, material: materials.find(([, m]) => m === material)?.[0] ?? null };
      }),
      buildingAt: city.buildingAt(x, z),
      solidCollisionAtRadius04: !!city.collideBuildings(new Vector2(x, z), 0.4, new Vector2()),
      kerbContact: !!city.collide(new Vector2(x, z), 0.4, new Vector2()),
    };
  });
}

function signalEvidence() {
  return [12, 15].map(j => {
    const z = j * cellSize;
    const axes = [[0,z-8], [0,z+8], [-8,z], [8,z]].map(([x,pz]) => city.isOnRoad(x,pz));
    city.updateLights(0, z, 0);
    const heads = city['signals']['lightHeads'].filter(h => h._li === 0 && h._lj === j).map(h => {
      const { x, z } = h.group.localToWorld(new Vector3(-SIGNAL_ARM, -h.group.position.y, 0));
      const pole = { x, z };
      return { approach: h._lk, signalColor: h._ls, head: h.group.position.toArray(), headVisible: h.group.visible,
        bar: h.bar.position.toArray(), showBar: h.bar.visible, pole,
        poleHasCollision: !!city.collideSignals(new Vector2(pole.x + 0.01, pole.z + 0.01), 0.4, new Vector2()) };
    });
    const phases = [0,60,120,180,240,300,360,420,480,540].map(t => city.lightTiming(0,j,t));
    return { owner: [0,j], nearest: city.nearestIntersection(0,z), fourArms: axes, heads, phases,
      curbAndPaintCounts: Object.fromEntries(Object.entries(prepared.get('0,' + j)!.materials)
        .filter(([key]) => /Curb|Paint|sidewalk|Wear/i.test(key)).map(([key,x]) => [key,x.total])) };
  });
}

function inspect() {
  const gl = game['graphics']['renderer'].getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const site = wanted.map(collectMounted);
  const viaduct = pilotViaduct();
  return {
    renderer: { webgl: gl.getParameter(gl.VERSION) as string, driver: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) as string : null },
    home: [game['gameState'].homeChunkX(), game['gameState'].homeChunkY()],
    descriptor: city.guestRun?.descriptor, state: game['state'], canPlay: game['gameState'].loadingDone(),
    rows, checked: wanted, range: { core, junction, half },
    startup: updateRounds,
    site, anchors: signalEvidence(), rays: collectRays(),
    viaduct: site.map(({ key }) => {
      const [cx, cz] = key.split(',').map(Number);
      return { key, overlaps: viaduct.corridorRectHit(cx * cellSize, cz * cellSize, 40, 40, 16) };
    }),
  };
}

function draw(x: number, z: number, span: number) {
  const gfx = game['graphics'];
  game.setHour(13);
  gfx.updateSky(13, x, z, city.chunks);
  city.updateLights(x, z, 0);
  const camera = gfx.activeCamera as unknown as { position: Vector3; left: number; right: number; top: number; bottom: number;
    lookAt: (x: number, y: number, z: number) => void; updateMatrixWorld: (force: boolean) => void; updateProjectionMatrix: () => void };
  const ratio = window.innerWidth / window.innerHeight;
  camera.left = -span * ratio; camera.right = span * ratio; camera.top = span; camera.bottom = -span;
  camera.position.set(x + 70, 115, z - 93);
  camera.lookAt(x, 0, z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  gfx.render(0);
}

Object.assign(window, { corridorSiteAudit: { stream, inspect, draw } });
