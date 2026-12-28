import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Vehicle } from '../../../src/app/models/vehicle';
import type { Vector3, Mesh } from 'three';
import { CAMPOS_TOP, highways, TILE_WIDTH_M, TILE_DEPTH_M } from '../../../src/app/models/world-descriptor';
import { flyoverTile } from '../../../src/app/models/organic-street-region';
import { pilotViaduct } from '../../../src/app/models/viaduct';
import { DEFAULT_STREET_SEED as seed } from '../../../src/app/services/city/world-seed';
import { drain } from '../../../src/app/services/city/street-pacer';
import { camposRoute } from '../../../src/app/services/challenges/mountain/campos-route';
import { loadTown } from '../../../src/app/services/places/campos-town/town-loader';
import { TownDeck } from '../../../src/app/services/places/campos-town/town-deck';
import { townPavementMeshes } from '../../../src/app/services/places/campos-town/town-pavement';
import { TownBarriers } from '../../../src/app/services/places/campos-town/town-walls';
import { townRoad } from '../../../src/app/services/places/campos-town/town-road';
import { pavement, pavementTones } from '../../../src/app/services/places/real-road/road-mesh';
import { RAIL_OFFSET, roadChunks, type RealRoad } from '../../../src/app/services/places/real-road/real-road';
import { loadCorridor } from '../../../src/app/services/places/taubate/corridor';
import { assembleSp070, buildCarriageway, sp070ExitX } from '../../../src/app/services/places/sp070/sp070-road';
import { padMesh, uturnMesh } from '../../../src/app/services/places/sp070/sp070-sites-mesh';
import { triangles, Audit, selfTest, type Sample, type Face } from './oracle';
import { sweep } from './sweep';
import { organic } from './inventory';
import { inspectFlyover } from './flyover';

const root = resolve('public/assets/places');
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile()).map(f => resolve(f.parentPath, f.name).slice(root.length+1)).sort();
const assets = new Set(files);
globalThis.fetch = async url => {
  const name = String(url).replace(/^\/assets\/places\//, '');
  assert(assets.has(name), 'Missing asset ' + name);
  return new Response(readFileSync(resolve(root, name)));
};

const routes: Record<string, Record<string, number[]>> = {};
const results: ReturnType<Audit['report']>[] = [];
const extended = process.argv.includes('--sweep');
const sweeps: ReturnType<typeof sweep>[] = [];
const tolerance = 0.001;
const corridor = { reversed: 0, stacked: 0, otherLane: 0, coveredPad: 0 };

function strip(audit: Audit, mesh: Mesh, ids: number[], sector: string, ends: Map<number, Vector3[]>, offset?: typeof CAMPOS_TOP) {
  const faces = [...triangles(mesh.geometry, pavementTones.asphalt)];
  assert.equal(faces.length, 2*ids.length, audit.route + ' ' + sector);
  for (let i = 0; i < ids.length; i++) {
    const first = faces[2*i], second = faces[2*i+1];
    if (offset) for (const v of [...first,...second]) v.add(offset);
    const id = sector + '/' + ids[i];
    audit.center(id, first);
    audit.center(id, second);
    const [a,b,c] = first, d = second[2];
    ends.set(ids[i], [a,c,b,d]);
    audit.edge(id, first);
    audit.edge(id, [d,c,b]);
  }
  mesh.geometry.dispose();
}

function route(name: string, road: RealRoad, sectors: Map<string, number[]>, sample: Sample,
               support: (car: Vehicle) => void, offset?: typeof CAMPOS_TOP, skip?: Parameters<typeof pavement>[2], approach: Face[] = []) {
  const audit = new Audit(name, sample, tolerance);
  const ends = new Map<number, Vector3[]>();
  const owners = new Map<number,string>();
  routes[name] = Object.fromEntries(sectors);
  for (const [sector, ids] of sectors) {
    for (const id of ids) {
      assert(!owners.has(id), 'Duplicate span on '+name);
      owners.set(id,sector);
    }
    if (ids.length) strip(audit, pavement(road, ids, skip), ids, sector, ends, offset);
  }
  const first = name === 'mountain' ? 1 : 0;
  assert.equal(ends.size, road.sections.length-1-first, name);
  for (let i = first+1; i < road.sections.length-1; i++) {
    const prev = ends.get(i-1)!, next = ends.get(i)!;
    for (const side of [0,1]) audit.seam(String(i), prev[side+2], next[side]);
    if (owners.get(i-1) === owners.get(i)) continue;
    audit.edge(owners.get(i-1)+'/'+(i-1), [prev[2],prev[3],prev[1]]);
    audit.edge(owners.get(i)+'/'+i, [next[1],next[0],next[2]]);
  }
  if (extended) sweeps.push(sweep(name,road,owners,ends,support,tolerance,approach));
  results.push(audit.report());
}

function site(name: string, mesh: Mesh, sample: Sample, count: number) {
  const audit = new Audit(name, sample, tolerance);
  let n = 0;
  for (const face of triangles(mesh.geometry, pavementTones.asphalt)) {
    const id = String(n++);
    audit.center(id, face);
    if (!extended) continue;
    const [a,b,c] = face;
    audit.edge(id, face);
    audit.edge(id, [b,c,a]);
    audit.edge(id, [c,a,b]);
  }
  assert.equal(n, count*2, name);
  routes[name] = { mesh: Array.from({ length: count }, (_,i) => i) };
  results.push(audit.report());
  mesh.geometry.dispose();
}

function summitApproach(town: Awaited<ReturnType<typeof loadTown>>) {
  const tile = town.pack.tile(0,0)!;
  const road = drain(townRoad(town.pack,tile,new TownBarriers(),town.route.sections[1],town.grade));
  const deck = new TownDeck();
  for (const i of road.spans) deck.add(road.sections[i],road.sections[i+1]);
  town.decks.set(tile,deck);
  const faces: Face[] = [];
  for (const mesh of drain(townPavementMeshes(road,deck))) {
    for (const face of triangles(mesh.geometry,pavementTones.asphalt)) {
      if (!face.some(p => Math.abs(p.x) < 6 && Math.abs(p.z) < 6)) continue;
      for (const p of face) p.add(CAMPOS_TOP);
      faces.push(face);
    }
    mesh.geometry.dispose();
  }
  assert(faces.length);
  return faces;
}

async function roads() {
  const town = await loadTown();
  route('mountain', town.route, town.chunks.spans, (x,z) => town.groundY(x,z), car => town.support(car), CAMPOS_TOP, undefined,
    extended ? summitApproach(town) : []);
  const scene = readFileSync('src/app/services/challenges/mountain/far-view.ts','utf8');
  const size = Number(/^export const TILE = (\d+);/m.exec(scene)?.[1]);
  assert(size > 0, 'Check challenge sector size');
  for (const direction of ['up','down'] as const) for (const short of [false,true]) {
    const road = camposRoute(direction, short);
    const chunks = roadChunks(road, (x,z) => Math.floor(x/size)+','+Math.floor(z/size));
    route('drift-'+direction+(short ? '-pilot' : ''), road, chunks.spans, (x,z) => {
      const s = road.surfaceSample(x,z);
      return Number.isFinite(s.offset) ? s.height : null;
    }, car => road.support(car));
  }
  const pack = await loadCorridor(), exit = sp070ExitX(seed);
  const w = drain(buildCarriageway(pack, 'w', exit, pack.heightAt));
  const e = drain(buildCarriageway(pack, 'e', exit, (x,z) => w.terrainHeight(x,z)));
  const road = drain(assembleSp070(pack,e,w,exit));
  for (const dir of ['e','w'] as const) {
    const chunks = new Map<string, number[]>();
    for (const [key, spans] of road.chunks.spans) {
      const local = spans.filter(i => (i < e.sections.length) === (dir === 'e'))
        .map(i => dir === 'e' ? i : i-e.sections.length);
      if (local.length) chunks.set(key,local);
    }
    const axis = road.frames[dir].road, other = dir === 'e' ? w : e;
    const end = dir === 'e' ? axis.sections[0]! : axis.sections.at(-1)!;
    const sign = dir === 'e' ? 1 : -1;
    const x = end.p.x - sign * end.tz * end.radius / 2;
    const z = end.p.z + sign * end.tx * end.radius / 2;
    assert(x < -TILE_WIDTH_M / 2 && road.covers(x, z), 'Missing SP-070 pavement at the São Paulo seam');
    assert(!road.covers(x - sign * end.tx, z - sign * end.tz), 'SP-070 extends past the São Paulo seam');
    for (const { p, tx, tz, radius } of axis.sections) {
      const alt = other.surfaceSample(p.x,p.z);
      if (alt.offset < radius+alt.radius && Math.abs(alt.height-p.y) > 1) corridor.stacked++;
      const car = { pos: { x: p.x, y: p.z }, halfLen: 2, angle: Math.atan2(tx,tz), roadY: p.y } as Vehicle;
      road.support(car);
      const { roadY, roadGrade } = car;
      car.angle += Math.PI;
      road.support(car);
      assert(Math.abs(car.roadY-roadY) < tolerance && Math.abs(car.roadGrade+roadGrade) < 1e-4,
        'Asymmetric axle support at '+p.x+','+p.z);
      corridor.reversed++;
    }
    route('corridor-'+dir, axis, chunks, (x,z) => {
      const y = axis.surfaceSample(x,z).height;
      const active = road.groundY(x,z);
      if (active === null) return null;
      if (Math.abs(active-y) > tolerance) {
        corridor.otherLane++;
        const alt = other.surfaceSample(x,z);
        assert(alt.offset <= alt.radius && Math.abs(active-alt.height) <= tolerance, 'Unexplained overlap at '+x+','+z);
      }
      return y;
    }, car => road.support(car), undefined, road.sites.skipEdge);
  }
  const { from, to } = road.sites.station;
  site('station', padMesh(e,road.sites), (x,z) => {
    const s = e.surfaceSample(x,z);
    const pad = road.sites.padHeight(x,z,s.along);
    const active = road.groundY(x,z);
    const exposed = s.offset > s.radius + RAIL_OFFSET;
    if (!exposed) corridor.coveredPad++;
    assert(active !== null && pad !== null && Math.abs(active-(exposed ? pad : s.height)) <= tolerance,
      'Station support at '+x+','+z+' active='+active+' pad='+pad);
    if (exposed) assert(road.sites.onPad(x,z), 'Missing station footprint at '+x+','+z);
    return pad;
  }, e.sections.filter(s => s.meters >= from && s.meters <= to).length-1);
  for (const [id,turn] of Object.entries({ turn: road.uturn, reverse: road.reverseTurn })) {
    if (turn) site(id, uturnMesh(turn), road.groundY, turn.centre.length-1);
  }
  return { town, plazas: road.sites.plazas.map(p => p.id), loop: road.townLoopCm };
}

async function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return console.log('Surface fixtures passed');
  const { town, plazas, loop } = await roads();
  const flyover = flyoverTile(seed);
  assert(flyover, 'Missing reference flyover');
  results.push(inspectFlyover(flyover.flyover, tolerance));
  if (!process.argv.includes('--inventory')) return report();
  const ways = new Set<number>();
  const urban: Record<string,number[]> = {};
  routes['campos'] = urban;
  for (const { i,j } of town.pack.manifest.tiles) {
    const tile = town.pack.tile(i,j)!;
    for (const row of tile.roads) ways.add(row[0]);
    const road = drain(townRoad(town.pack, tile, new TownBarriers(), town.route.sections[1], town.grade));
    urban[i+','+j] = road.spans;
  }
  const tiles = organic(seed);
  const pilot = pilotViaduct();
  const inventory = { files, seed, tiles, width: TILE_WIDTH_M, depth: TILE_DEPTH_M,
    skipped: { mountain: [0], reason: 'Challenge runout removed by TownWorld' },
    pilot: { length: pilot.length, spec: pilot.spec },
    descriptors: highways(), plazas, loop, ways: [...ways], routes };
  report(inventory);
}

function report(inventory?: object) {
  const totals = Object.entries(routes).map(([name, sectors]) => ({ name, sectors: Object.keys(sectors).length,
    spans: Object.values(sectors).reduce((n,s) => n+s.length, 0) }));
  console.log(JSON.stringify({ assets: files.length, tolerance, totals, results, corridor, sweeps, inventory }));
  if (!process.argv.includes('--baseline') && (results.some(r => Object.keys(r.worst).length) || sweeps.some(s => s.failures || s.skipped.length))) process.exitCode = 1;
}

main().catch((err: unknown) => { console.error(err); process.exitCode = 2; });
