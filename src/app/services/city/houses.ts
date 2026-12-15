import { Buckets } from './buckets';
import { LAYER, Rect } from './geometry';
import { HouseType, houseBody, houseLook } from './house-body';
import { Lot } from './lot';
import type { BuildingStyle } from './styles/style';
import { MAX_BODY_W, MAX_BODY_D, MIN_BODY, WALK_CLEAR, YARD_PROFILES, YARD_SHARE, PAINT_BASE_Y, PLOT_MARKS, PROP_STEP, GARAGE_W, DRIVE_CLEAR, PATH_W, TERREA_MAX, S_FAMILY, S_SIDE, S_SETBACK, S_ARCH, S_OFFSET, S_SIDE_GARAGE, S_YARD, S_TREE, frameRect, clearOf, clearOfFront, type Span, type Frame, type Roll, type Archetype, type YardProfile } from './house-shared';
import { drawGarage, drawBushes } from './house-draw';

interface PlotResult {
  readonly main: Span;
  readonly drive: Span | null;
  readonly t0: number;
  /** Eixo da porta principal: é por ali que passa a passagem do portão de pedestre. */
  readonly door: number;
}

interface PlotEnv extends YardSpec {
  readonly bk: Buckets;
  readonly lot: Lot;
  readonly fr: Frame;
  readonly u0: number;
  readonly avail: number;
  readonly t0: number;
  readonly depth: number;
  readonly seed: number;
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

function realHouse(env: PlotEnv, f: Rect, span: Span, floors: number): number {
  const { bk, fr } = env;
  const porch = clearOf(fr, span.u0 - 0.3, span.u1 + 0.3, env.t0 - 1.7, env.t0, WALK_CLEAR);
  let door = 0;
  bk.in(LAYER.construcao, () => {
    door = houseBody(bk, { rect: f, onZ: fr.onZ, dir: fr.dir, seed: env.seed, floors, type: env.house, look: env.seed, porch, flush: false, style: env.regional, reservationGeometry: env.reservationGeometry });
  });
  return (fr.onZ ? f.x : f.z) + door;
}

function placeSpan(env: PlotEnv, width: number): Span {
  const free = Math.max(0, env.avail - width);
  const start = env.u0 + env.roll(S_OFFSET) * free;
  return { u0: start, u1: start + width };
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
  const { bk, lot, fr } = env;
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
  const door = realHouse(env, f, mainSpan, floors);
  if (side === 0) return { main: mainSpan, drive: null, t0: env.t0, door };
  const gSpan: Span = side < 0 ? { u0: span.u0, u1: span.u0 + GARAGE_W } : { u0: span.u1 - GARAGE_W, u1: span.u1 };
  drawGarage(bk, fr, lot, houseLook(env.seed, env.regional)[0], gSpan, env.t0, t1);
  return { main: mainSpan, drive: gSpan, t0: env.t0, door };
}

function buildTerrea(env: PlotEnv): PlotResult {
  const { lot, fr } = env;
  const side = Math.max(MIN_BODY, Math.min(env.avail, env.depth, TERREA_MAX));
  const span = placeSpan(env, side);
  const t1 = env.t0 + side;
  const f = lot.footprint(frameRect(fr, span.u0, span.u1, env.t0, t1), 0.02);
  return { main: span, drive: null, t0: env.t0, door: realHouse(env, f, span, 1) };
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

export function buildYardPlot(bk: Buckets, lot: Lot, fr: Frame, plot: Span, spec: YardSpec): void {
  const { roll } = spec;
  const sideYard = 1.0 + roll(S_SIDE) * 0.5;
  const avail = plot.u1 - plot.u0 - 2 * sideYard;
  const yard = spec.villa ? { t0: 3.1, depth: Math.min(MAX_BODY_D, fr.depth - 4.1), wall: 0 } : chooseYard(fr, roll);
  if (!yard || avail < MIN_BODY) return;
  const { depth } = yard;
  const inset = !spec.villa && fr.depth >= 32 ? Math.floor((fr.depth - yard.t0 - depth) * 0.75) : 0;
  const t0 = yard.t0 + inset, wall = yard.wall;
  const floorY = Math.max(PAINT_BASE_Y + PROP_STEP * (lot.marks.length + PLOT_MARKS), ...lot.marks.map((m) => m.y + Lot.MARK_STEP * 2)) + 0.02;
  const seed = Math.floor(roll(S_FAMILY) * 65536);
  const env: PlotEnv = { ...spec, bk, lot, fr, u0: plot.u0 + sideYard, avail, t0, depth, seed };
  const arch = spec.villa ? 'garagem' : yardArchetype(roll, avail, spec.floors);
  const res = arch === 'terrea' ? buildTerrea(env) : buildSobrado(env, arch === 'sobrado' ? 2 : spec.floors, arch === 'garagem');
  const path = walkway(res.door, res.drive, plot);
  const gaps: Span[] = res.drive ? [res.drive] : [];
  if (path) gaps.push(path);
  gaps.sort((a, b) => a.u0 - b.u0);
  for (const access of gaps) lot.paint(bk, 'sidewalk', frameRect(fr, access.u0, access.u1, 0, res.t0), 'paved');
  if (spec.villa || !drawYardTree(bk, fr, roll, plot, res.main, wall + inset, t0, res.door, gaps, floorY)) drawBushes(bk, fr, roll, res.main, t0, floorY);
}
