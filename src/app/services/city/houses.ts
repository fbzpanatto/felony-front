import { CONFIG } from '../../models/constants';
import { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { LAYER, Rect, restRect } from './geometry';
import { HouseSpec, HouseType, houseBody, houseLook } from './house-body';
import { Lot } from './lot';
import { SHOPHOUSE } from './shophouse';
import type { BuildingStyle } from './styles/style';
import { styleAt } from './zones';
import { FRONT_STRIP, PLOT_W, MAX_BODY_W, MAX_BODY_D, MIN_BODY, WALK_CLEAR, YARD_PROFILES, YARD_SHARE, PLOT_W_MIN, PLOT_W_MAX, PLOT_W_MIN_R, PLOT_W_MAX_R, PAINT_BASE_Y, PLOT_MARKS, PROP_STEP, GARAGE_W, DRIVE_CLEAR, PATH_W, HIP_RISE, TERREA_MAX, SHELL_BUDGET, S_FAMILY, S_TILE, S_ROOF, S_SIDE, S_SETBACK, S_ARCH, S_OFFSET, S_FLOORS, S_PORCH, S_CHIMNEY, S_SIDE_GARAGE, S_YARD, S_YARD_W, S_TREE, ROOF_KEYS, ROW_TYPES, DECK_TEX_M, ROOF_BORDER_MATS, lotHash, frameRect, clearOf, clearOfFront, type Span, type Frame, type Roll, type Archetype, type YardProfile, type RidgeAxis } from './house-shared';
import { houseStyle, doorSpot, shellCost, drawBody, gableRoof, gableRise, hippedRoof, wallFace, drawDoor, drawPorch, drawChimney, drawGarage, fenceKind, drawFence, drawGate, drawBushes, paintYards } from './house-draw';

export { isHouseLot } from './house-shared';

export interface HouseStyle {
  readonly key: string;
  readonly trim: string;
}

export interface HouseContext {
  readonly b: Rect;
  readonly onZ: boolean;
  readonly dir: number;
  readonly axis: 'x' | 'z';
  readonly cx: number;
  readonly cy: number;
  readonly qi: number;
}

export interface HouseKit {
  shell(style: HouseStyle, f: Rect, gh: number, h: number): void;
  parapet(t: Rect, deck: number, mat: string): void;
}


interface PlotResult {
  readonly solid: Span;
  readonly main: Span;
  readonly t1: number;
  readonly drive: Span | null;
  readonly t0: number;
  /** Eixo da porta principal: é por ali que passa a passagem do portão de pedestre. */
  readonly door: number;
}

interface PlotEnv {
  readonly bk: Buckets;
  readonly lot: Lot;
  readonly gfx: GraphicsService;
  readonly kit: HouseKit;
  readonly fr: Frame;
  readonly roll: Roll;
  readonly style: HouseStyle;
  readonly roofKey: string;
  /** Cumeeira: 'u' acompanha a fachada, 'v' atravessa (oitão para a rua). */
  readonly ridge: RidgeAxis;
  readonly plot: Span;
  readonly u0: number;
  readonly avail: number;
  readonly t0: number;
  readonly depth: number;
  /** Recuo do muro do LOTE (perfil de recuo), não uma constante de módulo. */
  readonly wall: number;
  readonly floorY: number;
  readonly seed: number;
  readonly regional: BuildingStyle;
  readonly shop: boolean;
  readonly villa?: boolean;
  readonly house?: HouseType;
  readonly reservationGeometry?: boolean;
}

export interface YardSpec {
  readonly roll: Roll;
  readonly regional: BuildingStyle;
  readonly house: HouseType;
  readonly floors: number;
  readonly villa?: boolean;
  readonly reservationGeometry?: boolean;
}

const YARD_TRUNK_HALF = 0.25;
const NO_KIT: HouseKit = { shell: () => undefined, parapet: () => undefined };

function realHouse(env: PlotEnv, f: Rect, span: Span, floors: number, type?: HouseType, party?: HouseSpec['party']): number {
  const { bk, fr } = env;
  const porch = clearOf(fr, span.u0 - 0.3, span.u1 + 0.3, env.t0 - 1.7, env.t0, WALK_CLEAR);
  let door = 0;
  bk.in(LAYER.construcao, () => {
    door = houseBody(bk, { rect: f, onZ: fr.onZ, dir: fr.dir, seed: env.seed, floors, type: type ?? env.house, look: env.seed, porch, flush: !!party, party, style: env.regional, reservationGeometry: env.reservationGeometry });
  });
  return (fr.onZ ? f.x : f.z) + door;
}

function placeSpan(env: PlotEnv, width: number): Span {
  const free = Math.max(0, env.avail - width);
  const start = env.u0 + env.roll(S_OFFSET) * free;
  return { u0: start, u1: start + width };
}

function details(env: PlotEnv, style: HouseStyle, f: Rect, span: Span, t0: number, depth: number, h: number, chimneyTop: number): number {
  const { bk, gfx, fr, roll } = env;
  const doorU = doorSpot(gfx, style, f, fr.onZ, span);
  drawDoor(bk, fr, style.trim, doorU, t0, depth);
  const porchOn = roll(S_PORCH) < 0.5;
  const tf = t0 + wallFace(depth);
  if (porchOn && clearOf(fr, doorU - 0.95, doorU + 0.95, tf - 1.4, tf + 0.1, WALK_CLEAR)) drawPorch(bk, fr, style.trim, env.roofKey, doorU, t0, depth, env.floorY);
  if (roll(S_CHIMNEY) < 0.5) {
    const cu = span.u0 + (span.u1 - span.u0) * 0.22;
    drawChimney(bk, fr, cu, t0 + depth * 0.5, h, chimneyTop);
  }
  return doorU;
}

/**
 * Lado da garagem que não cai na faixa de pedestre: -1 esquerda, +1 direita, 0 = fica sem
 * garagem. Garagem com guia rebaixada em cima do cruzamento não existe na vida real.
 */
function garageSide(env: PlotEnv, span: Span): number {
  const fits = (left: boolean): boolean => {
    const u0 = left ? span.u0 : span.u1 - GARAGE_W;
    const u1 = left ? span.u0 + GARAGE_W : span.u1;
    return clearOf(env.fr, u0 - 0.3, u1 + 0.3, 0, env.t0, DRIVE_CLEAR);
  };
  const first = env.roll(S_SIDE_GARAGE) < 0.5 ? -1 : 1;
  if (fits(first < 0)) return first;
  if (fits(first > 0)) return -first;
  return 0;
}

function buildSobrado(env: PlotEnv, floors: number, garage: boolean): PlotResult {
  const { bk, lot, gfx, kit, fr, style } = env;
  const mainMax = env.villa ? env.avail - GARAGE_W : garage ? Math.min(env.avail - GARAGE_W, 10) : Math.min(env.avail, MAX_BODY_W);
  const span = placeSpan(env, garage ? mainMax + GARAGE_W : mainMax);
  // Com garagem vetada (cruzamento), o corpo fica na largura sem ela e o resto do lote
  // continua quintal — melhor do que empurrar a garagem para cima do passeio.
  const side = garage ? garageSide(env, span) : 0;
  const mainSpan: Span = side < 0 ? { u0: span.u0 + GARAGE_W, u1: span.u1 }
    : side > 0 ? { u0: span.u0, u1: span.u1 - GARAGE_W }
      : { u0: span.u0, u1: span.u0 + mainMax };
  const t1 = env.t0 + env.depth;
  const f = lot.footprint(frameRect(fr, mainSpan.u0, mainSpan.u1, env.t0, t1), 0.02);
  let door: number;
  if (env.shop) {
    door = realHouse(env, f, mainSpan, floors);
  } else {
    const h = drawBody(bk, kit, style, f, floors);
    // A inclinação segue o VÃO da água, não a profundidade do lote: com a cumeeira atravessada
    // o vão passa a ser a largura e uma taxa fixa sobre a profundidade daria telhado de chapéu.
    const rise = gableRise(f, fr.onZ, env.ridge);
    gableRoof(bk, gfx, fr, env.roofKey, style.trim, f, h, rise, env.ridge);
    door = details(env, style, f, mainSpan, env.t0, env.depth, h, h + rise + 0.8);
  }
  if (side === 0) return { solid: mainSpan, main: mainSpan, t1, drive: null, t0: env.t0, door };
  const gSpan: Span = side < 0 ? { u0: span.u0, u1: span.u0 + GARAGE_W } : { u0: span.u1 - GARAGE_W, u1: span.u1 };
  drawGarage(bk, fr, lot, style.trim, gSpan, env.t0, t1);
  return { solid: span, main: mainSpan, t1, drive: gSpan, t0: env.t0, door };
}

function buildTerrea(env: PlotEnv): PlotResult {
  const { bk, lot, gfx, kit, fr, style } = env;
  const side = Math.max(MIN_BODY, Math.min(env.avail, env.depth, TERREA_MAX));
  const span = placeSpan(env, side);
  const t1 = env.t0 + side;
  const f = lot.footprint(frameRect(fr, span.u0, span.u1, env.t0, t1), 0.02);
  if (env.shop) return { solid: span, main: span, t1, drive: null, t0: env.t0, door: realHouse(env, f, span, 1) };
  const h = drawBody(bk, kit, style, f, 1);
  const rise = Math.min(HIP_RISE, side * 0.28);
  hippedRoof(bk, gfx, env.roofKey, f, h, rise);
  const door = details(env, style, f, span, env.t0, side, h, h + rise * 0.6 + 0.9);
  return { solid: span, main: span, t1, drive: null, t0: env.t0, door };
}

function buildGeminados(env: PlotEnv): PlotResult {
  const { bk, lot, gfx, kit, fr, roll, style } = env;
  const total = Math.min(env.avail, 18);
  let count = total >= 13 ? 3 : 2;
  const floors: number[] = [];
  for (let i = 0; i < 3; i++) floors.push(roll(S_FLOORS + i) < 0.5 ? 1 : 2);
  const cost = (): number => {
    let sum = 0;
    for (let i = 0; i < count; i++) sum += shellCost(gfx, style, total / count, env.depth, floors[i]) + 7;
    return sum;
  };
  while (cost() > SHELL_BUDGET) {
    const tall = floors.findIndex((n, i) => i < count && n === 2);
    if (tall >= 0) floors[tall] = 1;
    else if (count > 2) count--;
    else break;
  }
  const span = placeSpan(env, total);
  const t1 = env.t0 + env.depth;
  let firstDoor = span.u0 + total / 2;
  const bw = total / count;
  const border = ROOF_BORDER_MATS[Math.floor(roll(S_TILE + 20) * 8)];
  const fits = ROW_TYPES.filter((t) => env.regional.houseTypes.includes(t));
  const rowTypes = fits.length > 0 ? fits : ROW_TYPES;
  const rowType = rowTypes[Math.floor(roll(S_TILE + 21) * rowTypes.length) % rowTypes.length];
  for (let i = 0; i < count; i++) {
    const u0 = span.u0 + i * bw;
    const f = lot.footprint(frameRect(fr, u0, u0 + bw, env.t0, t1), 0.02);
    if (env.shop) {
      const door = realHouse(env, f, { u0, u1: u0 + bw }, floors[i], rowType, [i > 0, i < count - 1]);
      if (i === 0) firstDoor = door;
      continue;
    }
    const h = drawBody(bk, kit, style, f, floors[i]);
    bk.in(LAYER.construcao, () => {
      const top: Rect = { x: f.x, z: f.z, sx: f.sx * 0.96, sz: f.sz * 0.96 };
      kit.parapet(top, h, border);
      // laje: concreto com juntas, em vez do bloco chapado
      const dw = top.sx - 0.15, dd = top.sz - 0.15;
      bk.box('roofDeck', f.x, h + 0.06, f.z, dw, 0.10, dd, 0, false, [dw / DECK_TEX_M, dd / DECK_TEX_M]);
    });
    const door = doorSpot(gfx, style, f, fr.onZ, { u0, u1: u0 + bw });
    drawDoor(bk, fr, style.trim, door, env.t0, env.depth);
    if (i === 0) firstDoor = door;
  }
  return { solid: span, main: span, t1, drive: null, t0: env.t0, door: firstDoor };
}

/**
 * Passagem de pedestre da calçada até a porta, com ~1,1 m: é o que dá "entrada" ao lote. Fica
 * de fora quando cai em cima da entrada de veículo (aí a própria garagem já dá o acesso).
 */
function walkway(door: number, drive: Span | null, plot: Span): Span | null {
  const half = PATH_W / 2;
  const u0 = Math.max(plot.u0 + 0.5, door - half);
  const u1 = Math.min(plot.u1 - 0.5, door + half);
  if (u1 - u0 < 0.6) return null;
  if (drive && u1 > drive.u0 - 0.4 && u0 < drive.u1 + 0.4) return null;
  return { u0, u1 };
}

function pickArchetype(roll: Roll, avail: number): Archetype {
  const r = roll(S_ARCH);
  const arch: Archetype = r < 0.3 ? 'sobrado' : r < 0.55 ? 'terrea' : r < 0.8 ? 'garagem' : 'geminados';
  if (arch === 'garagem' && avail < MIN_BODY + GARAGE_W + 0.5) return 'sobrado';
  if (arch === 'geminados' && avail < MIN_BODY * 2) return 'sobrado';
  return arch;
}

function yardArchetype(roll: Roll, avail: number, floors: number): Archetype {
  if (roll(S_ARCH) < 0.45 && avail >= MIN_BODY + GARAGE_W + 0.5) return 'garagem';
  return floors > 1 ? 'sobrado' : 'terrea';
}

/** Perfil de recuo sorteado para o lote (25 / 50 / 25). */
function yardProfile(roll: Roll): YardProfile {
  const r = roll(S_YARD);
  return r < YARD_SHARE[0] ? 'jardim' : r < YARD_SHARE[1] ? 'padrao' : 'recuado';
}

/**
 * Recuo + profundidade do corpo do lote, com o REBAIXAMENTO obrigatório do perfil: se o
 * perfil sorteado não deixa `MIN_BODY` de profundidade (ou se o corpo encostaria na faixa
 * de pedestre), cai para o próximo mais curto. Sem isso o 'recuado' num lote raso geraria
 * corpo de 3-4 m — casa inacabada, que é o pior resultado possível para o item de design.
 * Devolve `null` quando nem o 'jardim' cabe (aí o lote vira quintal, como hoje).
 */
function chooseYard(fr: Frame, roll: Roll): { wall: number; t0: number; depth: number } | null {
  const order: readonly YardProfile[] = ['jardim', 'padrao', 'recuado'];
  const jitter = roll(S_SETBACK);
  for (let level = order.indexOf(yardProfile(roll)); level >= 0; level--) {
    const spec = YARD_PROFILES[order[level]];
    const t0 = spec.face + jitter * spec.jitter;
    const depth = Math.min(MAX_BODY_D, fr.depth - t0 - 0.5);
    if (depth < MIN_BODY) continue;
    // só a faixa da FRENTE: ver `clearOfFront` (a lateral apagava casa de esquina)
    if (!clearOfFront(fr, t0, t0 + depth, WALK_CLEAR)) continue;
    return { wall: spec.wall, t0, depth };
  }
  return null;
}

/**
 * Árvore de quintal no lugar das duas moitas. Reusa o MESMO primitivo das árvores de
 * calçada (`bk.tree`) — nenhum ativo novo, nenhuma geometria nova:
 * 2 instâncias (tronco + copa) contra as 4 das duas moitas.
 *
 * Planta ATRÁS do muro (1,6-2,2 m), fora do eixo da porta e a 2,2 m do acesso: a copa não
 * pode entrar no corpo da casa (abaixo da linha do térreo o invariante conta copa ×
 * construção como erro) nem avançar sobre o plano da calçada. Se nada couber, devolve
 * `false` e o lote cai nas moitas de sempre.
 */
function drawYardTree(
  bk: Buckets, fr: Frame, roll: Roll, plot: Span, main: Span, wall: number, t0: number,
  door: number, access: readonly Span[], floorY: number,
): boolean {
  const crown = 1.05 + roll(S_TREE + 1) * 0.2;        // meia largura da copa
  const crownH = 1.1 + roll(S_TREE + 5) * 0.2;
  const t = wall + 1.6 + roll(S_TREE + 2) * 0.6;
  // folga do corpo: a copa não pode penetrar a parede nem na cota do térreo
  if (t + crown + 0.1 > t0) return false;
  const near = [main.u0 + crown + 0.3, main.u1 - crown - 0.3];
  const order = roll(S_TREE + 3) < 0.5 ? [0, 1] : [1, 0];
  for (const k of order) {
    const u = near[k];
    if (u < plot.u0 + crown + 0.2 || u > plot.u1 - crown - 0.2) continue;
    if (Math.abs(u - door) < 2.0) continue;                      // não planta na frente da porta
    if (access.some((a) => u > a.u0 - 2.2 && u < a.u1 + 2.2)) continue;
    const variant = Math.floor(roll(S_TREE + 4) * 3) % 3;
    const v = fr.vFront - fr.dir * t;
    const ry = roll(S_TREE + 6) * Math.PI * 2;
    const x = fr.onZ ? u : v, z = fr.onZ ? v : u;
    bk.tree(variant, x, floorY, z, 1.6, crown, crownH, ry);
    bk.solid(x, z, YARD_TRUNK_HALF, YARD_TRUNK_HALF);
    return true;
  }
  return false;
}

/**
 * Constrói um lote de casa e devolve o recuo do muro usado (ou `null` se não houve corpo):
 * é esse número, somado à folga da frente do lote, que o instrumento de identidade recebe
 * para cobrar "grama só atrás do muro" sem ter de reproduzir a geometria.
 */
function buildPlot(
  bk: Buckets, lot: Lot, gfx: GraphicsService, kit: HouseKit, fr: Frame, plot: Span, roll: Roll,
  regional: BuildingStyle, yardSpec?: YardSpec,
): number | null {
  const sideYard = 1.0 + roll(S_SIDE) * 0.5;
  const avail = plot.u1 - plot.u0 - 2 * sideYard;
  const yard = yardSpec?.villa ? { t0: 3.1, depth: Math.min(MAX_BODY_D, fr.depth - 4.1), wall: 0 } : chooseYard(fr, roll);
  if (!yard || avail < MIN_BODY) {
    // Lote sem corpo: continua sendo quintal, mas o verde começa na LINHA DO MURO (perfil
    // padrão). Com grama desde a divisa ela "vazava" para a calçada — é o defeito que o
    // dono viu, e é o que a guarda (a) do instrumento cobra agora.
    if (!yardSpec) lot.paint(bk, 'grass', frameRect(fr, plot.u0, plot.u1, YARD_PROFILES.padrao.wall, fr.depth), 'green');
    return null;
  }
  const { depth } = yard;
  const inset = yardSpec && !yardSpec.villa && fr.depth >= 32 ? Math.floor((fr.depth - yard.t0 - depth) * 0.75) : 0;
  const t0 = yard.t0 + inset, wall = yard.wall;
  const floorY = Math.max(PAINT_BASE_Y + PROP_STEP * (lot.marks.length + PLOT_MARKS), ...lot.marks.map((m) => m.y + Lot.MARK_STEP * 2)) + 0.02;
  const seed = Math.floor(roll(S_FAMILY) * 65536);
  const shop = SHOPHOUSE || !!yardSpec;
  const legacy: HouseStyle = yardSpec ? { key: '', trim: '' } : houseStyle(gfx, roll);
  const style: HouseStyle = shop ? { key: legacy.key, trim: houseLook(seed, regional)[0] } : legacy;
  const roofRoll = roll(S_ROOF);
  const roofKey = ROOF_KEYS[roofRoll < 0.5 ? 0 : 1];
  // O bit seguinte do MESMO hash escolhe a cumeeira (não um salt novo): a telha do lote que
  // já existe não muda e metade das casas de duas águas fica de oitão para a rua.
  const ridge: RidgeAxis = (roofRoll * 2) % 1 < 0.5 ? 'u' : 'v';
  const env: PlotEnv = { bk, lot, gfx, kit, fr, roll, style, roofKey, ridge, plot, u0: plot.u0 + sideYard, avail, t0, depth, wall, floorY, seed, regional, shop, house: yardSpec?.house, villa: yardSpec?.villa, reservationGeometry: yardSpec?.reservationGeometry };
  const arch = yardSpec?.villa ? 'garagem' : yardSpec ? yardArchetype(roll, avail, yardSpec.floors) : pickArchetype(roll, avail);
  const res = arch === 'sobrado' ? buildSobrado(env, 2, false)
    : arch === 'terrea' ? buildTerrea(env)
      : arch === 'garagem' ? buildSobrado(env, yardSpec?.floors ?? (roll(S_FLOORS) < 0.5 ? 1 : 2), true)
        : buildGeminados(env);
  const path = walkway(res.door, res.drive, plot);
  const gaps: Span[] = res.drive ? [res.drive] : [];
  if (path) gaps.push(path);
  gaps.sort((a, b) => a.u0 - b.u0);
  if (yardSpec) {
    for (const access of gaps) lot.paint(bk, 'sidewalk', frameRect(fr, access.u0, access.u1, 0, res.t0), 'paved');
  } else {
    paintYards(lot, bk, fr, plot, res.solid, res.t0, res.t1, wall, res.drive, path);
    const fence = fenceKind(roll);
    drawFence(bk, fr, plot, gaps, fence, roll, floorY, wall);
    if (fence === 'wall' || fence === 'iron') {
      for (const g of gaps) drawGate(bk, fr, g, style.trim, g === res.drive, fence, wall);
    }
  }
  // Uma árvore em vez das duas moitas em parte dos lotes (nunca as duas coisas: o jardim
  // inteiro custa 1 peça a menos do que hoje — 2 instâncias contra 4).
  if (yardSpec) {
    if (yardSpec.villa || !drawYardTree(bk, fr, roll, plot, res.main, wall + inset, t0, res.door, gaps, floorY)) drawBushes(bk, fr, roll, res.main, t0, floorY);
  } else if (roll(S_TREE) >= 0.5 || !drawYardTree(bk, fr, roll, plot, res.main, wall, t0, res.door, gaps, floorY)) {
    drawBushes(bk, fr, roll, res.main, t0, floorY);
  }
  return wall;
}

export function buildYardPlot(bk: Buckets, lot: Lot, gfx: GraphicsService, fr: Frame, plot: Span, spec: YardSpec): void {
  buildPlot(bk, lot, gfx, NO_KIT, fr, plot, spec.roll, spec.regional, spec);
}

export function houseRngBurn(ctx: HouseContext): number {
  const r = restRect(ctx.b, FRONT_STRIP, ctx.axis, ctx.dir);
  return 4 + (Math.min(0.9 * r.sx, 0.9 * r.sz) > 4 ? 2 : 0);
}

export function buildHouses(
  bk: Buckets, rng: () => number, lot: Lot, gfx: GraphicsService, ctx: HouseContext, kit: HouseKit,
): void {
  const burn = houseRngBurn(ctx);
  for (let i = 0; i < burn; i++) rng();

  const { b, onZ, dir } = ctx;
  const su = onZ ? b.sx : b.sz;
  const sv = onZ ? b.sz : b.sx;
  const uC = onZ ? b.x : b.z;
  const vC = onZ ? b.z : b.x;
  const walk = CONFIG.ROAD_W / 2 + CONFIG.SIDEWALK_WIDTH;
  const linesX = lot.facing[0] !== 0 ? [-walk, walk] : [];
  const linesZ = lot.facing[1] !== 0 ? [-walk, walk] : [];
  const fr: Frame = {
    onZ, dir, vFront: vC + dir * sv / 2, depth: sv,
    walkU: onZ ? linesX : linesZ, walkV: onZ ? linesZ : linesX,
  };
  // `n` continua vindo de PLOT_W (o layout do quarteirão não muda), mas a DIVISÃO passa a
  // ser ponderada por lote: lote de 10 m ao lado de um de 13,5 m é o que quebra a fila de
  // fachadas idênticas. O total é fechado em `su` (nenhum vão, nenhuma sobreposição).
  const n = Math.max(1, Math.floor(su / PLOT_W));
  const widths = plotWidths(su, n, ctx.cx, ctx.cy, ctx.qi);
  let built = 0;
  let wallMin = Infinity;
  let u = uC - su / 2;
  for (let p = 0; p < n; p++) {
    const w = widths[p];
    const used = buildPlot(bk, lot, gfx, kit, fr, { u0: u, u1: u + w }, (salt: number): number => lotHash(ctx.cx, ctx.cy, ctx.qi, salt, p), styleAt(ctx.cx, ctx.cy));
    if (used !== null) { built++; if (used < wallMin) wallMin = used; }
    u += w;
  }
  if (built > 0) {
    // Identidade do lote de casa: `kind` é 'house' (prédio segue 'building'), e o `yard`
    // publica a linha do muro no eixo do frame — é o que o instrumento de identidade lê.
    lot.kind = 'house';
    // A folga da frente do lote depende de o lote ter lado de rua naquele eixo; um lote
    // misto (facing 0,0) usa Lot.SIDE. Sem isso o muro publicado sairia 0,5 m fora.
    const pad = (onZ ? lot.facing[1] : lot.facing[0]) !== 0 ? lot.front : Lot.SIDE;
    lot.yard = { axis: onZ ? 'z' : 'x', dir, wall: pad + wallMin };
  }
}

/**
 * Largura de cada lote do quarteirão: pesos 0,88-1,14 (hash do lote + índice do lote),
 * normalizados para `su` e presos em [10; 13,5] m. O resíduo do clamp volta só para os
 * lotes que ainda podem crescer, senão o quarteirão ganharia um vão no fim da fila.
 */
function plotWidths(su: number, n: number, cx: number, cy: number, qi: number): number[] {
  if (n <= 1) return [su];   // lote de lote único: o bloco inteiro é o lote (não há divisão)
  const raw: number[] = [];
  let total = 0;
  for (let p = 0; p < n; p++) {
    const r = PLOT_W_MIN_R + lotHash(cx, cy, qi, S_YARD_W, p) * (PLOT_W_MAX_R - PLOT_W_MIN_R);
    raw.push(r);
    total += r;
  }
  let out = raw.map((r) => (su * r) / total);
  for (let it = 0; it < 4; it++) {
    const lim = out.map((w) => Math.min(PLOT_W_MAX, Math.max(PLOT_W_MIN, w)));
    const free = lim.map((w, i) => (w > PLOT_W_MIN && w < PLOT_W_MAX ? i : -1)).filter((i) => i >= 0);
    const resid = su - lim.reduce((a, b) => a + b, 0);
    out = lim;
    if (Math.abs(resid) < 1e-4 || free.length === 0) break;
    const add = resid / free.length;
    out = lim.map((w, i) => (free.includes(i) ? w + add : w));
  }
  // resíduo final (clamp bateu em todos os limites): vai para o lote mais largo, para o
  // quarteirão continuar fechado sem estourar o limite por mais que alguns centímetros
  let widest = 0;
  for (let i = 1; i < out.length; i++) if (out[i] > out[widest]) widest = i;
  out[widest] += su - out.reduce((a, b) => a + b, 0);
  return out;
}
