import { hash2 } from '../../models/utils';
import { Buckets } from './buckets';
import { Rect } from './geometry';
import { HouseType } from './house-body';
import { Lot } from './lot';
import { isHouseDistrict } from './zones';
import { SIDEWALK_H, SIDEWALK_PAINT_Y } from '../../models/city-levels';

export interface Span {
  readonly u0: number;
  readonly u1: number;
}

export interface Frame {
  readonly onZ: boolean;
  readonly dir: number;
  readonly vFront: number;
  readonly depth: number;
  readonly walkU: readonly number[];
  readonly walkV: readonly number[];
}

export interface Roll {
  (salt: number): number;
}

export type Archetype = 'sobrado' | 'terrea' | 'garagem' | 'geminados';

export const FRONT_STRIP = 6.5;
export const GROUND = SIDEWALK_H;
export const FLOOR_M = 3.5;
export const OVERHANG = 0.4;
export const PLOT_W = 11.5;
export const MAX_BODY_W = 12;
export const MAX_BODY_D = 11;
export const MIN_BODY = 4.5;
export const MIN_PAINT = 0.25;
export const WALK_CLEAR = 2.0;
/**
 * PERFIS DE RECUO DA FRENTE. O muro e a face da casa deixam de ser constantes de módulo:
 * eram elas que punham TODO muro a 3,0 m e TODA fachada em 6,5 m, e é isso que fazia o
 * quarteirão ler como um lote copiado. A rua continua sendo UMA vizinhança — mesmo telhado,
 * mesmo muro, mesmas esquadrias — mas o ritmo (colado / padrão / recuado) muda por lote.
 *
 * `wall` é o recuo do MURO (divisa do jardim) e `face` é onde começa a parede da casa; a
 * faixa entre a divisa e o muro fica PAVIMENTADA (piso base do lote), nunca gramada: grama
 * antes do muro é o defeito que o dono viu como "o quintal invadiu a calçada".
 */
export type YardProfile = 'jardim' | 'padrao' | 'recuado';

interface YardSpec {
  /** Recuo do muro a partir da borda da frente do lote. */
  readonly wall: number;
  /** Face da casa: início (m) e amplitude do jitter (m). */
  readonly face: number;
  readonly jitter: number;
}

export const YARD_PROFILES: Readonly<Record<YardProfile, YardSpec>> = {
  // 'jardim': quintal pequeno, casa perto da rua. Muro a 0,9 m (rente à calçada pública) só funciona porque o corpo
  // recua 5,2-6,0: sobra jardim (≥ 2,8 m) e o quintal cresce atrás.
  jardim: { wall: 0.9, face: 5.2, jitter: 0.8 },
  // 'padrao': o desenho de hoje (muro 1,0 / face 6,5 + até 1,2 de jitter). Metade dos lotes
  // fica aqui de propósito — é a linha de base que o dono já aprovou.
  padrao: { wall: 1.0, face: 6.5, jitter: 1.2 },
  // 'recuado': lote com recuo de garagem. 8,2-9,2 m de face livre dão entrada de carro de
  // verdade (rampa) sem transformar o lote num pátio.
  recuado: { wall: 1.2, face: 8.2, jitter: 1.0 },
};

/** Pesos dos perfis, na ordem do sorteio: 25% colado, 50% padrão, 25% recuado. */
export const YARD_SHARE: readonly [number, number] = [0.25, 0.75];

/** Largura de lote: alvo (PLOT_W), faixa de peso e limites depois de normalizado. */
export const PLOT_W_MIN = 10.0;
export const PLOT_W_MAX = 13.5;
export const PLOT_W_MIN_R = 0.88;
export const PLOT_W_MAX_R = 1.14;
/**
 * Face real da parede. O corpo é registrado em `lot.footprint(..., 0.02)` (2% para dentro) e a
 * casca (`facadeShell`) ainda recua 3% dentro desse corpo: a parede visível fica a 4,88% da
 * profundidade. Porta, portão de garagem e alpendre são pendurados NESSA face — na pegada
 * eles ficam enterrados dentro da parede (era o caso: porta e garagem sem esquadria visível).
 */
export const BODY_INSET = 0.02;
export const SHELL_INSET = BODY_INSET + 0.03 * (1 - 2 * BODY_INSET);
export const PAINT_BASE_Y = SIDEWALK_PAINT_Y;
export const PLOT_MARKS = 10;
export const PROP_STEP = 0.004;
export const GARAGE_W = 3.4;
export const GARAGE_H = 3.0;
/** Folga entre a entrada de veículo e a faixa de pedestre: guia rebaixada não nasce no cruzamento. */
export const DRIVE_CLEAR = 3.6;
/** Largura da passagem de pedestre (portão → porta). */
export const PATH_W = 1.1;
/** Pilarete do portão. */
export const PILLAR = 0.34;
/**
 * Altura do pano de cerca e da cabeça do pilarete, por tipo de fecho. O pilarete tem de ficar
 * LOGO acima do pano: com pano de 0,55 m e pilarete de 1,9 m os portões viravam dois postes
 * soltos no meio da calçada.
 */
export const FENCE_SPEC: Record<'wall' | 'iron', { top: number; pillar: number }> = {
  wall: { top: 0.55, pillar: 1.05 },
  iron: { top: 1.30, pillar: 1.55 },
};
/** Passo dos montantes do gradil (o gradil tem de ler como vazado, não como chapa). */
export const IRON_BAR_STEP = 1.15;
export const GABLE_RISE = 2.4;
export const HIP_RISE = 1.8;
export const TERREA_MAX = 8.5;
export const SHELL_BUDGET = 38;

const P_DISTRICT = 0.85;
const P_DISTRICT_TALL = 0.35;
const P_OUTSIDE = 0.08;

export const S_PICK = 1, S_FAMILY = 2, S_TILE = 3, S_ROOF = 4, S_SIDE = 5, S_SETBACK = 6, S_ARCH = 7,
  S_OFFSET = 8, S_FLOORS = 9, S_PORCH = 10, S_CHIMNEY = 11, S_SIDE_GARAGE = 13, S_BUSH = 14,
  S_FENCE = 15;
/**
 * Salts novos (≥ 20, nunca reutilizados — os lotes que já existem têm de manter o look).
 * 20 = perfil de recuo da frente; 21 = peso de largura do lote; 40..46 = árvore de quintal.
 */
export const S_YARD = 20, S_YARD_W = 21, S_TREE = 40;

/** Eixo da cumeeira no frame do lote: 'u' corre junto com a fachada, 'v' atravessa (oitão). */
export type RidgeAxis = 'u' | 'v';

/** Cerca do lote: muro, gradil, cerca-viva ou jardim aberto (o que quebra a fila de muros). */
export type Fence = 'wall' | 'iron' | 'open';

export const ROOF_KEYS: readonly string[] = ['roofClay', 'roofSlate'];
export const ROW_TYPES: readonly HouseType[] = ['modern', 'gableU', 'machiya', 'shed', 'dormer', 'gableV', 'saltbox'];
/** Metros cobertos por uma repetição da textura de telha (ver `base-resources`). */
export const ROOF_TEX_M = 4.2;
/** O mesmo para a laje dos geminados (a junta de dilatação é bem maior que uma telha). */
export const DECK_TEX_M = 4.0;
export const ROOF_BORDER_MATS: readonly string[] = ['dark', 'concrete', 'brick', 'marble', 'dark', 'concrete', 'brick', 'marble'];

export function lotHash(cx: number, cy: number, qi: number, salt: number, p: number = 0): number {
  return hash2(cx * 53 + qi * 19 + p * 7 + salt * 101 + 11, cy * 41 + qi * 3 - p * 5 + salt * 67 - 9);
}

export function isHouseLot(lot: Lot, cx: number, cy: number, qi: number): boolean {
  const p = !isHouseDistrict(cx, cy) ? P_OUTSIDE : (lot.cap < 26 ? P_DISTRICT : P_DISTRICT_TALL);
  return lotHash(cx, cy, qi, S_PICK) < p;
}

export function frameRect(fr: Frame, u0: number, u1: number, t0: number, t1: number): Rect {
  const u = (u0 + u1) / 2, v = fr.vFront - fr.dir * ((t0 + t1) / 2);
  const su = u1 - u0, st = t1 - t0;
  return fr.onZ ? { x: u, z: v, sx: su, sz: st } : { x: v, z: u, sx: st, sz: su };
}

export function put(bk: Buckets, fr: Frame, k: string, u: number, y: number, t: number, su: number, sy: number, st: number): void {
  const v = fr.vFront - fr.dir * t;
  if (fr.onZ) bk.box(k, u, y, v, su, sy, st);
  else bk.box(k, v, y, u, st, sy, su);
}

export function clearOf(fr: Frame, u0: number, u1: number, t0: number, t1: number, c: number): boolean {
  const va = fr.vFront - fr.dir * t0, vb = fr.vFront - fr.dir * t1;
  const vLo = Math.min(va, vb), vHi = Math.max(va, vb);
  if (fr.walkU.some(l => l > u0 - c && l < u1 + c)) return false;
  return !fr.walkV.some(l => l > vLo - c && l < vHi + c);
}

/**
 * Faixa de pedestre que o CORPO do lote não pode invadir: só as linhas que atravessam o eixo
 * da frente (a rua que a fachada encara).
 *
 * Não dá para usar `clearOf(u0..u1, …)` aqui. Num lote de esquina o `plot` ocupa a largura
 * construível INTEIRA e a linha de pedestre da rua perpendicular cai 0,3-0,5 m DENTRO dela
 * (`Lot.FRONT` = 1,5 m contra `SIDEWALK_WIDTH` = 2,8 m): a checagem lateral reprovava os três
 * perfis em 20 de 34 lotes de casa e o lote caía no ramo "sem corpo" (virou quintal vazio) —
 * 59% das casas do quarteirão sumiram, e nada disso aparece no inventário, porque lote vazio
 * não viola invariante nenhum. A checagem lateral que importa (corpo encostando na esquina)
 * já é feita pelo recuo `sideYard` no `avail`.
 */
export function clearOfFront(fr: Frame, t0: number, t1: number, c: number): boolean {
  const va = fr.vFront - fr.dir * t0, vb = fr.vFront - fr.dir * t1;
  const vLo = Math.min(va, vb), vHi = Math.max(va, vb);
  return !fr.walkV.some(l => l > vLo - c && l < vHi + c);
}

export function clipSpan(fr: Frame, u0: number, u1: number, c: number): Span[] {
  let spans: Span[] = [{ u0, u1 }];
  for (const l of fr.walkU) {
    const next: Span[] = [];
    for (const s of spans) {
      if (Math.min(s.u1, l - c) > s.u0) next.push({ u0: s.u0, u1: Math.min(s.u1, l - c) });
      if (s.u1 > Math.max(s.u0, l + c)) next.push({ u0: Math.max(s.u0, l + c), u1: s.u1 });
    }
    spans = next;
  }
  return spans;
}
