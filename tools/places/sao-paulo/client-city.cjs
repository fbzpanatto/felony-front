// The São Paulo pack read by the game's own code. `m` holds the client's functions; `mount` builds a tile the way sao-paulo-stream.ts does
// and `terrain` its ground.
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../../..');

function client(contents) {
  const [{ text }] = buildSync({
    stdin: { contents, resolveDir: repo }, bundle: true, platform: 'node', write: false, logLevel: 'error', loader: { '.glsl': 'text' },
  }).outputFiles;
  const found = { exports: {} };
  new Function('module', 'exports', 'require', text)(found, found.exports, require);
  return found.exports;
}

const from = (folder, names) => names.map(name => `export * from './src/app/services/places/${folder}/${name}';`).join('\n');
const m = client(`
  ${from('campos-town', ['town-road', 'town-pack', 'town-outline', 'town-pavement', 'town-deck', 'town-grade', 'town-world', 'town-ground', 'town-water-mesh'])}
  ${from('sao-paulo', ['level-seams', 'tunnel-cuttings', 'tunnel-edges', 'tunnel-mouths', 'cut-ground', 'deck-ground', 'tunnel-walls'])}
  export { drain } from './src/app/services/city/street-pacer';
  export { Vector2 } from 'three';
`);

const W = 480, D = 360;
// ROOT=folder reads another build, to compare two.
const root = path.resolve(process.env.ROOT ?? path.join(repo, 'public/assets/places/sao-paulo/v1'));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].filter(Boolean)
  .map(level => new m.TownPack(manifest, tiles.map(tile => ({ ...tile })), m.TOWN_WIDTHS, level));
const ground = new m.TownPack(manifest, tiles), packs = [ground, ...levels];
m.joinLevels(packs);
const world = new m.TownWorld(ground, { x: 0, y: 0, z: 0 }, null, levels);
const grades = new Map([[ground, world.grade], ...levels.map(l => [l, new m.TownGrade(l)])]);

const grounds = new Map();

/** The ground of a tile, lowered under its decks, with its tunnels and water. */
function soil(tile) {
  if (!grounds.has(tile)) {
    const { mesh: { geometry }, floor } = m.drain(m.townGround(world, tile, null));
    const water = m.drain(m.townWaterMesh(world.water, tile, geometry));
    const site = m.tunnelSite(ground, levels, tile.i, tile.j, floor);
    m.drain(m.sinkUnderDecks(geometry, site.limit));
    grounds.set(tile, { geometry, floor, site, water: water?.geometry });
  }
  return grounds.get(tile);
}

const floorOf = tile => soil(tile).floor;

/** The open cuttings of a tile with their walls and the hole they leave in the ground. */
function cuttings(i, j) {
  const { site } = soil(ground.tile(i, j)), works = m.drain(m.tunnelEdges(site));
  return { site, works, hole: m.cutHole(site, works) };
}

/** What covers a tile between its streets: the ground with the tunnels cut out of it, and the water. */
function terrain(i, j) {
  const { geometry, water } = soil(ground.tile(i, j)), { hole } = cuttings(i, j);
  if (hole) m.drain(m.carveTerrain(geometry, hole));
  return water ? [geometry, water] : [geometry];
}

// DECKS=1 builds the streets alone, without ground, tunnels or meshes to look at: enough to ask for the height of the asphalt.
const DECKS = !!process.env.DECKS;

/** The meshes of the streets and tunnel walls of the tiles that stand, stripped to their triangles. */
const built = new Map();

function mount(i, j) {
  const tile = ground.tile(i, j), meshes = [];
  if (!tile || world.decks.has(tile)) return;
  if (!DECKS) world.floors.set(tile, floorOf(tile));
  for (const pack of packs) {
    const own = pack.tile(i, j), others = packs.filter(p => p !== pack);
    if (pack.level && !pack.spans(own).size) continue;
    const rails = new m.SeamBarriers(pack, others), deck = new m.TownDeck();
    const road = m.openSeams(pack, own, m.drain(m.townRoad(pack, own, rails, undefined, grades.get(pack))), m.onOtherLanes(pack, others));
    m.carry(deck, road);
    meshes.push(...m.drain(m.townPavementMeshes(road, deck)));
    world.barriers.set(own, rails);
    world.decks.set(own, deck);
  }
  if (DECKS) return void built.set(tile, []);
  const { site, works } = cuttings(i, j);
  for (const pack of levels) {
    if (pack.level < 0 && pack.spans(pack.tile(i, j)).size) meshes.push(...m.tunnelWalls(pack, site, works, world.barriers.get(tile)));
  }
  for (const { geometry } of meshes) for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name);
  built.set(tile, meshes);
}

function evict(i, j) {
  built.delete(ground.tile(i, j));
  grounds.delete(ground.tile(i, j));
  world.floors.delete(ground.tile(i, j));
  for (const pack of packs) {
    world.decks.delete(pack.tile(i, j));
    world.barriers.delete(pack.tile(i, j));
  }
}

const around = (i, j, each) => {
  for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) each(u, v);
};

const nearTunnel = ({ i, j }) => levels.some(l => l.level < 0 && l.spans(l.tile(i, j), 20).size);

/** The tiles of SHARD=k/n, or with TUNNELS=1 those near a tunnel, column by column, each mounted with its neighbours. */
function* shard(tilesOf = manifest.tiles.filter(t => !process.env.TUNNELS || nearTunnel(t))) {
  const [part, parts] = (process.env.SHARD ?? '0/1').split('/').map(Number);
  const order = tilesOf.map(({ i, j }) => [i, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let column = -Infinity;
  for (const [i, j] of order.slice(Math.floor(order.length * part / parts), Math.floor(order.length * (part + 1) / parts))) {
    if (i !== column) {
      column = i;
      for (const t of manifest.tiles) if (t.i < i - 1) evict(t.i, t.j);
    }
    around(i, j, mount);
    yield [i, j];
  }
}

module.exports = { m, manifest, ground, levels, packs, world, W, D, floorOf, cuttings, terrain, built, mount, evict, around, shard };
