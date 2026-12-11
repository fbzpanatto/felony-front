import { plantedGround } from './tree-bed';
import { CONFIG } from '../../models/constants';
import { GREENERY } from '../../models/greenery';
import { hash2 } from '../../models/utils';
import { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { LAYER, Rect } from './geometry';
import { Lot } from './lot';
import { benchGeometry } from './bench-geometry';
import { SIDEWALK_H } from '../../models/city-levels';
import { isDestroyed } from './breakables';

export interface Frame {
  readonly cx: number;
  readonly cz: number;
  readonly alongX: boolean;
}

const MIN_USABLE = 16;
const WALK_CLEAR = 2.0;
export const GROUND = SIDEWALK_H;
const LAMP_Y = GROUND - CONFIG.SIDEWALK_H;
const POOL_Y = GROUND + 0.14;
const POOL_SIZE = 4.6;

const S_TREE_LOOK = 40;


export function squareHash(cx: number, cy: number, qi: number, salt: number): number {
  return hash2(cx * 61 + qi * 23 + salt * 107 + 5, cy * 47 + qi * 5 - salt * 71 - 3);
}

function usableAxis(lo: number, hi: number, lines: readonly number[]): [number, number] {
  let a = lo, b = hi;
  for (const l of lines) {
    if (l + WALK_CLEAR <= a || l - WALK_CLEAR >= b) continue;
    if (l - WALK_CLEAR - a >= b - (l + WALK_CLEAR)) b = l - WALK_CLEAR;
    else a = l + WALK_CLEAR;
  }
  return [a, b];
}

export function usableRect(lot: Lot): Rect | null {
  const b = lot.buildable();
  const walk = CONFIG.ROAD_W / 2 + CONFIG.SIDEWALK_WIDTH;
  const [x0, x1] = usableAxis(b.x - b.sx / 2, b.x + b.sx / 2, lot.facing[0] !== 0 ? [-walk, walk] : []);
  const [z0, z1] = usableAxis(b.z - b.sz / 2, b.z + b.sz / 2, lot.facing[1] !== 0 ? [-walk, walk] : []);
  if (Math.min(x1 - x0, z1 - z0) < MIN_USABLE) return null;
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0 };
}

export function rectOf(f: Frame, u: number, v: number, su: number, sv: number): Rect {
  return f.alongX ? { x: f.cx + u, z: f.cz + v, sx: su, sz: sv } : { x: f.cx + v, z: f.cz + u, sx: sv, sz: su };
}

export function box(bk: Buckets, f: Frame, k: string, u: number, y: number, v: number, su: number, sy: number, sv: number): void {
  const r = rectOf(f, u, v, su, sv);
  bk.box(k, r.x, y, r.z, r.sx, sy, r.sz);
}

export function lamp(bk: Buckets, gfx: GraphicsService, x: number, z: number, dx: number, dz: number): void {
  const { reach, headY } = GraphicsService.STREET_LAMP;
  const ry = Math.atan2(dz, -dx);
  const hx = x - reach * Math.cos(ry), hz = z + reach * Math.sin(ry);
  const origin = bk.breakableOrigin;
  if (origin && isDestroyed(origin.x + x, origin.z + z)) return;
  if (origin) bk.beginBreakable(x, z, ry);
  bk.in(LAYER.mobiliario, () => {
    bk.geo('lampPole', gfx.geo['lampPost'], x, LAMP_Y, z, 1, 1, 1, ry);
    bk.solid(x, z, 0.3, 0.3);
    bk.geo('dark', gfx.geo['lampHead'], x, LAMP_Y, z, 1, 1, 1, ry);
    bk.geo('lampLens', gfx.geo['lampLens'], x, LAMP_Y, z, 1, 1, 1, ry);
    bk.quad('lightPool', hx, LAMP_Y + headY - 0.06, hz, 2.2, 2.2);
  });
  bk.in(LAYER.piso, () => bk.quad('lightPool', hx, POOL_Y, hz, POOL_SIZE, POOL_SIZE));
  if (origin) bk.endBreakable();
}

export function bench(bk: Buckets, lot: Lot, f: Frame, u: number, v: number, toward: number): void {
  const br = rectOf(f, u, v, 1.8, 0.6);
  // Park candidates can share a side and roll almost the same position.
  // Respect reserved furniture/tree areas before emitting or registering another bench.
  if (lot.taken.some(r => Math.abs(r.x - br.x) < (r.sx + br.sx) / 2 &&
    Math.abs(r.z - br.z) < (r.sz + br.sz) / 2)) return;
  const ry = f.alongX ? (toward > 0 ? 0 : Math.PI) : (toward > 0 ? Math.PI / 2 : -Math.PI / 2);
  bk.in(LAYER.mobiliario, () => {
    for (const part of benchGeometry()) bk.geo(part.key, part.geo, br.x, GROUND, br.z, 1, 1, 1, ry);
  });
  // Banco é MOBILIÁRIO: reserva a área e bloqueia o carro, mas não é pegada de construção
  // (ver `Lot.footprint`). Com `footprint` o instrumento lia "prédio em cima da praça".
  lot.surface(br);
  bk.solid(br.x, br.z, br.sx / 2, br.sz / 2);
  const sn = Math.sin(ry), cs = Math.cos(ry);
  for (const o of [-0.45, 0.45]) {
    bk.seats.push({ x: br.x + o * cs - 0.08 * sn, z: br.z - o * sn - 0.08 * cs, yaw: ry, h: 0.48,
      ax: br.x + o * cs + 0.95 * sn, az: br.z - o * sn + 0.95 * cs, brk: null });
  }
}

export function tree(bk: Buckets, lot: Lot, f: Frame, roll: (salt: number) => number, salt: number, u: number, v: number, scale: number = 1): void {
  if (!GREENERY) return;
  const r = rectOf(f, u, v, 0.5, 0.5);
  const h = roll(S_TREE_LOOK + salt);
  bk.tree(Math.floor(h * 3), r.x, plantedGround(bk, lot, r.x, r.z, GROUND + 0.02), r.z, (2.1 + h * 0.5) * scale, (2.5 + h * 0.8) * scale, (2.5 + h * 0.6) * scale, h * Math.PI * 2);
  // árvore também não é construção (o tronco); a colisão vem do `bk.solid`
  const tr = lot.surface(r);
  bk.solid(tr.x, tr.z, tr.sx / 2, tr.sz / 2);
}

export function lampToward(f: Frame, u: number, v: number): [number, number] {
  const du = -Math.sign(u), dv = -Math.sign(v);
  const pickU = Math.abs(u) >= Math.abs(v);
  const lu = pickU ? du : 0, lv = pickU ? 0 : dv;
  return f.alongX ? [lu, lv] : [lv, lu];
}

