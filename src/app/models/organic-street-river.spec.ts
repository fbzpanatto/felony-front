import { measure } from '../services/city/street-measure';
import { PARAPET_HEIGHT, WALL_HEIGHT, riverTile, type RiverDeck } from '../services/city/street-river';
import { STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm, type StreetPointCm } from './organic-street-network';
import { buildStreetStreamTile, streetTileContract, streetTileOrigin, type StreetTile } from './organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, type StreetNets, type StreetTileCity } from './organic-street-tile-city';
import { TILE_DEPTH_M, TILE_WIDTH_M } from './world-descriptor';
import { BRIDGE_CREST_M, BRIDGE_MAX_GRADE, deckAt, spanHeight, type DeckSample, type RiverSpan } from './world-bridges';
import { inRiverBed, inRiverCorridor, inRiverWater, riverBankOfRow, riverCentreZ } from './world-rivers';

const SEEDS = ['deadbeefdeadbeefdeadbeefdeadbeef', '12345678901234567890123456789012', 'x1'];
const INTRUSION_SEEDS = ['deadbeefdeadbeefdeadbeefdeadbeef', '12345678901234567890123456789012', '1234567890abcdef1234567890abcdef'];
const INTRUSION_TOLERANCE_M = 0.05;
const SAMPLE_STEP_M = 0.25;
const BANK_WALL_HALF_WIDTH_M = 0.14;
const TIMEOUT = 600000;
const { x: HX } = STREET_HALF_EXTENT_CM;
const MIN_RAMP_M = 17;
const SEAM_EPS_M = 0.05;
const DECK_TOLERANCE_M = 0.05;
const BRIDGE_PIECE_MAX_M = 3.45;
const CORNER_TOLERANCE_M = 0.02;
const JOIN_TOLERANCE_M = 0.01;
const ARC_OVERLAP_M = 0.05;
const PROBE: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };

function chainPoint(span: RiverSpan, s: number): { readonly x: number; readonly z: number } {
  const k = Math.max(0, span.cum.findIndex(c => c >= s) - 1);
  const a = span.chain[k]!, b = span.chain[k + 1]!, t = (s - span.cum[k]!) / (span.cum[k + 1]! - span.cum[k]!);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

function netsFor(seed: string): StreetNets {
  const bases = new Map<string, StreetTile>();
  return (i, j) => {
    const key = `${i},${j}`;
    if (!bases.has(key)) {
      const built = buildStreetStreamTile(seed, i, j);
      if ('status' in built) throw new Error(`tile ${key}: ${built.reason}`);
      bases.set(key, built);
    }
    return bases.get(key)!;
  };
}

function riverRows(seed: string): readonly number[] {
  return [-1, 0, 1].filter(j => riverBankOfRow(seed, j) !== 0);
}

interface PieceEnds { readonly start: { readonly x: number; readonly z: number; readonly top: number }; readonly end: { readonly x: number; readonly z: number; readonly top: number } }

function pieceEnds(deck: RiverDeck): PieceEnds {
  const chord = deck.length - ARC_OVERLAP_M, dx = Math.cos(deck.yaw) * chord / 2, dz = -Math.sin(deck.yaw) * chord / 2, rise = Math.tan(deck.pitch) * chord / 2;
  return { start: { x: deck.x - dx, z: deck.z - dz, top: deck.top! - rise }, end: { x: deck.x + dx, z: deck.z + dz, top: deck.top! + rise } };
}

function cornerRuns(decks: readonly RiverDeck[]): RiverDeck[][] {
  const runs: RiverDeck[][] = [];
  decks.forEach((deck, k) => {
    if (deck.top === undefined) return;
    if (k > 0 && decks[k - 1]!.top !== undefined) runs[runs.length - 1]!.push(deck);
    else runs.push([deck]);
  });
  return runs;
}

function centroid(ring: readonly StreetPointCm[]): StreetPointCm {
  return { x: ring.reduce((sum, p) => sum + p.x, 0) / ring.length, z: ring.reduce((sum, p) => sum + p.z, 0) / ring.length };
}

interface RoadRing { readonly outer: readonly { readonly x: number; readonly z: number }[]; readonly holes: readonly (readonly { readonly x: number; readonly z: number }[])[] }

function insideRing(ring: readonly { readonly x: number; readonly z: number }[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function ringDistance(ring: readonly { readonly x: number; readonly z: number }[], x: number, z: number): number {
  return Math.min(...ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
  }));
}

function roadRings(city: StreetTileCity): RoadRing[] {
  const metres = (ring: readonly StreetPointCm[]): { x: number; z: number }[] => ring.map(p => ({ x: p.x / 100, z: p.z / 100 }));
  return city.geometry.surfaces.filter(surface => surface.kind === 'carriageway' || surface.kind === 'junction').map(surface => ({ outer: metres(surface.outer), holes: surface.holes.map(metres) }));
}

function intrusionM(roads: readonly RoadRing[], piece: { readonly x: number; readonly z: number; readonly length: number; readonly yaw: number }, halfWidth: number): number {
  const ux = Math.cos(piece.yaw), uz = -Math.sin(piece.yaw), steps = Math.max(1, Math.ceil(piece.length / SAMPLE_STEP_M));
  let deepest = 0;
  for (let k = 0; k <= steps; k++) for (const w of [-halfWidth, 0, halfWidth]) {
    const a = -piece.length / 2 + piece.length * k / steps, x = piece.x + ux * a - uz * w, z = piece.z + uz * a + ux * w;
    for (const road of roads) {
      if (!insideRing(road.outer, x, z) || road.holes.some(hole => insideRing(hole, x, z))) continue;
      deepest = Math.max(deepest, ringDistance(road.outer, x, z), ...road.holes.map(hole => ringDistance(hole, x, z)));
    }
  }
  return deepest;
}

describe('street river tiles', () => {
  for (const seed of SEEDS) {
    describe(`world ${seed}`, () => {
      const nets = netsFor(seed);
      const memo = newStreetTileCityMemo();
      const cities = new Map<string, StreetTileCity>();
      const cityOf = (i: number, j: number): StreetTileCity => {
        const key = `${i},${j}`;
        if (!cities.has(key)) {
          const built = buildStreetTileCity(seed, i, j, nets, measure, memo);
          if ('status' in built) throw new Error(`city ${key}: ${built.reason}`);
          cities.set(key, built);
        }
        return cities.get(key)!;
      };

      const tileRect = (i: number, j: number): { minX: number; maxX: number; minZ: number; maxZ: number } => {
        const origin = streetTileOrigin(i, j);
        return { minX: origin.x / 100 - TILE_WIDTH_M / 2, maxX: origin.x / 100 + TILE_WIDTH_M / 2, minZ: origin.z / 100 - TILE_DEPTH_M / 2, maxZ: origin.z / 100 + TILE_DEPTH_M / 2 };
      };

      it('puts the same marginal portal on both sides of every vertical seam', () => {
        for (const j of riverRows(seed)) for (let i = -4; i < 4; i++) {
          const west = nets(i, j), east = nets(i + 1, j);
          const out = west.network.nodes.find(node => node.x === HX && node.z === west.contract.river!.marginal.at(-1)!.z);
          const back = east.network.nodes.find(node => node.x === -HX && node.z === east.contract.river!.marginal[0]!.z);
          expect(out?.kind).withContext(`(${i},${j}) east`).toBe('portal');
          expect(back?.kind).withContext(`(${i + 1},${j}) west`).toBe('portal');
          expect(streetTileOrigin(i, j).z + out!.z).toBe(streetTileOrigin(i + 1, j).z + back!.z);
          expect(west.network.edges.some(edge => edge.role === 'marginal')).toBeTrue();
        }
      }, TIMEOUT);

      it('keeps the river seam free of local portals and its tiles contract-complete', () => {
        for (const j of riverRows(seed)) {
          const contract = streetTileContract(seed, 0, j);
          expect(riverBankOfRow(seed, j) === 1 ? contract.locals!.north : contract.locals!.south).toEqual([]);
        }
      });

      it('has no lot, face or dead end inside the corridor and a deck under every crossing', () => {
        for (const j of riverRows(seed)) {
          const city = cityOf(0, j);
          const origin = streetTileOrigin(0, j);
          for (const face of city.geometry.faces) expect(face.outer.every(p => inRiverBed(seed, p))).withContext(`face ${face.id}`).toBeFalse();
          for (const lot of city.parcels.lots) expect(inRiverBed(seed, centroid(lot.outer))).withContext(`lot ${lot.id}`).toBeFalse();
          for (const placement of city.parcels.placements) expect(inRiverCorridor(seed, { x: placement.xCm, z: placement.zCm })).withContext(`placement ${placement.id}`).toBeFalse();
          for (const node of city.network.nodes) {
            if (node.kind === 'dead-end') expect(inRiverCorridor(seed, node)).withContext(`dead end ${node.id}`).toBeFalse();
          }
          const rect = { minX: origin.x / 100 - TILE_WIDTH_M / 2, maxX: origin.x / 100 + TILE_WIDTH_M / 2, minZ: origin.z / 100 - TILE_DEPTH_M / 2, maxZ: origin.z / 100 + TILE_DEPTH_M / 2 };
          const river = riverTile(seed, rect, city.network, city.geometry);
          expect(river.beds.length).toBeGreaterThan(0);
          const crossing = city.network.edges.filter(edge => streetEdgeSamples(city.network, edge, 100).some(p => inRiverWater(seed, p)));
          expect(crossing.length).withContext(`water crossings of (0,${j})`).toBeGreaterThan(0);
          for (const edge of crossing) {
            const bridged = streetEdgeSamples(city.network, edge, 100).filter(p => inRiverWater(seed, p)).every(p => river.decks.some(deck => {
              const dx = p.x / 100 - deck.x, dz = p.z / 100 - deck.z;
              const along = dx * Math.cos(deck.yaw) - dz * Math.sin(deck.yaw), across = dx * Math.sin(deck.yaw) + dz * Math.cos(deck.yaw);
              return Math.abs(along) <= deck.length / 2 + 0.01 && Math.abs(across) <= deck.halfWidth;
            }));
            expect(bridged).withContext(`edge ${edge.id} has a deck`).toBeTrue();
            const reach = streetHalfWidthsCm(edge.class).b / 100 - 1;
            const samples = streetEdgeSamples(city.network, edge, 100);
            const walled = samples.slice(1).some((q, k) => {
              const p = samples[k]!, len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
              return [-1, -0.5, 0, 0.5, 1].some(f => {
                const x = q.x / 100 - f * reach * (q.z - p.z) / len, z = q.z / 100 + f * reach * (q.x - p.x) / len;
                return river.beds.some(bed => bed.walls.some(wall => {
                  const dx = x - wall.x, dz = z - wall.z;
                  const along = dx * Math.cos(wall.yaw) - dz * Math.sin(wall.yaw), across = dx * Math.sin(wall.yaw) + dz * Math.cos(wall.yaw);
                  return Math.abs(along) <= wall.length / 2 && Math.abs(across) <= 0.5;
                }));
              });
            });
            expect(walled).withContext(`bank wall across edge ${edge.id}`).toBeFalse();
          }
          const ends = (x: number, z: number, length: number, yaw: number): readonly { readonly x: number; readonly z: number }[] =>
            [-1, 1].map(k => ({ x: x + k * Math.cos(yaw) * length / 2, z: z - k * Math.sin(yaw) * length / 2 }));
          const wallEnds = river.beds.flatMap(bed => bed.walls.flatMap(wall => ends(wall.x, wall.z, wall.length, wall.yaw)));
          const gaps = river.decks.filter(deck => deck.kind === 'gap');
          expect(gaps.length).withContext(`rounded corners of (0,${j})`).toBeGreaterThanOrEqual(2);
          for (const gap of gaps) {
            const met = ends(gap.x, gap.z, gap.length, gap.yaw).some(e => wallEnds.some(w => Math.hypot(w.x - e.x, w.z - e.z) < 0.3));
            expect(met).withContext(`bank wall resumes at the rounded corner ${gap.x.toFixed(1)},${gap.z.toFixed(1)}`).toBeTrue();
          }
        }
      }, TIMEOUT);

      it('raises each crossing on a smooth ramp that stays flat on every junction and under the grade cap', () => {
        for (const j of riverRows(seed)) {
          const city = cityOf(0, j);
          const origin = streetTileOrigin(0, j);
          const rect = { minX: origin.x / 100 - TILE_WIDTH_M / 2, maxX: origin.x / 100 + TILE_WIDTH_M / 2, minZ: origin.z / 100 - TILE_DEPTH_M / 2, maxZ: origin.z / 100 + TILE_DEPTH_M / 2 };
          const river = riverTile(seed, rect, city.network, city.geometry);
          expect(river.spans.length).withContext(`spans of (0,${j})`).toBeGreaterThan(0);
          for (const span of river.spans) {
            expect(span.s1 - span.s0).withContext('ramp length').toBeGreaterThanOrEqual(MIN_RAMP_M);
            expect(span.crestM).toBeLessThan(1.5);
            for (let s = span.s0 + 0.25; s < span.s1; s += 0.5) {
              const at = chainPoint(span, s);
              expect(spanHeight(span, at.x, at.z, PROBE)).toBeTrue();
              expect(PROBE.dy).withContext(`grade at ${s}`).toBeLessThanOrEqual(BRIDGE_MAX_GRADE);
              expect(PROBE.y).toBeLessThanOrEqual(BRIDGE_CREST_M + 1e-9);
            }
          }
          const bends = new Set(city.geometry.junctions.filter(junction => junction.kind === 'bend').map(junction => junction.id));
          for (const surface of city.geometry.surfaces) {
            if (surface.kind !== 'junction' || bends.has(surface.ownerId)) continue;
            for (const p of surface.outer) {
              const lifted = deckAt(river.spans, p.x / 100, p.z / 100, PROBE) ? PROBE.y : 0;
              expect(lifted).withContext(`junction ${surface.ownerId} corner`).toBeLessThan(0.01);
            }
          }
          for (const deck of river.decks) {
            const h = deckAt(river.spans, deck.x, deck.z, PROBE) ? PROBE.y : 0;
            expect(Math.abs(deck.y - h)).withContext(`deck piece ${deck.kind} at ${deck.x.toFixed(1)},${deck.z.toFixed(1)}`).toBeLessThan(DECK_TOLERANCE_M);
            if (deck.y > 0) expect(deck.length).toBeLessThan(BRIDGE_PIECE_MAX_M);
          }
          expect(river.decks.some(deck => deck.y > 0.1 && Math.abs(deck.pitch) > 0.001)).withContext('a tilted piece').toBeTrue();
        }
      }, TIMEOUT);

      it('lowers each rounded corner from the parapet to the bank wall in one continuous drop', () => {
        for (const j of riverRows(seed)) {
          const city = cityOf(0, j);
          const river = riverTile(seed, tileRect(0, j), city.network, city.geometry);
          const runs = cornerRuns(river.decks);
          expect(runs.length).withContext(`rounded corners of (0,${j})`).toBeGreaterThanOrEqual(2);
          for (const run of runs) {
            const ends = run.map(pieceEnds);
            const first = ends[0]!.start, last = ends[ends.length - 1]!.end;
            const level = deckAt(river.spans, first.x, first.z, PROBE) ? PROBE.y : 0;
            expect(Math.abs(first.top - (PARAPET_HEIGHT + level))).withContext('top at the parapet end').toBeLessThan(CORNER_TOLERANCE_M);
            expect(Math.abs(last.top - WALL_HEIGHT)).withContext('top at the wall end').toBeLessThan(CORNER_TOLERANCE_M);
            ends.forEach((piece, k) => {
              expect(piece.end.top).withContext(`piece ${k} never rises`).toBeLessThanOrEqual(piece.start.top + 1e-9);
              const next = ends[k + 1];
              if (!next) return;
              expect(Math.abs(piece.end.top - next.start.top)).withContext(`join ${k} top`).toBeLessThan(JOIN_TOLERANCE_M);
              expect(Math.hypot(piece.end.x - next.start.x, piece.end.z - next.start.z)).withContext(`join ${k} place`).toBeLessThan(JOIN_TOLERANCE_M);
            });
          }
        }
      }, TIMEOUT);

      it('agrees on the crest and the grade at the seam from both tiles', () => {
        const [north, south] = riverRows(seed);
        for (let i = -1; i <= 1; i++) {
          const a = riverTile(seed, tileRect(i, north!), cityOf(i, north!).network, cityOf(i, north!).geometry).spans;
          const b = riverTile(seed, tileRect(i, south!), cityOf(i, south!).network, cityOf(i, south!).geometry).spans;
          for (const span of a) {
            const end = span.chain[span.chain.length - 1]!;
            const twin = b.find(other => Math.hypot(other.chain[other.chain.length - 1]!.x - end.x, other.chain[other.chain.length - 1]!.z - end.z) < SEAM_EPS_M);
            expect(twin).withContext(`twin of ${end.x.toFixed(1)},${end.z.toFixed(1)}`).toBeDefined();
            expect(spanHeight(span, end.x, end.z, PROBE)).toBeTrue();
            const mine = { y: PROBE.y, dy: PROBE.dy };
            expect(spanHeight(twin!, end.x, end.z, PROBE)).toBeTrue();
            expect(PROBE.y).toBeCloseTo(mine.y, 6);
            expect(mine.y).toBeCloseTo(BRIDGE_CREST_M, 6);
            expect(Math.abs(PROBE.dy - mine.dy)).toBeLessThan(1e-6);
            const probe = chainPoint(twin!, twin!.s1 - 3);
            expect(deckAt([...a, ...b], probe.x, probe.z, PROBE)).toBeTrue();
            expect(PROBE.y).toBeLessThanOrEqual(BRIDGE_CREST_M);
          }
        }
      }, TIMEOUT);
    });
  }
});

describe('street river parapets and bank walls', () => {
  for (const seed of INTRUSION_SEEDS) {
    it(`keep off the carriageway on world ${seed}`, () => {
      const nets = netsFor(seed);
      const memo = newStreetTileCityMemo();
      const intruders: string[] = [];
      for (const j of riverRows(seed)) for (let i = -4; i <= 4; i++) {
        const city = buildStreetTileCity(seed, i, j, nets, measure, memo);
        if ('status' in city) throw new Error(`city ${i},${j}: ${city.reason}`);
        const origin = streetTileOrigin(i, j);
        const rect = { minX: origin.x / 100 - TILE_WIDTH_M / 2, maxX: origin.x / 100 + TILE_WIDTH_M / 2, minZ: origin.z / 100 - TILE_DEPTH_M / 2, maxZ: origin.z / 100 + TILE_DEPTH_M / 2 };
        const river = riverTile(seed, rect, city.network, city.geometry);
        const roads = roadRings(city);
        const report = (what: string, piece: { readonly x: number; readonly z: number; readonly length: number; readonly yaw: number }, halfWidth: number): void => {
          const reach = intrusionM(roads, piece, halfWidth);
          if (reach > INTRUSION_TOLERANCE_M) intruders.push(`(${i},${j}) ${what} at ${piece.x.toFixed(2)},${piece.z.toFixed(2)} reaches ${reach.toFixed(2)} m`);
        };
        for (const deck of river.decks) if (deck.kind === 'rail') report('rail', deck, deck.halfWidth);
        for (const bed of river.beds) for (const wall of bed.walls) report('bank wall', wall, BANK_WALL_HALF_WIDTH_M);
      }
      expect(intruders).toEqual([]);
    }, TIMEOUT);
  }
});
