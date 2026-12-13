import { GREENERY } from '../../models/greenery';
import type { GraphicsService } from '../graphics.service';
import { parkedCar, pondGeo, pyramidGeo } from './building-kit';
import { fountainGeo, fountainWater } from './park-kit';
import type { Buckets } from './buckets';
import { LAYER, Rect } from './geometry';
import type { HouseContext } from './houses';
import type { Lot } from './lot';
import { sportsCourt } from './courtyard';
import { Site, bigLake, centralPark, football, formalGarden, ibirapuera, siteOf } from './landmarks';
import { buildFuelStation } from './fuel-station';
import { Frame, GROUND, bench, box, lamp, lampToward, rectOf, squareHash, tree, usableRect } from './squares';
import type { BuildingStyle } from './styles/style';
import type { OpenUse } from './zones';

type Roll = (salt: number) => number;

interface Park {
  readonly bk: Buckets;
  readonly lot: Lot;
  readonly gfx: GraphicsService;
  readonly f: Frame;
  readonly su: number;
  readonly sv: number;
  readonly roll: Roll;
  readonly style: BuildingStyle;
  readonly big: boolean;
}

const PATH_W = 3.4;
const RING_W = 2.2;
const HUB = 9;
const TREE_STEP = 6.2;
const GROVE_STEP = 5.4;
const LANE_CLEAR = 3.4;
const MAX_TREES = 110;
const BIG_PARK = 50;
const BIG_TREE = 1.8;
const CLUSTER = 4;
const S_CLEARING = 1300;
const CAR_KEYS: readonly string[] = ['carRed', 'carBlue', 'carWhite', 'carGrey', 'carYellow'];
const CAR_W = 2.9;
const CAR_L = 5.6;
const AISLE = 6.4;
const S_TREE_X = 500, S_TREE_Z = 700, S_TREE_SKIP = 900, S_BENCH = 1100, S_MISC = 1200;

function lawn(p: Park): void {
  p.lot.kind = 'park';
  p.lot.paint(p.bk, 'lawnGreen', rectOf(p.f, 0, 0, p.su, p.sv), 'park');
}

function crossPaths(p: Park, key: string): void {
  p.lot.paint(p.bk, key, rectOf(p.f, 0, 0, p.su, PATH_W), 'paved');
  p.lot.paint(p.bk, key, rectOf(p.f, 0, 0, PATH_W, p.sv), 'paved');
}

function benches(p: Park, count: number): void {
  const reach = Math.min(p.su, p.sv) / 2 - 3;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const along = side * (2.8 + p.roll(S_BENCH + i) * Math.max(0, reach - 2.8));
    bench(p.bk, p.lot, p.f, along, side * (PATH_W / 2 + 0.6), -side);
  }
}

function lamps(p: Park): void {
  for (const sg of [-1, 1]) {
    const u = sg * (p.su / 2 - 1), v = sg * (PATH_W / 2 + 0.8);
    const [dx, dz] = lampToward(p.f, u, 0);
    const r = rectOf(p.f, u, v, 0, 0);
    lamp(p.bk, p.gfx, r.x, r.z, dx, dz);
  }
}

/** Grade com jitter que respeita os caminhos em cruz: é o que deixa o carro cortar o parque. */
function forest(p: Park, spacing: number, skip: number, blocked: (u: number, v: number) => boolean): void {
  if (!GREENERY) return;
  const step = Math.max(spacing, Math.sqrt((p.su * p.sv) / MAX_TREES));
  const nu = Math.floor(p.su / step), nv = Math.floor(p.sv / step);
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const salt = i * 37 + j;
      if (p.roll(S_TREE_SKIP + salt) < skip) continue;
      if (p.big && p.roll(S_CLEARING + Math.floor(i / CLUSTER) * 91 + Math.floor(j / CLUSTER)) < 0.3) continue;
      const u = -p.su / 2 + (i + 0.5) * (p.su / nu) + (p.roll(S_TREE_X + salt) - 0.5) * step * 0.5;
      const v = -p.sv / 2 + (j + 0.5) * (p.sv / nv) + (p.roll(S_TREE_Z + salt) - 0.5) * step * 0.5;
      if (Math.abs(u) < LANE_CLEAR || Math.abs(v) < LANE_CLEAR || blocked(u, v)) continue;
      tree(p.bk, p.lot, p.f, p.roll, salt % 200, u, v, p.big ? BIG_TREE : 1);
    }
  }
}

function pavilion(p: Park): void {
  const size = 7.5;
  p.lot.paint(p.bk, 'sidewalk', rectOf(p.f, 0, 0, size + 5, size + 5), 'paved');
  p.bk.in(LAYER.mobiliario, () => {
    box(p.bk, p.f, 'marble', 0, GROUND + 0.2, 0, size, 0.4, size);
    for (const a of [-1, 1]) for (const c of [-1, 1]) box(p.bk, p.f, 'shopWood', a * (size / 2 - 0.5), GROUND + 1.8, c * (size / 2 - 0.5), 0.3, 2.8, 0.3);
    const r = rectOf(p.f, 0, 0, size, size);
    p.bk.geo(p.style.tileRoofs[0], pyramidGeo(), r.x, GROUND + 3.2, r.z, size + 1.6, 2.6, size + 1.6, 0);
  });
  const c = p.lot.surface(rectOf(p.f, 0, 0, size, size));
  p.bk.solid(c.x, c.z, c.sx / 2, c.sz / 2);
}

function plannedSquare(p: Park): void {
  const hu = p.su / 2 - RING_W / 2, hv = p.sv / 2 - RING_W / 2;
  for (const s of [-1, 1]) {
    p.lot.paint(p.bk, 'sidewalk', rectOf(p.f, 0, s * hv, p.su, RING_W), 'paved');
    p.lot.paint(p.bk, 'sidewalk', rectOf(p.f, s * hu, 0, RING_W, p.sv), 'paved');
  }
  p.lot.paint(p.bk, 'sidewalk', rectOf(p.f, 0, 0, HUB, HUB), 'paved');
  p.bk.in(LAYER.mobiliario, () => {
    p.bk.geo('marble', fountainGeo(), p.f.cx, GROUND + 0.04, p.f.cz, 2, 1.6, 2, 0);
    p.bk.geo('parkWater', fountainWater(), p.f.cx, GROUND + 0.04, p.f.cz, 2, 1.6, 2, 0);
  });
  const c = p.lot.surface(rectOf(p.f, 0, 0, 4, 4));
  p.bk.solid(c.x, c.z, c.sx / 2, c.sz / 2);
}

/** Um L de árvores na borda de cada canteiro: a grade do `forest` caía na faixa livre dos caminhos e sobravam quatro. */
function squareTrees(p: Park): void {
  if (!GREENERY) return;
  const lo = PATH_W / 2 + 1.4;
  const hiU = p.su / 2 - RING_W - 1.4, hiV = p.sv / 2 - RING_W - 1.4;
  if (hiU - lo < 2 || hiV - lo < 2) return;
  const midU = (lo + hiU) / 2, midV = (lo + hiV) / 2;
  let salt = 0;
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    for (const [u, v] of [[hiU, hiV], [hiU, midV], [midU, hiV]]) tree(p.bk, p.lot, p.f, p.roll, salt++, a * u, c * v);
  }
}

function meadow(p: Park): void {
  lawn(p);
  crossPaths(p, 'sidewalk');
  if (p.big) {
    pavilion(p);
    forest(p, TREE_STEP, 0.15, (u, v) => Math.max(Math.abs(u), Math.abs(v)) < 9);
  } else {
    plannedSquare(p);
    squareTrees(p);
  }
  benches(p, 3);
  lamps(p);
}

function grove(p: Park): void {
  lawn(p);
  crossPaths(p, 'parkPathDark');
  forest(p, GROVE_STEP, 0.08, () => false);
  benches(p, 2);
}

function bed(p: Park, u: number, v: number, su: number, sv: number): void {
  box(p.bk, p.f, 'parkHedge', u, GROUND + 0.22, v, su, 0.44, sv);
  const r = p.lot.surface(rectOf(p.f, u, v, su, sv));
  p.bk.solid(r.x, r.z, r.sx / 2, r.sz / 2);
}

function garden(p: Park): void {
  lawn(p);
  crossPaths(p, 'sidewalk');
  const su = Math.min(6.4, (p.su - 8) / 4), sv = Math.min(6.4, (p.sv - 8) / 4);
  p.bk.in(LAYER.mobiliario, () => {
    for (const a of [-1, 1]) for (const c of [-1, 1]) {
      bed(p, a * (PATH_W / 2 + 1.4 + su / 2), c * (PATH_W / 2 + 1.4 + sv / 2), su, sv);
    }
    p.bk.geo('curb', pondGeo(), p.f.cx, GROUND + 0.1, p.f.cz, 5, 1, 5, 0);
    p.bk.geo('parkWater', pondGeo(), p.f.cx, GROUND + 0.12, p.f.cz, 4.2, 1, 4.2, 0);
    box(p.bk, p.f, 'marble', 0, GROUND + 0.7, 0, 0.5, 1.2, 0.5);
  });
  const c = p.lot.surface(rectOf(p.f, 0, 0, 2, 2));
  p.bk.solid(c.x, c.z, 1, 1);
  forest(p, TREE_STEP, 0.55, (u, v) => Math.abs(u) < p.su * 0.32 && Math.abs(v) < p.sv * 0.32);
}

function playground(p: Park): void {
  lawn(p);
  const u = -p.su / 5, v = 0;
  p.lot.paint(p.bk, 'sidewalk', rectOf(p.f, u, v, 8, 8), 'paved');
  p.bk.in(LAYER.mobiliario, () => {
    for (const s of [-1, 1]) box(p.bk, p.f, 'parkRide', u + s * 1.6, GROUND + 1.2, v - 2, 0.14, 2.4, 0.14);
    box(p.bk, p.f, 'parkRide', u, GROUND + 2.4, v - 2, 3.4, 0.14, 0.14);
    for (const s of [-1, 1]) {
      box(p.bk, p.f, 'dark', u + s * 0.7, GROUND + 1.4, v - 2, 0.04, 2, 0.04);
      box(p.bk, p.f, 'wood', u + s * 0.7, GROUND + 0.42, v - 2, 0.5, 0.06, 0.2);
    }
    box(p.bk, p.f, 'parkRide', u, GROUND + 1, v + 2, 1.4, 2, 1.4);
    box(p.bk, p.f, 'metal', u + 2, GROUND + 0.6, v + 2, 2.8, 0.1, 0.8);
  });
  const r = p.lot.surface(rectOf(p.f, u, v, 7, 7));
  p.bk.solid(r.x, r.z, r.sx / 2, r.sz / 2);
  forest(p, TREE_STEP, 0.4, (a, b) => Math.abs(a - u) < 5.5 && Math.abs(b - v) < 5.5);
  benches(p, 2);
}

function carLot(p: Park): void {
  const { bk, lot, f, su, sv, roll } = p;
  lot.kind = 'service';
  lot.paint(bk, 'lotAsphalt', rectOf(f, 0, 0, su, sv), 'paved');
  const cols = Math.max(2, Math.floor((su - 1) / CAR_W));
  const rows = Math.max(1, Math.floor((sv + AISLE) / (2 * CAR_L + AISLE)));
  const pitch = 2 * CAR_L + AISLE;
  for (let r = 0; r < rows; r++) {
    const mid = (r - (rows - 1) / 2) * pitch;
    for (const side of [-1, 1]) {
      const v = mid + side * (AISLE / 2 + CAR_L / 2);
      if (Math.abs(v) + CAR_L / 2 > sv / 2) continue;
      for (let c = 0; c < cols; c++) {
        const u = (c - (cols - 1) / 2) * CAR_W;
        lot.paint(bk, 'lotLine', rectOf(f, u + CAR_W / 2, v, 0.12, CAR_L), 'paved');
        if (roll(S_MISC + c * 11 + r * 3 + (side > 0 ? 1 : 0)) < 0.34) continue;
        const key = CAR_KEYS[Math.floor(roll(S_MISC + 200 + c * 7 + r) * CAR_KEYS.length)];
        const s = rectOf(f, u, v, 1.9, 4.3);
        const ry = (f.alongX ? 0 : Math.PI / 2) + (side > 0 ? Math.PI : 0);
        bk.in(LAYER.mobiliario, () => {
          bk.geo(key, parkedCar(false), s.x, GROUND, s.z, 1, 1, 1, ry);
          bk.geo('shopGlass', parkedCar(true), s.x, GROUND, s.z, 1, 1, 1, ry);
        });
        lot.surface(s);
        bk.solid(s.x, s.z, s.sx / 2, s.sz / 2);
      }
    }
  }
}

export function buildOpenLot(bk: Buckets, lot: Lot, gfx: GraphicsService, ctx: HouseContext, use: OpenUse, style: BuildingStyle): void {
  const u: Rect | null = usableRect(lot);
  if (u === null) return;
  const f: Frame = { cx: u.x, cz: u.z, alongX: true };
  const roll: Roll = (salt) => squareHash(ctx.cx, ctx.cy, ctx.qi, salt);
  const park: Park = { bk, lot, gfx, f, su: u.sx, sv: u.sz, roll, style, big: Math.min(u.sx, u.sz) >= BIG_PARK };
  const site = (quarter?: number): Site => siteOf(bk, lot, gfx, f, u.sx, u.sz, roll, style, quarter);
  switch (use) {
    case 'meadow': meadow(park); break;
    case 'lake': lawn(park); bigLake(site()); break;
    case 'central': lawn(park); centralPark(site()); break;
    case 'ibirapuera': lawn(park); ibirapuera(site()); break;
    case 'formal': lawn(park); formalGarden(site()); break;
    case 'football': lot.kind = 'park'; football(site(0)); break;
    case 'court': lot.kind = 'park'; sportsCourt(site(), roll); forest(park, TREE_STEP, 0.5, (a, b) => Math.abs(a) < 13 && Math.abs(b) < 8); break;
    case 'grove': grove(park); break;
    case 'garden': garden(park); break;
    case 'playground': playground(park); break;
    case 'gas': buildFuelStation(bk, lot, u, ctx, style); break;
    case 'carLot': carLot(park); break;
  }
}
