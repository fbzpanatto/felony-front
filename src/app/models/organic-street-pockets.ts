import { landmarkRing } from './organic-street-density';
import { freezeDistrict } from './organic-district-geometry';
import type { BlockFace, StreetGeometry, StreetSurface } from './organic-street-geometry';
import type { StreetLandmark } from './organic-street-city';
import { isIsland } from './organic-street-landmarks';
import type { StreetLandUseAt, StreetZone } from './organic-street-landuse';
import { hashSeed, STREET_HALF_EXTENT_CM, type StreetNetwork, type StreetPointCm } from './organic-street-network';
import { cumulative, pointAt, ringsTouch, runPoints, strictlyInside, type StreetOpenSpace, type StreetParcels } from './organic-street-parcels';
import type { StreetTile } from './organic-street-region';
import { hash2 } from './utils';

export interface StreetPocket {
  readonly id: string;
  readonly faceId: string;
  readonly hub: StreetPointCm;
  readonly gates: readonly StreetPointCm[];
  readonly roll: number;
}

export const SQUARE_HUB_CM = 900;
export const SQUARE_PATH_CM = 340;
const SQUARES_PER_TILE = 2;
const AREA_CM2 = { min: 1.5e7, max: 1.2e8, urbanMax: 4.5e7 };
const MIN_SIDE_CM = 3000;
const MIN_EMPTY_SHARE = 0.4;
const GATE_TRIM_CM = 50;
const LOCAL_STREET_MIN_AREA = 60_000_000;
export const LOCAL_STREET_WIDTH_CM = 400;
export const LOCAL_STREET_RESERVE_CM = 580;
const ROLL_RANGE = 0xffffff;
const SEED_SALT_RANGE = 9973;
const ZONE_RANK: Readonly<Record<StreetZone, number>> = { residential: 0, suburb: 0, commercial: 1, downtown: 1, civic: 1, industrial: 9 };

type Ring = readonly StreetPointCm[];

interface Candidate {
  readonly face: BlockFace;
  readonly hub: StreetPointCm;
  readonly rank: number;
  readonly share: number;
  readonly order: number;
}

function boxOf(ring: Ring): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const xs = ring.map(p => p.x), zs = ring.map(p => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

function area2(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    sum += a.x * b.z - b.x * a.z;
  }
  return sum;
}

function centroid(ring: Ring): StreetPointCm {
  let x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, cross = a.x * b.z - b.x * a.z;
    x += (a.x + b.x) * cross;
    z += (a.z + b.z) * cross;
  }
  const k = 3 * area2(ring);
  return { x: Math.round(x / k) || 0, z: Math.round(z / k) || 0 };
}

function squareAround(c: StreetPointCm, size: number): Ring {
  const h = size / 2;
  return [{ x: c.x - h, z: c.z - h }, { x: c.x + h, z: c.z - h }, { x: c.x + h, z: c.z + h }, { x: c.x - h, z: c.z + h }];
}

function stripRing(from: StreetPointCm, to: StreetPointCm, width = SQUARE_PATH_CM): Ring {
  const dx = to.x - from.x, dz = to.z - from.z, length = Math.hypot(dx, dz) || 1;
  const nx = -dz / length * width / 2, nz = dx / length * width / 2;
  return [{ x: from.x + nx, z: from.z + nz }, { x: to.x + nx, z: to.z + nz }, { x: to.x - nx, z: to.z - nz }, { x: from.x - nx, z: from.z - nz }];
}

function gatesOf(face: BlockFace, hub: StreetPointCm, obstacles?: readonly Ring[], width = SQUARE_PATH_CM): StreetPointCm[] {
  const gates: StreetPointCm[] = [];
  for (const run of face.runs) {
    if (run.source.kind !== 'edge') continue;
    const points = runPoints(face.outer, run), cum = cumulative(points);
    const fractions = width === LOCAL_STREET_RESERVE_CM
      ? [0.5, 0.25, 0.75, 0.125, 0.875, 0.375, 0.625, 0.0625, 0.1875, 0.3125, 0.4375, 0.5625, 0.6875, 0.8125, 0.9375]
      : obstacles ? [0.5, 0.25, 0.75, 0.125, 0.875] : [0.5];
    for (const fraction of fractions) {
      const mid = pointAt(points, cum, cum[cum.length - 1]! * fraction);
      const gate = { x: Math.round(mid.x) || 0, z: Math.round(mid.z) || 0 };
      const reach = Math.hypot(gate.x - hub.x, gate.z - hub.z);
      if (reach <= GATE_TRIM_CM) continue;
      const back = { x: gate.x + (hub.x - gate.x) * GATE_TRIM_CM / reach, z: gate.z + (hub.z - gate.z) * GATE_TRIM_CM / reach };
      if (!strictlyInside(stripRing(hub, back, width), face.outer)) continue;
      if (obstacles) {
        const path = stripRing(hub, gate, width);
        if (obstacles.some(ring => ringsTouch(path, ring))) continue;
      }
      gates.push(gate);
      break;
    }
  }
  return gates;
}

export function streetCourtyard(face: BlockFace, space: StreetOpenSpace, exclusions: readonly Ring[]): Pick<StreetPocket, 'hub' | 'gates'> | null {
  if (!space.holes.length || Math.abs(face.area2) / 2 < AREA_CM2.min) return null;
  const hub = centroid(face.outer);
  const footprint = squareAround(hub, SQUARE_HUB_CM);
  const obstacles = [...space.holes, ...exclusions];
  if (!strictlyInside(footprint, face.outer) || obstacles.some(ring => ringsTouch(footprint, ring))) return null;
  const gates = gatesOf(face, hub, obstacles).sort((a, b) =>
    Math.hypot(a.x - hub.x, a.z - hub.z) - Math.hypot(b.x - hub.x, b.z - hub.z));
  const first = gates[0];
  if (!first) return null;
  const opposite = gates.find(gate => (gate.x - hub.x) * (first.x - hub.x) + (gate.z - hub.z) * (first.z - hub.z) < 0);
  const second = opposite ?? gates[1];
  return { hub, gates: second ? [first, second] : [first] };
}

export interface LocalCourtyardStreet {
  readonly road: Ring;
  readonly walk: Ring;
  readonly gates: readonly [StreetPointCm, StreetPointCm];
}

function streetRibbon(hub: StreetPointCm, a: StreetPointCm, b: StreetPointCm, width: number): Ring {
  const [la, lh, , ra] = stripRing(a, hub, width);
  const [lhb, lb, rb] = stripRing(hub, b, width);
  const ax = lh!.x - hub.x, az = lh!.z - hub.z;
  const bx = lhb!.x - hub.x, bz = lhb!.z - hub.z;
  const scale = 1 / (1 + (ax * bx + az * bz) / (width * width / 4));
  const mx = (ax + bx) * scale, mz = (az + bz) * scale;
  return [la!, { x: hub.x + mx, z: hub.z + mz }, lb!, rb!, { x: hub.x - mx, z: hub.z - mz }, ra!];
}

export function localCourtyardStreet(face: BlockFace, space: Pick<StreetOpenSpace, 'holes'>, hub: StreetPointCm,
  exclusions: readonly Ring[], carriageways: readonly StreetSurface[]): LocalCourtyardStreet | null {
  if (face.area2 / 2 < LOCAL_STREET_MIN_AREA) return null;
  const obstacles = [...space.holes, ...exclusions];
  const gates = gatesOf(face, hub, obstacles, LOCAL_STREET_RESERVE_CM);
  const mouths = gates.flatMap(gate => {
    const dx = gate.x - hub.x, dz = gate.z - hub.z, length = Math.hypot(dx, dz);
    if (length < 2200) return [];
    const to = (distance: number) => ({ x: gate.x + dx / length * distance, z: gate.z + dz / length * distance });
    for (const depth of [400, 320, 480, 240, 560]) {
      const at = to(depth);
      const joins = carriageways.find(road => strictlyInside(squareAround(at, 10), road.outer));
      if (joins) return [{ gate, at, joins }];
    }
    return [];
  });
  for (const a of mouths) for (const b of mouths) {
    if (a.joins.ownerId === b.joins.ownerId) continue;
    const dot = (a.gate.x - hub.x) * (b.gate.x - hub.x) + (a.gate.z - hub.z) * (b.gate.z - hub.z);
    if (dot >= 0.15 * Math.hypot(a.gate.x - hub.x, a.gate.z - hub.z) * Math.hypot(b.gate.x - hub.x, b.gate.z - hub.z)) continue;
    const road = streetRibbon(hub, a.at, b.at, LOCAL_STREET_WIDTH_CM);
    const walk = streetRibbon(hub, a.gate, b.gate, LOCAL_STREET_RESERVE_CM);
    if (obstacles.some(ring => ringsTouch(walk, ring) || ringsTouch(road, ring))) continue;
    return { road, walk, gates: [a.gate, b.gate] };
  }
  return null;
}

export interface ReservedLocalStreet extends LocalCourtyardStreet {
  readonly faceId: string;
  readonly hub: StreetPointCm;
}

export function reserveLocalStreets(geometry: StreetGeometry, exclusions: readonly Ring[], landUse: StreetLandUseAt): ReservedLocalStreet[] {
  const carriageways = geometry.surfaces.filter(surface => surface.kind === 'carriageway');
  const faces = geometry.faces.filter(face => face.area2 / 2 >= LOCAL_STREET_MIN_AREA)
    .sort((a, b) => b.area2 - a.area2 || a.id.localeCompare(b.id, 'en'));
  const streets: ReservedLocalStreet[] = [];
  for (const face of faces) {
    const hub = centroid(face.outer);
    if (landUse(hub).zone === 'industrial' || !strictlyInside(squareAround(hub, SQUARE_HUB_CM), face.outer)) continue;
    const street = localCourtyardStreet(face, { holes: [] }, hub, exclusions, carriageways);
    if (!street) continue;
    streets.push({ ...street, hub, faceId: face.id });
    if (streets.length === 2) break;
  }
  return streets;
}

export interface CourtyardPlot {
  readonly center: StreetPointCm;
  readonly path: StreetPointCm;
  readonly yaw: number;
  readonly envelope: Ring;
}

export function courtyardPlots(face: BlockFace, space: StreetOpenSpace, court: Pick<StreetPocket, 'hub' | 'gates'>, exclusions: readonly Ring[], street?: LocalCourtyardStreet | null): CourtyardPlot[] {
  if (face.area2 / 2 < LOCAL_STREET_MIN_AREA) return [];
  const { hub } = court;
  const gates = street?.gates ?? court.gates;
  const setback = street ? LOCAL_STREET_RESERVE_CM / 2 - 170 : 0;
  const obstacles = [...space.holes, ...exclusions, squareAround(hub, SQUARE_HUB_CM),
    ...(street ? [street.walk] : gates.map(gate => stripRing(hub, gate)))];
  const plots: CourtyardPlot[] = [];
  for (const fraction of [0.36, 0.64, 0.82]) {
    for (const gate of gates) {
      const dx = gate.x - hub.x, dz = gate.z - hub.z;
      const length = Math.hypot(dx, dz);
      if (length < 2500) continue;
      const tx = dx / length, tz = dz / length;
      const path = { x: hub.x + dx * fraction, z: hub.z + dz * fraction };
      for (const side of [1, -1]) {
        const nx = -tz * side, nz = tx * side;
        const at = (along: number, away: number): StreetPointCm => ({
          x: path.x + tx * along + nx * (away + setback),
          z: path.z + tz * along + nz * (away + setback),
        });
        const envelope = [at(-750, 175), at(750, 175), at(750, 2060), at(-750, 2060)];
        if (!strictlyInside(envelope, face.outer) || obstacles.some(ring => ringsTouch(envelope, ring))) continue;
        plots.push({ center: at(0, 1220), path: at(0, street ? 160 : 0), yaw: Math.atan2(-nx, -nz), envelope });
        obstacles.push(envelope);
        if (plots.length >= (street ? 6 : 4)) return plots;
      }
    }
  }
  return plots;
}

function candidatesIn(tile: StreetTile, geometry: StreetGeometry, edges: ReadonlyMap<string, StreetNetwork['edges'][number]>, lotArea: ReadonlyMap<string, number>, landmarks: readonly Ring[], landUse: StreetLandUseAt, salt: number): Candidate[] {
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const bounds = { minX: tile.i * 2 * hx - hx, maxX: tile.i * 2 * hx + hx, minZ: tile.j * 2 * hz - hz, maxZ: tile.j * 2 * hz + hz };
  return geometry.faces.flatMap((face): Candidate[] => {
    const box = boxOf(face.outer);
    if (box.minX < bounds.minX || box.maxX > bounds.maxX || box.minZ < bounds.minZ || box.maxZ > bounds.maxZ) return [];
    const area = Math.abs(face.area2) / 2;
    if (area < AREA_CM2.min || area > AREA_CM2.max || Math.min(box.maxX - box.minX, box.maxZ - box.minZ) < MIN_SIDE_CM || isIsland(face, edges)) return [];
    const share = 1 - (lotArea.get(face.id) ?? 0) / area;
    if (share < MIN_EMPTY_SHARE || landmarks.some(ring => ringsTouch(face.outer, ring))) return [];
    const hub = centroid(face.outer), rank = ZONE_RANK[landUse(hub).zone];
    if (rank > 1 || (rank === 1 && area > AREA_CM2.urbanMax) || !strictlyInside(squareAround(hub, SQUARE_HUB_CM), face.outer)) return [];
    return [{ face, hub, rank, share, order: hash2(hub.x + salt, hub.z) }];
  }).sort((a, b) => a.rank - b.rank || b.share - a.share || a.order - b.order);
}

function pruned(parcels: StreetParcels, squares: ReadonlySet<string>): StreetParcels {
  const lotFace = new Map(parcels.lots.map(lot => [lot.id, lot.faceId]));
  const placementFace = new Map(parcels.placements.map(placement => [placement.id, lotFace.get(placement.lotId)!]));
  const openSpaces = parcels.openSpaces.map((space): StreetOpenSpace => squares.has(space.faceId)
    ? { id: space.id, faceId: space.faceId, kind: 'park', outer: space.outer.map(p => ({ x: p.x, z: p.z })), holes: [] }
    : space);
  return freezeDistrict({
    ...parcels,
    lots: parcels.lots.filter(lot => !squares.has(lot.faceId)),
    placements: parcels.placements.filter(placement => !squares.has(lotFace.get(placement.lotId)!)),
    colliders: parcels.colliders.filter(collider => !squares.has(placementFace.get(collider.placementId)!)),
    openSpaces,
  });
}

export function planStreetPockets(worldSeed: string, tiles: readonly StreetTile[], network: StreetNetwork, geometry: StreetGeometry, parcels: StreetParcels, landmarks: readonly StreetLandmark[], landUse: StreetLandUseAt): { readonly parcels: StreetParcels; readonly pockets: readonly StreetPocket[] } {
  const salt = hashSeed(worldSeed) % SEED_SALT_RANGE;
  const edges = new Map(network.edges.map(edge => [edge.id, edge]));
  const lotArea = new Map<string, number>();
  for (const lot of parcels.lots) lotArea.set(lot.faceId, (lotArea.get(lot.faceId) ?? 0) + Math.abs(area2(lot.outer)) / 2);
  const rings = landmarks.map(landmarkRing);
  const pockets: StreetPocket[] = [];
  for (const tile of tiles) {
    const chosen: StreetPocket[] = [];
    for (const { face, hub, rank } of candidatesIn(tile, geometry, edges, lotArea, rings, landUse, salt)) {
      if (chosen.length >= (rank === 0 ? SQUARES_PER_TILE : 1)) break;
      const gates = gatesOf(face, hub);
      if (!gates.length) continue;
      chosen.push({ id: `square:${face.id}`, faceId: face.id, hub, gates, roll: Math.floor(hash2(Math.round(hub.x / 50) + salt, Math.round(hub.z / 50)) * ROLL_RANGE) });
    }
    pockets.push(...chosen.sort((a, b) => (a.id < b.id ? -1 : 1)));
  }
  if (!pockets.length) return { parcels, pockets };
  return { parcels: pruned(parcels, new Set(pockets.map(pocket => pocket.faceId))), pockets: freezeDistrict(pockets) };
}
