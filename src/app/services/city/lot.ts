import { Buckets } from './buckets';
import { LAYER, Rect } from './geometry';
import type { OpenUse } from './zones';
import { SIDEWALK_PAINT_Y } from '../../models/city-levels';

export const LAWN_KEYS: ReadonlySet<string> = new Set(['grass', 'lawnGreen', 'lawnLight']);

export interface HouseContext {
  readonly b: Rect;
  readonly onZ: boolean;
  readonly dir: number;
  readonly axis: 'x' | 'z';
  readonly cx: number;
  readonly cy: number;
  readonly qi: number;
}

/**
 * Um lote (= um quadrante do chunk): `w` metros de terra com recuo obrigatório nas bordas,
 * subdivisão em células, pintura de superfície e o registro de pegadas/obstáculos/marcas que
 * os construtores consultam (`buildable`, `split`, `footprint`, `yards`, `free`…).
 *
 * O `front` é a folga da frente: cresce com o `cap` (o gabarito daquele canto do chunk). É o
 * que mantém os prédios afastados da linha em que o pedestre anda — e é a razão de um
 * monumento com recuo pequeno precisar declarar as peças de chão fora dessas linhas
 * (ver `superlot.ts`, `superLotWalkLines`).
 */
/** Paint on paint needs a real gap: 4 mm stacks z-fought at the game camera distance. */
function overlaps(a: Rect, b: Rect): boolean {
  return Math.abs(a.x - b.x) * 2 < a.sx + b.sx - 0.002 && Math.abs(a.z - b.z) * 2 < a.sz + b.sz - 0.002;
}

export class Lot {
  static readonly FRONT = 1.5;
  static readonly SIDE = 1.0;
  static readonly CANOPY = 1.1;
  /** Da borda do lote até depois da faixa em que o pedestre anda (`usableAxis`). */
  static readonly WALK = 3.9;
  /** Quanto a sombra de vista de um prédio avança por metro de altura na câmera iso. */
  static readonly ISO_REACH = 0.84;
  /** Do lote até onde o carro da pista externa ainda aparece inteiro. */
  static readonly ROAD_REACH = 2.8;

  readonly taken: Rect[] = [];

  constructor(
    readonly x: number,
    readonly z: number,
    readonly wx: number,
    readonly wz: number,
    readonly facing: readonly [number, number],
    readonly cap: number,
    readonly behind: boolean,
    readonly merged: boolean,
  ) {}

  get w(): number { return Math.min(this.wx, this.wz); }

  /**
   * Lote de casa: recuo da frente no MÍNIMO. O recuo grande existe para afastar torre do
   * passeio; casa já tem recuo interno, e com o recuo do gabarito sobrava uma
   * laje de pavé de ~6 m entre a calçada e o muro — era isso que fazia o lote parecer pátio.
   *
   * FONTE ÚNICA da função do lote: setado SÓ em `blockBuilding` (buildings.ts), antes do
   * `buildable()`, e nunca mutado por construtor. `housing` não existe como campo separado
   * de propósito — dois booleanos seriam duas verdades.
   */
  residential = false;

  /**
   * Lote de prédio colado na rua: o recuo deixa de ser igual nas duas frentes. Rua do lado da
   * câmera (`facing > 0`) só pede a calçada; rua atrás do prédio só pede o que evita tapar a
   * pista. Setado junto de `residential`, em `blockBuilding`.
   */
  street = false;
  /** Altura de projeto do lote `street`, a mesma que o construtor respeita. */
  streetTop = 0;
  /** Uso aberto já decidido por quem conhece a quadra inteira (o miolo verde, em `prepararChunk`). */
  openUse: OpenUse | null = null;

  private frontOf(facing: number): number {
    if (!this.street) return this.front;
    if (facing > 0 || this.behind) return Lot.WALK;
    return Math.max(Lot.WALK, this.streetTop * Lot.ISO_REACH - Lot.ROAD_REACH);
  }

  get front(): number {
    if (this.behind || this.residential) return Lot.FRONT;
    return Lot.FRONT + Math.max(0, this.cap - 3.8) * 0.85;
  }

  kind: string = 'building';

  /**
   * Linha do MURO de um lote de casa, no eixo e no sentido do frame que a construiu:
   * `wall` é a distância da borda da frente do lote (a divisa) até o muro, em metros.
   *
   * Existe porque o invariante "grama só ATRÁS do muro" não é geometria de peça: é uma
   * relação entre a tinta do chão (`marks`) e o recuo escolhido por perfil. Publicar o
   * número deixa o instrumento de identidade cobrar a regra sem reproduzir o construtor
   * (e sem o construtor precisar saber que existe um instrumento). `null` fora de casa.
   */
  yard: { axis: 'x' | 'z'; dir: number; wall: number } | null = null;

  readonly marks: { k: string; c: string; r: Rect; y: number }[] = [];

  static readonly MARK_STEP = 0.015;

  paint(bk: Buckets, key: string, r: Rect, c: string, layer: number = LAYER.piso, y = SIDEWALK_PAINT_Y) {
    let yUnico = y;
    for (const m of this.marks) if (m.y >= 0 && overlaps(m.r, r)) yUnico = Math.max(yUnico, m.k === key ? m.y : m.y + Lot.MARK_STEP);
    bk.in(layer, () => bk.quad(key, r.x, yUnico, r.z, r.sx, r.sz));
    this.marks.push({ k: key, c, r: { x: r.x, z: r.z, sx: r.sx, sz: r.sz }, y: yUnico });
  }

  get bounds(): Rect {
    return { x: this.x, z: this.z, sx: this.wx, sz: this.wz };
  }

  buildingPaving(bk: Buckets, garden?: Rect) {
    this.kind = 'building';
    if (garden) this.paint(bk, 'grass', garden, 'green');
  }

  obstacle(r: Rect): Rect {
    this.taken.push(r);
    return r;
  }

  buildable(): Rect {
    const lox = this.facing[0] < 0 ? this.frontOf(this.facing[0]) : Lot.SIDE;
    const hix = this.facing[0] > 0 ? this.frontOf(this.facing[0]) : Lot.SIDE;
    const loz = this.facing[1] < 0 ? this.frontOf(this.facing[1]) : Lot.SIDE;
    const hiz = this.facing[1] > 0 ? this.frontOf(this.facing[1]) : Lot.SIDE;
    return {
      x: this.x + (lox - hix) / 2,
      z: this.z + (loz - hiz) / 2,
      sx: this.wx - lox - hix,
      sz: this.wz - loz - hiz,
    };
  }

  split(nx: number, nz: number): Rect[] {
    const b = this.buildable();
    const out: Rect[] = [];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        out.push({
          x: b.x + ((i + 0.5) / nx - 0.5) * b.sx,
          z: b.z + ((j + 0.5) / nz - 0.5) * b.sz,
          sx: b.sx / nx,
          sz: b.sz / nz,
        });
      }
    }
    return out;
  }

  /**
   * PEGADA DE CONSTRUÇÃO — e só de construção (corpo de casa, garagem, torre, unidade
   * geminada). `marks` com `c: 'built'` são a única declaração de "aqui tem prédio" que o
   * resto do sistema conhece: a colisão do carro (`collideBuildings`) nasce dos `@pegada`,
   * e o instrumento de identidade usa `built` para cobrar "nada decorativo embaixo do
   * prédio". Mobiliário e vegetação NÃO são construção: use `surface` (+ `bk.solid` se
   * precisar de colisão), senão um canteiro de praça passa a ser acusado como prédio em
   * cima da praça — foi exatamente o falso positivo que existia em `squares.ts`.
   */
  footprint(cell: Rect, inset = 0.08): Rect {
    const r: Rect = { x: cell.x, z: cell.z, sx: cell.sx * (1 - inset * 2), sz: cell.sz * (1 - inset * 2) };
    this.taken.push(r);
    this.marks.push({ k: '@pegada', c: 'built', r, y: -1 });
    return r;
  }

  /**
   * Reserva de área SEM declarar construção: mobiliário, vegetação, obstáculos. Entra em
   * `taken` (ninguém constrói em cima) e não entra em `marks` (não é prédio). Quem precisa
   * de colisão de carro chama `bk.solid` na mesma peça.
   */
  surface(r: Rect): Rect {
    this.taken.push(r);
    return r;
  }

  yards(n: number, rng: () => number): { x: number; z: number }[] {
    const mx = this.wx / 2 - Lot.CANOPY;
    const mz = this.wz / 2 - Lot.CANOPY;
    const out: { x: number; z: number }[] = [];
    for (let i = 0; i < n; i++) {
      for (let tent = 0; tent < 20; tent++) {
        const x = this.x + (rng() * 2 - 1) * mx;
        const z = this.z + (rng() * 2 - 1) * mz;
        if (this.free(x, z)) { out.push({ x, z }); break; }
      }
    }
    return out;
  }

  private free(x: number, z: number): boolean {
    for (const r of this.taken) {
      if (Math.abs(x - r.x) < r.sx / 2 + Lot.CANOPY && Math.abs(z - r.z) < r.sz / 2 + Lot.CANOPY) return false;
    }
    return true;
  }
}
