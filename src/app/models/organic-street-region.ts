import type { NativeParcelMeasure } from './organic-district-parcels';
import { mulberry32 } from './utils';
import type { StreetCity } from './organic-street-city';
import { densifyStreetRegion, landmarkRing, streetDensityCulprits } from './organic-street-density';
import { planStreetLandmarks } from './organic-street-landmarks';
import { streetLandUse, type StreetLandUseAt } from './organic-street-landuse';
import { planStreetPockets } from './organic-street-pockets';
import { perimeterRoad, STREET_PERIMETER_KEY } from './organic-street-perimeter';
import { rowStreets } from './organic-street-rows';
import { buildStreetGeometry, validateStreetGeometry, type StreetGeometry } from './organic-street-geometry';
import { arcLengthCm, generateStreetNetwork, hashSeed, pieceRadius, sagittaFor, STREET_HALF_EXTENT_CM, STREET_NETWORK_VERSION, streetEdgeSamples, streetHalfWidthsCm, validateStreetNetwork, type StreetBorderContract, type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm, type StreetRoundabout } from './organic-street-network';
import { buildStreetParcels, validateStreetParcels } from './organic-street-parcels';
import { CITY_TILE_RADIUS } from './world-descriptor';
import { flyoverFrameCm, flyoverNeighboursClear, flyoverZoneM, planFlyover, stubOf, type StreetFlyover } from './world-overpasses';
import { riverBankOfRow, riverLocalsClear, riverTileContract, ringInRiverBed } from './world-rivers';

export const STREET_REGION_VERSION = 'organic-street-region-v2';
export const FLYOVER_VERSION = 'street-flyover-v1';
export const FLYOVER_CANDIDATES = 12;
const FLYOVER_SPINE_GAP_CM = 100;
const FLYOVER_SAMPLE_SLACK_CM = 100;
export const STREET_TILE_ATTEMPTS = 32;
export const STREET_STREAM_TILE_ATTEMPTS = 8;
export const STREET_STREAM_LAST_ATTEMPTS = 24;
export const STREET_TILE_FITS = 2;
export const LOCAL_FILL_TARGET = 0.9;
export const SPINE_BORDER_RANGE_CM = 4000;
export const AVENUE_BORDER_RANGE_CM = 4500;
export const LOCAL_PORTAL_ARTERIAL_CM = 6000;
export const LOCAL_PORTAL_CORNER_CM = 5000;
export const LOCAL_PORTAL_SPACING_CM = { lo: 10000, hi: 13000 };

export interface StreetTile { readonly i: number; readonly j: number; readonly seed: string; readonly contract: StreetBorderContract; readonly network: StreetNetwork; readonly fallback?: boolean; readonly flyover?: StreetFlyover }
export type StreetTileResult = StreetTile | { readonly status: 'no-fit'; readonly i: number; readonly j: number; readonly reason: string };

function unit(text: string): number {
  return mulberry32(hashSeed(`${STREET_REGION_VERSION}/${text}`))();
}

function offset(worldSeed: string, axis: 'v' | 'h', i: number, j: number, range: number): number {
  return Math.round((unit(`${worldSeed}/${axis}/${i}/${j}`) * 2 - 1) * range) || 0;
}

function edgeLocals(worldSeed: string, axis: 'v' | 'h', i: number, j: number, arterial: number, half: number): readonly number[] {
  const rng = mulberry32(hashSeed(`${STREET_REGION_VERSION}/${worldSeed}/${axis}L/${i}/${j}`));
  const draw = (lo: number, hi: number): number => lo + (hi - lo) * rng();
  const found: number[] = [];
  for (const sign of [-1, 1]) {
    for (let at = arterial + sign * draw(LOCAL_PORTAL_ARTERIAL_CM, LOCAL_PORTAL_ARTERIAL_CM + 7000); Math.abs(at) <= half - LOCAL_PORTAL_CORNER_CM; at += sign * draw(LOCAL_PORTAL_SPACING_CM.lo, LOCAL_PORTAL_SPACING_CM.hi)) {
      found.push(Math.round(at));
    }
  }
  return found.sort((p, q) => p - q);
}

/** Border records are keyed by the shared edge, so both neighbours read the same crossing whatever loads first. */
export function streetTileContract(worldSeed: string, i: number, j: number): StreetBorderContract {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const west = offset(worldSeed, 'v', i - 1, j, SPINE_BORDER_RANGE_CM), east = offset(worldSeed, 'v', i, j, SPINE_BORDER_RANGE_CM);
  const north = offset(worldSeed, 'h', i, j - 1, AVENUE_BORDER_RANGE_CM), south = offset(worldSeed, 'h', i, j, AVENUE_BORDER_RANGE_CM);
  const river = riverTileContract(worldSeed, i, j);
  const bank = riverBankOfRow(worldSeed, j);
  const dry = (list: readonly number[], x: number, portal: number | undefined): readonly number[] =>
    portal === undefined ? list : list.filter(z => riverLocalsClear(worldSeed, i, j, x, z, portal));
  const marginal = river ? { west: river.marginal[0]!.z, east: river.marginal[river.marginal.length - 1]!.z } : null;
  return {
    west, east, north, south,
    locals: {
      west: dry(edgeLocals(worldSeed, 'v', i - 1, j, west, hz), -hx, marginal?.west),
      east: dry(edgeLocals(worldSeed, 'v', i, j, east, hz), hx, marginal?.east),
      north: bank === 1 ? [] : edgeLocals(worldSeed, 'h', i, j - 1, north, hx),
      south: bank === -1 ? [] : edgeLocals(worldSeed, 'h', i, j, south, hx),
    },
    ...(river ? { river } : {}),
  };
}

export function streetTileSeed(worldSeed: string, i: number, j: number, attempt: number): string {
  let hex = '';
  for (let k = 0; hex.length < 32; k++) hex += hashSeed(`${STREET_REGION_VERSION}/${worldSeed}/${i}/${j}/${attempt}/${k}`).toString(16).padStart(8, '0');
  return hex.slice(0, 32);
}

export function streetTileOrigin(i: number, j: number): { readonly x: number; readonly z: number } {
  return { x: i * STREET_HALF_EXTENT_CM.x * 2, z: j * STREET_HALF_EXTENT_CM.z * 2 };
}

function riverPoints(contract: StreetBorderContract): readonly StreetPointCm[] {
  const marginal = contract.river?.marginal;
  return marginal ? [marginal[0]!, marginal[marginal.length - 1]!] : [];
}

function arterialPortals(contract: StreetBorderContract): readonly string[] {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  return [`${-hx}:${contract.west}`, `${hx}:${contract.east}`, `${contract.north}:${-hz}`, `${contract.south}:${hz}`, ...riverPoints(contract).map(p => `${p.x}:${p.z}`)];
}

function localPortals(contract: StreetBorderContract): ReadonlySet<string> {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const { west, east, north, south } = contract.locals ?? { west: [], east: [], north: [], south: [] };
  return new Set([...west.map(z => `${-hx}:${z}`), ...east.map(z => `${hx}:${z}`), ...north.map(x => `${x}:${-hz}`), ...south.map(x => `${x}:${hz}`)]);
}

export function portalsHonour(network: StreetNetwork, contract: StreetBorderContract): boolean {
  const portals = new Set(network.nodes.filter(node => node.kind === 'portal').map(node => `${node.x}:${node.z}`));
  const locals = localPortals(contract);
  return arterialPortals(contract).every(key => portals.has(key)) && [...portals].every(key => locals.has(key) || arterialPortals(contract).includes(key));
}

function localFill(network: StreetNetwork, contract: StreetBorderContract): number {
  const { west, east, north, south } = contract.locals ?? { west: [], east: [], north: [], south: [] };
  const wanted = west.length + east.length + north.length + south.length;
  const emitted = network.nodes.filter(node => node.kind === 'portal').length - arterialPortals(contract).length;
  return wanted === 0 ? 1 : emitted / wanted;
}

function searchStreetTile(worldSeed: string, i: number, j: number, contract: StreetBorderContract, first: number, count: number): StreetTileResult {
  let reason = 'no attempt';
  let best: StreetTile | null = null;
  let bestFill = -1;
  let fits = 0;
  for (let attempt = first; attempt < first + count && fits < STREET_TILE_FITS; attempt++) {
    const seed = streetTileSeed(worldSeed, i, j, attempt);
    const generated = generateStreetNetwork(seed, contract);
    if (generated.status !== 'ok') { reason = `attempt ${attempt}: network ${generated.status}`; continue; }
    const { network } = generated;
    if (validateStreetNetwork(network).length || !portalsHonour(network, contract)) { reason = `attempt ${attempt}: network invalid`; continue; }
    const geometry = buildStreetGeometry(network);
    if ('status' in geometry || validateStreetGeometry(network, geometry).length) { reason = `attempt ${attempt}: geometry`; continue; }
    const fill = localFill(network, contract);
    if (fill >= LOCAL_FILL_TARGET) return { i, j, seed, contract, network };
    fits++;
    if (fill > bestFill) { best = { i, j, seed, contract, network }; bestFill = fill; }
  }
  return best ?? { status: 'no-fit', i, j, reason };
}

export function buildStreetTile(worldSeed: string, i: number, j: number): StreetTileResult {
  return searchStreetTile(worldSeed, i, j, streetTileContract(worldSeed, i, j), 0, STREET_TILE_ATTEMPTS);
}

export function searchStreamTile(worldSeed: string, i: number, j: number): StreetTileResult {
  const contract = streetTileContract(worldSeed, i, j);
  const full = searchStreetTile(worldSeed, i, j, contract, 0, STREET_STREAM_TILE_ATTEMPTS);
  if (!('status' in full)) return full;
  const arterialOnly: StreetBorderContract = { ...contract, locals: undefined };
  const fallback = searchStreetTile(worldSeed, i, j, arterialOnly, STREET_STREAM_TILE_ATTEMPTS, STREET_STREAM_TILE_ATTEMPTS);
  if (!('status' in fallback)) return { ...fallback, fallback: true };
  const last = searchStreetTile(worldSeed, i, j, arterialOnly, 2 * STREET_STREAM_TILE_ATTEMPTS, STREET_STREAM_LAST_ATTEMPTS);
  return 'status' in last ? full : { ...last, fallback: true };
}

function portalIds(nodes: readonly StreetNode[]): string {
  return nodes.filter(node => node.kind === 'portal').map(node => node.id).sort().join('|');
}

interface Stitched { readonly network: StreetNetwork; readonly inner: ReadonlySet<string>; readonly gone: ReadonlySet<string> }

function underSpine(network: StreetNetwork, adjacent: StreetEdge, west: StreetNode, east: StreetNode): StreetEdge {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const radius = pieceRadius({ a: nodes.get(adjacent.from)!, b: nodes.get(adjacent.to)!, s: adjacent.sagittaCm });
  const { center } = network.features.roundabout;
  const make = (sign: number): StreetEdge => {
    const s = Math.round(sagittaFor(west, east, radius, sign)) || 0;
    return { ...adjacent, id: `${adjacent.strokeId}:under`, from: west.id, to: east.id, sagittaCm: s, lengthCm: arcLengthCm({ a: west, b: east, s }) };
  };
  const miss = (edge: StreetEdge): number => Math.min(...streetEdgeSamples({ ...network, edges: [edge] }, edge).map(p => Math.hypot(p.x - center.x, p.z - center.z)));
  const [plus, minus] = [make(1), make(-1)];
  return miss(minus) < miss(plus) ? minus : plus;
}

function innerPoint(samples: readonly StreetPointCm[], centre: StreetPointCm, dir: StreetPointCm, limitCm: number): StreetPointCm | null {
  const need = streetHalfWidthsCm('P3').b + streetHalfWidthsCm('P4').b + FLYOVER_SPINE_GAP_CM + FLYOVER_SAMPLE_SLACK_CM;
  for (let d = 0; d <= limitCm; d += 100) {
    const p = { x: Math.round(centre.x + dir.x * d) || 0, z: Math.round(centre.z + dir.z * d) || 0 };
    if (samples.every(q => Math.hypot(q.x - p.x, q.z - p.z) >= need)) return p;
  }
  return null;
}

/** Drops the ring, runs the spine straight through and ends each avenue half on a dead-end clear of the spine band; the flyover joins the two ends. */
function stitchSpine(network: StreetNetwork): Stitched | null {
  const nodes = new Map(network.nodes.map(node => [node.id, node] as const));
  const ringIds = new Set(network.features.roundabout.nodeIds);
  const touching = (role: StreetEdge['role']): StreetEdge[] => network.edges.filter(edge => edge.role === role && (ringIds.has(edge.from) || ringIds.has(edge.to)));
  const spines = touching('spine'), arms = touching('avenue');
  const north = stubOf(network, -1), south = stubOf(network, 1);
  if (spines.length !== 2 || arms.length !== 2 || !north || !south) return null;
  const ringEnd = (edge: StreetEdge): StreetNode => nodes.get(ringIds.has(edge.from) ? edge.from : edge.to)!;
  const [west, east] = [ringEnd(spines[0]!), ringEnd(spines[1]!)].sort((p, q) => p.x - q.x) as [StreetNode, StreetNode];
  const axis = new Set([west.id, east.id, ...arms.map(arm => ringEnd(arm).id)]);
  const under = underSpine(network, spines[0]!, west, east);
  const probe: StreetNetwork = { ...network, edges: [...network.edges.filter(edge => edge.role === 'spine'), under] };
  const samples = probe.edges.flatMap(edge => streetEdgeSamples(probe, edge));
  const { center } = network.features.roundabout;
  const length = Math.hypot(south.x - north.x, south.z - north.z);
  const axisDir = { x: (south.x - north.x) / length, z: (south.z - north.z) / length };
  const removed = new Set<string>(network.edges.filter(edge => edge.role === 'roundabout' || [edge.from, edge.to].some(id => ringIds.has(id) && !axis.has(id))).map(edge => edge.id));
  const gone = new Set<string>(ringIds);
  const added: StreetEdge[] = [under];
  const inner: StreetNode[] = [];
  for (const arm of arms) {
    const sign = Math.sign((ringEnd(arm).x - center.x) * axisDir.x + (ringEnd(arm).z - center.z) * axisDir.z);
    const dir = { x: axisDir.x * sign, z: axisDir.z * sign };
    const along = (p: StreetPointCm): number => (p.x - center.x) * dir.x + (p.z - center.z) * dir.z;
    const point = innerPoint(samples, center, dir, Math.max(along(north), along(south)));
    if (!point) return null;
    const end: StreetNode = { id: `n:${point.x}:${point.z}`, x: point.x, z: point.z, kind: 'dead-end', degree: 1 };
    let near = ringEnd(arm), edge = arm;
    for (;;) {
      const far = nodes.get(edge.from === near.id ? edge.to : edge.from)!;
      removed.add(edge.id);
      if (along(far) >= along(end)) {
        const [from, to] = edge.from === near.id ? [end, far] : [far, end];
        added.push({ ...edge, from: from.id, to: to.id, lengthCm: arcLengthCm({ a: from, b: to, s: 0 }) });
        break;
      }
      gone.add(far.id);
      const next = network.edges.filter(candidate => candidate.strokeId === 'avenue' && candidate !== edge && (candidate.from === far.id || candidate.to === far.id));
      if (next.length !== 1) return null;
      near = far;
      edge = next[0]!;
    }
    inner.push(end);
  }
  gone.delete(west.id);
  gone.delete(east.id);
  const bend = (node: StreetNode): StreetNode => ({ ...node, kind: 'bend', degree: 2 });
  return {
    network: {
      ...network,
      nodes: [...network.nodes.filter(node => !gone.has(node.id)).map(node => node === west || node === east ? bend(node) : node), ...inner],
      edges: [...network.edges.filter(edge => !removed.has(edge.id)), ...added],
      features: { ...network.features, roundabout: { ...network.features.roundabout, nodeIds: [] } },
    },
    inner: new Set(inner.map(node => node.id)),
    gone,
  };
}

/** Replaces the roundabout with a plain spine under the deck, ends each avenue half on a dead-end inside its ramp and cuts the cross streets on the approaches; null when the carve strands anything. */
function carveFlyover(network: StreetNetwork, i: number, j: number): { readonly network: StreetNetwork; readonly flyover: StreetFlyover } | null {
  const stitched = stitchSpine(network);
  const flyover = stitched && planFlyover(i, j, stitched.network);
  if (!stitched || !flyover) return null;
  const base = stitched.network, origin = streetTileOrigin(i, j);
  const { cx, cz } = flyoverFrameCm(flyover, origin);
  const along = (p: StreetPointCm): number => Math.abs((p.x - cx) * flyover.dx + (p.z - cz) * flyover.dz) / 100;
  const baseNodes = new Map(base.nodes.map(node => [node.id, node] as const));
  const known = new Map([...network.nodes, ...base.nodes].map(node => [node.id, node] as const));
  const onAvenue = new Set(network.edges.filter(edge => edge.strokeId === 'avenue').flatMap(edge => [edge.from, edge.to]));
  const stubs = new Set([stubOf(base, -1)?.id, stubOf(base, 1)?.id]);
  const cutNodes = new Set([...onAvenue].filter(id => { const node = known.get(id)!; return node.kind !== 'ring' && node.kind !== 'portal' && !stubs.has(id) && !stitched.inner.has(id) && along(node) <= flyoverZoneM(flyover); }));
  const cutEdges = base.edges.filter(edge => edge.strokeId !== 'avenue' && (cutNodes.has(edge.from) || cutNodes.has(edge.to)));
  if (!flyoverNeighboursClear(base, flyover, origin, new Set(cutEdges.map(edge => edge.id)))) return null;
  const exempt = new Set(base.nodes.filter(node => node.kind === 'portal' || node.kind === 'dead-end').map(node => node.id));
  const pruned = pruneLocalStubs(baseNodes, base.edges.filter(edge => !cutEdges.includes(edge)), exempt);
  if (portalIds(pruned.nodes) !== portalIds(network.nodes)) return null;
  const alive = new Map(pruned.nodes.map(node => [node.id, baseNodes.get(node.id)!.degree === node.degree ? baseNodes.get(node.id)! : node] as const));
  let edges = pruned.edges;
  for (let joint = [...alive.values()].find(node => cutNodes.has(node.id)); joint; joint = [...alive.values()].find(node => cutNodes.has(node.id))) {
    const pair = edges.filter(edge => edge.from === joint!.id || edge.to === joint!.id);
    if (pair.length !== 2 || pair.some(edge => edge.strokeId !== 'avenue')) return null;
    const [near, far] = along(alive.get(pair[0]!.from === joint.id ? pair[0]!.to : pair[0]!.from)!) <= along(alive.get(pair[1]!.from === joint.id ? pair[1]!.to : pair[1]!.from)!) ? pair : [pair[1]!, pair[0]!];
    const end = far!.from === joint.id ? far!.to : far!.from;
    const merged = near!.from === joint.id ? { ...near!, from: end } : { ...near!, to: end };
    const a = alive.get(merged.from)!, b = alive.get(merged.to)!;
    edges = edges.filter(edge => edge !== far).map(edge => edge === near ? { ...merged, lengthCm: arcLengthCm({ a, b, s: 0 }) } : edge);
    alive.delete(joint.id);
  }
  const flown = edges.map((edge): StreetEdge => edge.strokeId === 'avenue' && (stitched.inner.has(edge.from) || stitched.inner.has(edge.to)) ? { ...edge, role: 'flyover' } : edge);
  if (flown.filter(edge => edge.role === 'flyover').length !== 2) return null;
  return { network: { ...base, nodes: [...alive.values()], edges: flown }, flyover };
}

function flyoverCandidate(worldSeed: string, i: number, j: number, base: StreetTileResult): { readonly tile: StreetTile; readonly flyover: StreetFlyover } | null {
  if ('status' in base) return null;
  const carved = carveFlyover(base.network, i, j);
  if (!carved || validateStreetNetwork(carved.network).length || !portalsHonour(carved.network, base.contract)) return null;
  const geometry = buildStreetGeometry(carved.network);
  if ('status' in geometry || validateStreetGeometry(carved.network, geometry).length) return null;
  return { tile: { ...base, network: carved.network, flyover: carved.flyover }, flyover: carved.flyover };
}

export interface FlyoverRecord { readonly tile: StreetTile; readonly flyover: StreetFlyover }

const flyoverMemo = new Map<string, FlyoverRecord | null>();
const rejectedTiles = new Map<string, StreetTileResult>();

const candidateMemo = new Map<string, readonly { i: number; j: number }[]>();

export function flyoverCandidates(worldSeed: string): readonly { readonly i: number; readonly j: number }[] {
  const known = candidateMemo.get(worldSeed);
  if (known) return known;
  const cells: { i: number; j: number }[] = [];
  for (let j = -CITY_TILE_RADIUS; j <= CITY_TILE_RADIUS; j++) {
    if (riverBankOfRow(worldSeed, j) !== 0) continue;
    for (let i = -CITY_TILE_RADIUS; i <= CITY_TILE_RADIUS; i++) cells.push({ i, j });
  }
  const rank = ({ i, j }: { i: number; j: number }): number => hashSeed(`${FLYOVER_VERSION}/${worldSeed}/${i}/${j}`);
  const ranked = cells.sort((p, q) => rank(p) - rank(q) || p.j - q.j || p.i - q.i).slice(0, FLYOVER_CANDIDATES);
  candidateMemo.set(worldSeed, ranked);
  return ranked;
}

/** One flyover per city: the first hash-ranked tile of the city box, off the river rows, whose avenue passes the plan. */
export function searchFlyover(worldSeed: string): FlyoverRecord | null {
  for (const { i, j } of flyoverCandidates(worldSeed)) {
    const base = searchStreamTile(worldSeed, i, j);
    const found = flyoverCandidate(worldSeed, i, j, base);
    if (found) return found;
    rejectedTiles.set(`${worldSeed}/${i},${j}`, base);
  }
  return null;
}

export function flyoverTile(worldSeed: string): FlyoverRecord | null {
  if (!flyoverMemo.has(worldSeed)) flyoverMemo.set(worldSeed, searchFlyover(worldSeed));
  return flyoverMemo.get(worldSeed)!;
}

export function buildStreetStreamTile(worldSeed: string, i: number, j: number): StreetTileResult {
  if (!flyoverCandidates(worldSeed).some(cell => cell.i === i && cell.j === j)) return searchStreamTile(worldSeed, i, j);
  const record = flyoverTile(worldSeed);
  if (record && record.tile.i === i && record.tile.j === j) return record.tile;
  const key = `${worldSeed}/${i},${j}`;
  const known = rejectedTiles.get(key);
  if (!known) return searchStreamTile(worldSeed, i, j);
  rejectedTiles.delete(key);
  return known;
}

export const STREET_REGION_RADIUS = 1;

export type StreetRegionJob =
  | { readonly kind: 'tile'; readonly seed: string; readonly i: number; readonly j: number }
  | { readonly kind: 'region'; readonly seed: string; readonly tiles: readonly StreetTile[] };

export type StreetRegionResult = { readonly city: StreetCity; readonly tiles: readonly StreetTile[] } | { readonly status: 'no-fit'; readonly reason: string };

export function moved(p: StreetPointCm, origin: StreetPointCm): StreetPointCm {
  return { x: p.x + origin.x, z: p.z + origin.z };
}

export const nodeKey = (p: StreetPointCm): string => `n:${p.x}:${p.z}`;

export function arterialKeys(tiles: readonly StreetTile[]): ReadonlySet<string> {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  return new Set(tiles.flatMap(({ i, j, contract }) => {
    const origin = streetTileOrigin(i, j);
    return [{ x: -hx, z: contract.west }, { x: hx, z: contract.east }, { x: contract.north, z: -hz }, { x: contract.south, z: hz }, ...riverPoints(contract)].map(p => nodeKey(moved(p, origin)));
  }));
}

export function pruneLocalStubs(nodes: ReadonlyMap<string, StreetNode>, edges: readonly StreetEdge[], arterial: ReadonlySet<string>): { readonly nodes: StreetNode[]; readonly edges: StreetEdge[] } {
  let kept = [...edges];
  let degree = new Map<string, number>();
  for (;;) {
    degree = new Map<string, number>();
    for (const edge of kept) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    const next = kept.filter(edge => edge.role === 'flyover' || ![edge.from, edge.to].some(id => degree.get(id) === 1 && !arterial.has(id)));
    if (next.length === kept.length) break;
    kept = next;
  }
  const alive = [...nodes.values()].filter(node => degree.has(node.id)).map((node): StreetNode => {
    const count = degree.get(node.id)!;
    if (node.kind === 'ring' || node.kind === 'portal') return { ...node, degree: count };
    return { ...node, degree: count, kind: count >= 3 ? 'junction' : 'bend' };
  });
  return { nodes: alive, edges: kept };
}

export function mergeTileGraph(tiles: readonly StreetTile[]): { readonly nodes: Map<string, StreetNode>; readonly edges: StreetEdge[]; readonly roundabouts: StreetRoundabout[] } {
  const nodes = new Map<string, StreetNode>();
  const edges: StreetEdge[] = [];
  const roundabouts: StreetRoundabout[] = [];
  for (const tile of tiles) {
    const origin = streetTileOrigin(tile.i, tile.j);
    const { network } = tile;
    const ids = new Map<string, string>();
    for (const node of network.nodes) {
      const at = moved(node, origin), id = nodeKey(at);
      ids.set(node.id, id);
      const seen = nodes.get(id);
      nodes.set(id, seen
        ? { ...seen, kind: 'bend', degree: seen.degree + node.degree }
        : { id, x: at.x, z: at.z, kind: node.kind, degree: node.degree });
    }
    const prefix = `t${tile.i}_${tile.j}/`;
    for (const edge of network.edges) {
      edges.push({ ...edge, id: prefix + edge.id, strokeId: prefix + edge.strokeId, from: ids.get(edge.from)!, to: ids.get(edge.to)! });
    }
    const ring = network.features.roundabout;
    roundabouts.push({ center: moved(ring.center, origin), radiusCm: ring.radiusCm, nodeIds: ring.nodeIds.map(id => ids.get(id)!) });
  }
  return { nodes, edges, roundabouts };
}

export function mergeStreetTiles(worldSeed: string, tiles: readonly StreetTile[], radius: number): StreetNetwork {
  const span = 2 * radius + 1;
  const { nodes, edges, roundabouts } = mergeTileGraph(tiles);
  const pruned = pruneLocalStubs(nodes, edges, arterialKeys(tiles));
  const centre = tiles.find(tile => tile.i === 0 && tile.j === 0) ?? tiles[0]!;
  const ring = roundabouts[tiles.indexOf(centre)]!;
  const prefix = `t${centre.i}_${centre.j}/`;
  const { features } = centre.network;
  return {
    version: STREET_NETWORK_VERSION, seed: worldSeed, attempt: 0,
    halfExtentCm: { x: STREET_HALF_EXTENT_CM.x * span, z: STREET_HALF_EXTENT_CM.z * span },
    nodes: pruned.nodes, edges: pruned.edges,
    features: { ...features, roundabout: ring, roundabouts,
      oneWayPair: [prefix + features.oneWayPair[0], prefix + features.oneWayPair[1]],
      spineStrokeId: prefix + features.spineStrokeId, avenueStrokeId: prefix + features.avenueStrokeId },
  };
}

export function streetRegionCells(radius = STREET_REGION_RADIUS): readonly { readonly i: number; readonly j: number }[] {
  const cells: { i: number; j: number }[] = [];
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) cells.push({ i, j });
  return cells;
}

export function buildStreetRegion(worldSeed: string, measure: NativeParcelMeasure, radius = STREET_REGION_RADIUS): StreetRegionResult {
  const tiles: StreetTile[] = [];
  for (const { i, j } of streetRegionCells(radius)) {
    const tile = buildStreetTile(worldSeed, i, j);
    if ('status' in tile) return { status: 'no-fit', reason: `tile ${i},${j}: ${tile.reason}` };
    tiles.push(tile);
  }
  return assembleStreetRegion(worldSeed, tiles, measure, radius);
}

const STREET_DENSITY_ATTEMPTS = 5;

type StreetCityAttempt = { readonly city: StreetCity } | { readonly reason: string; readonly ids: readonly string[] };

function attemptStreetCity(worldSeed: string, tiles: readonly StreetTile[], network: StreetNetwork, measure: NativeParcelMeasure, landUse: StreetLandUseAt): StreetCityAttempt {
  const built = buildStreetGeometry(network);
  if ('status' in built) return { reason: `region geometry: ${built.reason}`, ids: [built.reason] };
  const geometryIssues = validateStreetGeometry(network, built);
  if (geometryIssues.length) return { reason: `region geometry invalid: ${geometryIssues[0]!.kind}`, ids: geometryIssues.flatMap(issue => issue.ids) };
  const geometry: StreetGeometry = { ...built, faces: built.faces.filter(face => !ringInRiverBed(worldSeed, face.outer)) };
  const landmarks = planStreetLandmarks(worldSeed, tiles, network, geometry, landUse);
  const { parcels, pockets } = planStreetPockets(worldSeed, tiles, network, geometry, buildStreetParcels(network, geometry, measure, landmarks.map(landmarkRing), landUse), landmarks, landUse);
  const parcelIssues = validateStreetParcels(network, geometry, parcels);
  if (parcelIssues.length) return { reason: `region parcels invalid: ${parcelIssues[0]!.kind}`, ids: parcelIssues.flatMap(issue => issue.ids) };
  return { city: { network, geometry, parcels, landmarks, pockets } };
}

export function assembleStreetRegion(worldSeed: string, tiles: readonly StreetTile[], measure: NativeParcelMeasure, radius = STREET_REGION_RADIUS): StreetRegionResult {
  const merged = mergeStreetTiles(worldSeed, tiles, radius);
  const landUse = streetLandUse(worldSeed, tiles);
  let skip: ReadonlySet<string> | 'all' = new Set<string>();
  for (let attempt = 0; attempt < STREET_DENSITY_ATTEMPTS; attempt++) {
    const ring = skip === 'all' || skip.has(STREET_PERIMETER_KEY) ? null : perimeterRoad(merged);
    const dense = rowStreets(worldSeed, densifyStreetRegion(worldSeed, ring?.network ?? merged, radius, skip), landUse, radius, skip);
    const density = { network: dense.network, owners: new Map([...(ring?.owners ?? []), ...dense.owners]) };
    const built = attemptStreetCity(worldSeed, tiles, density.network, measure, landUse);
    if ('city' in built) return { city: built.city, tiles: [...tiles] };
    if (skip === 'all') break;
    const dropped: ReadonlySet<string> = skip;
    const fresh: string[] = [...streetDensityCulprits(density.owners, built.ids)].filter(key => !dropped.has(key));
    skip = fresh.length ? new Set([...dropped, ...fresh]) : 'all';
  }
  const plain = attemptStreetCity(worldSeed, tiles, merged, measure, landUse);
  return 'city' in plain ? { city: plain.city, tiles: [...tiles] } : { status: 'no-fit', reason: plain.reason };
}
