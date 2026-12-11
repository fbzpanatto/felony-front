const SCHEMA = 'region-plan-v1';
const CHUNK = 80;
const REGION = 8 * CHUNK;
const HALF_CHUNK = CHUNK / 2;
const REGION_MIN = -0x80000000;

export interface RegionCoord {
  readonly i: number;
  readonly j: number;
}

interface Point {
  readonly x: number;
  readonly z: number;
}

type Axis = 'x' | 'z';
type Profile = 'arterial' | 'collector' | 'local';
type Directions = 'both' | 'forward' | 'reverse';
type LandUse = 'residential' | 'commercial' | 'industrial' | 'park' | 'suburban' | 'riverfront';
type LandmarkKind = 'home' | 'workshop' | 'bank' | 'police';

interface RoadNode extends Point {
  readonly id: string;
  readonly level: 0;
}

export interface RegionPortal extends RoadNode {
  readonly owner: RegionCoord;
  readonly neighbor: RegionCoord;
  readonly tangent: Point;
  readonly profile: 'arterial';
  readonly directions: 'both';
  readonly elevation: 0;
}

interface RoadEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly profile: Profile;
  readonly directions: Directions;
  readonly points: readonly Point[];
}

interface District {
  readonly id: string;
  readonly accessNodeId: string;
  readonly use: LandUse;
  readonly densityPermille: number;
  readonly orientation: Point;
}

interface Landmark {
  readonly id: string;
  readonly kind: LandmarkKind;
  readonly districtId: string;
  readonly accessNodeId: string;
}

interface WaterReservation {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly crossing: {
    readonly roadId: string;
    readonly x: number;
    readonly halfWidth: number;
  };
}

export interface RegionPlan {
  readonly id: string;
  readonly coord: RegionCoord;
  readonly portals: readonly RegionPortal[];
  readonly nodes: readonly RoadNode[];
  readonly edges: readonly RoadEdge[];
  readonly districts: readonly District[];
  readonly landmarks: readonly Landmark[];
  readonly water: WaterReservation | null;
}

const SIDES = [
  { i: 0, j: -1 }, { i: 1, j: 0 }, { i: 0, j: 1 }, { i: -1, j: 0 },
] as const;
const LANDMARKS = ['home', 'workshop', 'bank', 'police'] as const;
const DOMAIN = {
  portalX: 1, portalZ: 2, center: 3, arterial: 4, district: 5,
  local: 6, landmarks: 7, water: 8,
} as const;

function validCoord({ i, j }: RegionCoord): boolean {
  return (i | 0) === i && (j | 0) === j;
}

function origin(index: number): number {
  return index * REGION - HALF_CHUNK;
}

export function regionAtPosition(x: number, z: number): RegionCoord {
  const i = Math.floor((x + HALF_CHUNK) / REGION);
  const j = Math.floor((z + HALF_CHUNK) / REGION);
  if (!validCoord({ i, j })) throw new RangeError('Unsupported regional planning position');
  return { i, j };
}

function hashByte(hash: number, byte: number): number {
  return Math.imul(hash ^ byte, 0x01000193);
}

function seedPrefix(seed: string): number {
  if (!/^[0-9a-f]{32}$/.test(seed)) throw new RangeError('Invalid regional planning seed');
  let prefix = 0x811c9dc5;
  for (const byte of SCHEMA) prefix = hashByte(prefix, byte.charCodeAt(0));
  for (let i = 0; i < seed.length; i += 2) prefix = hashByte(prefix, parseInt(seed.slice(i, i + 2), 16));
  return prefix;
}

function decision(prefix: number, domain: number, i: number, j: number, slot = 0): number {
  let hash = hashByte(prefix, domain);
  for (const n of [i, j, slot]) {
    for (let offset = 0; offset < 32; offset += 8) hash = hashByte(hash, (n >>> offset) & 255);
  }
  return hash >>> 0;
}

function portalAt(prefix: number, axis: Axis, i: number, j: number): RegionPortal {
  const owner = { i, j };
  const alongX = axis === 'x';
  const neighbor = { i: i + Number(alongX), j: j + Number(!alongX) };
  const domain = alongX ? DOMAIN.portalX : DOMAIN.portalZ;
  const offset = 274 + 4 * (decision(prefix, domain, i, j) % 25);
  return {
    id: `${SCHEMA}:portal:${axis}:${i}:${j}`,
    owner, neighbor,
    x: origin(i) + (alongX ? REGION : offset),
    z: origin(j) + (alongX ? offset : REGION),
    tangent: alongX ? { x: 1, z: 0 } : { x: 0, z: 1 },
    profile: 'arterial', directions: 'both', level: 0, elevation: 0,
  };
}

export function sharedRegionPortal(seed: string, a: RegionCoord, b: RegionCoord): RegionPortal | null {
  const di = b.i - a.i;
  const dj = b.j - a.j;
  if (!validCoord(a) || !validCoord(b) || Math.abs(di) + Math.abs(dj) !== 1) return null;
  return portalAt(seedPrefix(seed), di !== 0 ? 'x' : 'z', Math.min(a.i, b.i) | 0, Math.min(a.j, b.j) | 0);
}

function densityAt(prefix: number, x: number, z: number): number {
  const span = REGION * 3;
  const i = Math.floor(x / span);
  const j = Math.floor(z / span);
  const u = x - i * span;
  const v = z - j * span;
  const value = (dx: number, dz: number) => decision(prefix, DOMAIN.district, i + dx, j + dz) % 1001;
  return Math.round(((value(0, 0) * (span - u) + value(1, 0) * u) * (span - v)
    + (value(0, 1) * (span - u) + value(1, 1) * u) * v) / (span * span));
}

function landUse(density: number, riverfront: boolean): LandUse {
  if (riverfront) return 'riverfront';
  if (density < 240) return 'park';
  if (density < 390) return 'suburban';
  if (density < 575) return 'residential';
  if (density < 740) return 'commercial';
  return 'industrial';
}

export function planRegion(seed: string, coord: RegionCoord): RegionPlan {
  if (!validCoord(coord)) throw new RangeError('Unsupported region coordinates');
  const { i, j } = coord;
  const prefix = seedPrefix(seed);
  const id = `${SCHEMA}:${i | 0}:${j | 0}`;
  const x0 = origin(i), z0 = origin(j);
  const cx = x0 + 308 + decision(prefix, DOMAIN.center, i, j, 0) % 25;
  const cz = z0 + 308 + decision(prefix, DOMAIN.center, i, j, 1) % 25;
  const nodes: RoadNode[] = [];
  const portals: RegionPortal[] = [];
  const edges: RoadEdge[] = [];
  const districts: District[] = [];
  const landmarks: Landmark[] = [];
  const addNode = (name: string, x: number, z: number): RoadNode => {
    const node: RoadNode = { id: `${id}:${name}`, x, z, level: 0 };
    nodes.push(node);
    return node;
  };
  const addEdge = (name: string, from: RoadNode, to: RoadNode, profile: Profile,
    directions: Directions = 'both', via?: Point): RoadEdge => {
    const endpoints = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];
    const points = via ? [endpoints[0], via, endpoints[1]] : endpoints;
    const edge = { id: `${id}:${name}`, from: from.id, to: to.id, profile, directions, points };
    edges.push(edge);
    return edge;
  };

  // The ring guarantees a two-way connection before adding any variant shortcuts.
  const ring = SIDES.map((side, index) => addNode(`artery:${index}`, cx + 112 * side.i, cz + 112 * side.j));
  const waterGroup = Math.floor(j / 5);
  const river = j > REGION_MIN && j === waterGroup * 5 + decision(prefix, DOMAIN.water, 0, waterGroup) % 5;
  let crossing: WaterReservation['crossing'] | null = null;
  for (const [index, side] of SIDES.entries()) {
    const adjacent = { i: i + side.i, j: j + side.j };
    if (!validCoord(adjacent)) continue;
    const axis = side.i !== 0 ? 'x' : 'z';
    const portal = portalAt(prefix, axis, Math.min(i, adjacent.i) | 0, Math.min(j, adjacent.j) | 0);
    portals.push(portal);
    nodes.push(portal);
    const inset = index === 0 && river ? 144 : 64;
    const edge = addEdge(`approach:${index}`, portal, ring[index], 'arterial', 'both',
      { x: portal.x - side.i * inset, z: portal.z - side.j * inset });
    if (index === 0 && river) crossing = { roadId: edge.id, x: portal.x, halfWidth: 32 };
  }

  const shortcut = decision(prefix, DOMAIN.arterial, i, j) % 3;
  const hub = shortcut === 2 ? addNode('hub', cx, cz) : null;
  if (hub) {
    for (const [index, at] of ring.entries()) addEdge(`hub-link:${index}`, at, hub, 'collector');
  } else {
    addEdge(`cross-town:${shortcut}`, ring[shortcut], ring[shortcut + 2], 'collector');
  }

  const landmarkKinds = [...LANDMARKS];
  for (let slot = landmarkKinds.length - 1; slot > 0; slot--) {
    const other = (decision(prefix, DOMAIN.landmarks, i, j, slot) >>> 16) % (slot + 1);
    [landmarkKinds[slot], landmarkKinds[other]] = [landmarkKinds[other], landmarkKinds[slot]];
  }
  for (const [index, from] of ring.entries()) {
    const next = (index + 1) % ring.length;
    const to = ring[next];
    const entrance = addNode(`entrance:${index}`, (from.x + to.x) / 2, (from.z + to.z) / 2);
    addEdge(`ring:${index}:in`, from, entrance, 'arterial');
    addEdge(`ring:${index}:out`, entrance, to, 'arterial');

    const sx = SIDES[index].i + SIDES[next].i;
    const sz = SIDES[index].j + SIDES[next].j;
    const local = decision(prefix, DOMAIN.local, i, j, index);
    const access = addNode(`district:${index}:access`, cx + sx * (140 + local % 21),
      cz + sz * (140 + (local >>> 7) % 21));
    addEdge(`district:${index}:collector`, entrance, access, 'collector');
    if (local % 3 !== 0) {
      const left = addNode(`district:${index}:loop-a`, cx + sx * 200, cz + sz * 144);
      const right = addNode(`district:${index}:loop-b`, cx + sx * 144, cz + sz * 200);
      const direction = local % 3 === 1 ? 'forward' : 'reverse';
      addEdge(`district:${index}:loop-a`, access, left, 'local', direction);
      addEdge(`district:${index}:loop-arc`, left, right, 'local', direction);
      addEdge(`district:${index}:loop-b`, right, access, 'local', direction);
    }
    const densityPermille = densityAt(prefix, access.x, access.z);
    const district: District = {
      id: `${id}:district:${index}`, accessNodeId: access.id,
      use: landUse(densityPermille, river && sz < 0), densityPermille,
      orientation: { x: access.x - entrance.x, z: access.z - entrance.z },
    };
    districts.push(district);
    const kind = landmarkKinds[index];
    landmarks.push({ id: `${id}:landmark:${kind}`, kind, districtId: district.id, accessNodeId: access.id });
  }

  const water = river && crossing ? {
    id: `${SCHEMA}:water:${j}`, minX: x0, maxX: x0 + REGION, minZ: z0 + 68, maxZ: z0 + 88, crossing,
  } : null;
  return { id, coord: { i: i | 0, j: j | 0 }, portals, nodes, edges, districts, landmarks, water };
}
