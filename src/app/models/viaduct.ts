import { clamp } from './utils';

/**
 * VIADUTO DIRIGÍVEL — alinhamento, perfil vertical e consulta de superfície de apoio.
 *
 * Uma única descrição paramétrica alimenta a geometria visível, a pose dos veículos
 * e os ponteiros de IA (decisão de design "One alignment for geometry, driving and AI"
 * do plano drivable-viaduct). O traçado horizontal é uma sequência de seções (arcos e
 * retas) amostrada por comprimento de arco; o perfil vertical é independente do
 * horizontal: rampa cosseno de subida, platô, rampa cosseno de descida.
 *
 * Convenções:
 * - `s` é o comprimento de arco ao longo da linha de centro (m), de `0` na
 *   bifurcação (fork) até `length` na fusão (merge).
 * - O deslocamento lateral `d` é positivo à ESQUERDA da tangente de percurso.
 * - As faixas são numeradas de 0 (esquerda) a `lanes-1`; todas são mão única na
 *   direção de `s` crescente.
 */

export interface ViaductSpec {
  /** Ponto da bifurcação: centro da faixa de onde a rampa nasce (coords de mundo). */
  forkX: number;
  forkZ: number;
  /** Rumo na bifurcação: vetor unitário no plano XZ. */
  dirX: number;
  dirZ: number;
  /** Raio das duas curvas horizontais do S (m). */
  bendRadius: number;
  /** Ângulo de cada curva do S (rad, módulo). */
  bendAngle: number;
  /** +1 = primeira curva à esquerda, -1 = à direita. */
  bendSign: 1 | -1;
  /** Reta de cruzamento entre as duas curvas (m). */
  diagLen: number;
  /** Reta de saída após a segunda curva até a fusão (m). */
  exitLen: number;
  /** Elevação do platô (m) — superfície da pista. */
  deckHeight: number;
  /** Comprimento de cada transição vertical (m), com suavização cosseno. */
  rampLen: number;
  /** Largura de faixa (m). */
  laneW: number;
  /** Largura da calçada protegida (m); 0 = viaduto sem calçada (só pista e muros). */
  sidewalkW: number;
  /** Largura da barreira/defensa (m). */
  barrierW: number;
  /** Espessura estrutural do tabuleiro (m), para o vão livre sob o viaduto. */
  deckThickness: number;
  /** Comprimento do afunilamento 1↔2 faixas (m). */
  taperLen: number;
  /** Alça de entrada (m): trecho no nível do chão, sem muros, que sai da faixa e cruza a calçada antes de subir. */
  leadIn: number;
  /** Altura do passeio que a alça alcança pela guia rebaixada (m). */
  apronH: number;
  /** Da linha de centro na bifurcação até o meio-fio, à esquerda (m). */
  curbOffset: number;
}

export type ViaductSection = 'ramp-in' | 'deck' | 'ramp-out';

export interface ViaductSupport {
  /** Estação (comprimento de arco) mais próxima. */
  s: number;
  /** Elevação da superfície de apoio. */
  y: number;
  /** Tangente horizontal unitária no sentido legal de percurso. */
  tx: number;
  tz: number;
  /** Declive assinado dy/ds na direção da tangente. */
  grade: number;
  /** Curvatura horizontal assinada (1/m); 0 em reta. */
  curvature: number;
  /** Deslocamento lateral do ponto consultado (positivo à esquerda). */
  lateral: number;
  /** Seção lógica. */
  section: ViaductSection;
  /** Índice da faixa ocupada (0..lanes-1) ou -1 sobre a calçada. */
  lane: number;
  /** Número de faixas de veículo nesta estação. */
  lanes: number;
  /** Bordas da pista de rolamento (laterais; a calçada fica além de `edgeL`). */
  edgeL: number;
  edgeR: number;
}

interface HorizontalSection {
  kind: 'arc' | 'line';
  len: number;
  /** Arco: raio e ângulo assinado (+ = esquerda). */
  r: number;
  angle: number;
}

const SAMPLE_STEP = 1.0;
/** No recuo, quanto à direita da linha de centro ainda é pista (do outro lado está a avenida). */
const BAY_REACH = 9;
/** Largura a partir da qual a ilha entre a alça e a avenida existe (nariz). */
export const ISLAND_MIN = 0.5;
const GRID_CELL = 8.0;
/** Tolerância lateral extra na consulta: fora dela o ponto é solo, não viaduto. */
const QUERY_MARGIN = 0.6;
/** Ângulo máximo entre o rumo do ator e a tangente para entrar pela bifurcação. */
const ENTRY_COS = Math.cos((60 * Math.PI) / 180);
/** Folga longitudinal além das pontas na consulta de apoio (histerese de emenda). */
const END_SLACK = 1.5;
/** Antes desta estação a alça ainda divide o espaço com a faixa da avenida: quem segue reto não é capturado. */
export const CAPTURE_S = 38;
/** Acostamento de cada lado da pista: folga para o veículo longo na curva de 1 faixa. */
const SHOULDER_W = 0.7;

/** Comprimentos aceitos para qualquer viaduto (do fork ao merge, pela linha de centro). */
export const VIADUCT_MIN_LEN = 500;
export const VIADUCT_MAX_LEN = 3000;

export function viaductLengthOk(totalLen: number): boolean {
  return totalLen >= VIADUCT_MIN_LEN && totalLen <= VIADUCT_MAX_LEN;
}

/** Perfil vertical: elevação da superfície em função de `s`. */
export function profileY(spec: ViaductSpec, total: number, s: number): number {
  const r = spec.rampLen, h = spec.deckHeight, a = spec.apronH, u0 = s - spec.leadIn;
  if (s <= 0 || s >= total) return 0;
  if (u0 < 0) return a;
  if (u0 < r) return a + (h - a) * 0.5 * (1 - Math.cos((Math.PI * u0) / r));
  if (s > total - r) {
    const u = total - s;
    return h * 0.5 * (1 - Math.cos((Math.PI * u) / r));
  }
  return h;
}

/** Declive assinado dy/ds (positivo = subindo no sentido de `s`). */
export function profileGrade(spec: ViaductSpec, total: number, s: number): number {
  const r = spec.rampLen, h = spec.deckHeight, u0 = s - spec.leadIn;
  if (s <= 0 || s >= total || u0 < 0) return 0;
  if (u0 < r) return (((h - spec.apronH) * Math.PI) / (2 * r)) * Math.sin((Math.PI * u0) / r);
  if (s > total - r) {
    const u = total - s;
    return -((h * Math.PI) / (2 * r)) * Math.sin((Math.PI * u) / r);
  }
  return 0;
}

export class Viaduct {
  readonly spec: ViaductSpec;
  /** Comprimento total da linha de centro (fork→merge). */
  readonly length: number;
  /** Ponto de fusão (fim da rampa de saída, no nível do solo). */
  readonly mergeX: number;
  readonly mergeZ: number;

  private readonly n: number;
  private readonly px: Float32Array;
  private readonly pz: Float32Array;
  private readonly py: Float32Array;
  private readonly ss: Float32Array;
  private readonly tx: Float32Array;
  private readonly tz: Float32Array;
  private readonly curv: Float32Array;
  private readonly sec: ViaductSection[];
  private readonly grid = new Map<number, number[]>();
  private minX = Infinity;
  private maxX = -Infinity;
  private minZ = Infinity;
  private maxZ = -Infinity;

  constructor(spec: ViaductSpec) {
    this.spec = spec;
    const sections: HorizontalSection[] = [
      { kind: 'arc', len: spec.bendAngle * spec.bendRadius, r: spec.bendRadius, angle: spec.bendSign * spec.bendAngle },
      { kind: 'line', len: spec.diagLen, r: 0, angle: 0 },
      { kind: 'arc', len: spec.bendAngle * spec.bendRadius, r: spec.bendRadius, angle: -spec.bendSign * spec.bendAngle },
      { kind: 'line', len: spec.exitLen, r: 0, angle: 0 },
    ];

    const total = sections.reduce((a, s) => a + s.len, 0);
    if (!viaductLengthOk(total)) {
      throw new Error(`[viaduct] comprimento ${total.toFixed(1)} m fora de ${VIADUCT_MIN_LEN}–${VIADUCT_MAX_LEN} m`);
    }
    this.length = total;

    const n = Math.max(2, Math.ceil(total / SAMPLE_STEP) + 1);
    this.n = n;
    this.px = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.py = new Float32Array(n);
    this.ss = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.curv = new Float32Array(n);
    this.sec = new Array<ViaductSection>(n);

    let x = spec.forkX, z = spec.forkZ;
    let hx = spec.dirX, hz = spec.dirZ;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;

    let s = 0;
    let i = 0;
    for (const sct of sections) {
      const steps = Math.max(1, Math.round(sct.len / SAMPLE_STEP));
      const step = sct.len / steps;
      for (let k = 0; k < steps && i < n; k++) {
        this.px[i] = x; this.pz[i] = z; this.ss[i] = s;
        this.tx[i] = hx; this.tz[i] = hz;
        this.curv[i] = sct.kind === 'arc' ? Math.sign(sct.angle) / sct.r : 0;
        i++;
        s += step;
        if (sct.kind === 'arc') {
          // Curva à esquerda (S=+1): centro ao lado esquerdo da tangente,
          // rumo gira de −step/r (convenção: esquerda de +X é −Z).
          const S = Math.sign(sct.angle);
          const cx = x + S * sct.r * hz;
          const cz = z - S * sct.r * hx;
          const th = Math.atan2(z - cz, x - cx) - S * (step / sct.r);
          x = cx + sct.r * Math.cos(th);
          z = cz + sct.r * Math.sin(th);
          const phi = Math.atan2(hz, hx) - S * (step / sct.r);
          hx = Math.cos(phi); hz = Math.sin(phi);
        } else {
          x += hx * step;
          z += hz * step;
        }
      }
    }
    // Fecha a última amostra exatamente no fim do alinhamento.
    if (i < n) {
      this.px[n - 1] = x; this.pz[n - 1] = z; this.ss[n - 1] = total;
      this.tx[n - 1] = hx; this.tz[n - 1] = hz;
      this.curv[n - 1] = 0;
      // Preenche qualquer buraco intermediário por arredondamento de seções.
      for (let k = i; k < n - 1; k++) {
        this.px[k] = x; this.pz[k] = z; this.ss[k] = total;
        this.tx[k] = hx; this.tz[k] = hz; this.curv[k] = 0;
      }
    }
    this.mergeX = this.px[n - 1];
    this.mergeZ = this.pz[n - 1];
    for (let k = 0; k < n; k++) {
      this.minX = Math.min(this.minX, this.px[k] - 2 * GRID_CELL); this.maxX = Math.max(this.maxX, this.px[k] + 2 * GRID_CELL);
      this.minZ = Math.min(this.minZ, this.pz[k] - 2 * GRID_CELL); this.maxZ = Math.max(this.maxZ, this.pz[k] + 2 * GRID_CELL);
    }

    for (let k = 0; k < n; k++) {
      const sk = this.ss[k];
      this.py[k] = sk < spec.leadIn ? this.apronAt(this.px[k], this.pz[k]) : profileY(spec, total, sk);
      this.sec[k] = sk < spec.leadIn + spec.rampLen ? 'ramp-in' : sk > total - spec.rampLen ? 'ramp-out' : 'deck';
      const gx = Math.floor(this.px[k] / GRID_CELL), gz = Math.floor(this.pz[k] / GRID_CELL);
      const key = gx * 73856093 + gz; // hash determinístico de célula
      let arr = this.grid.get(key);
      if (!arr) { arr = []; this.grid.set(key, arr); }
      if (arr.length === 0 || arr[arr.length - 1] !== k) arr.push(k);
    }
  }

  /** Estação máxima. */
  get totalLength(): number { return this.length; }

  /** Onde começam muros, passarela e subida (fim da alça de entrada). */
  get walkStart(): number { return this.spec.leadIn; }

  /** Guia rebaixada da alça: 0 sobre a rua, `apronH` 3 m depois do meio-fio. */
  apronAt(x: number, z: number): number {
    const sp = this.spec;
    const l = Math.hypot(sp.dirX, sp.dirZ) || 1;
    const d = ((x - sp.forkX) * sp.dirZ - (z - sp.forkZ) * sp.dirX) / l;
    const t = clamp((d - sp.curbOffset) / 3, 0, 1);
    return sp.apronH * t * t * (3 - 2 * t);
  }

  /**
   * (x, z) sobre a pista da alça antes de `sMax` (padrão: o recuo no térreo). No recuo
   * vale tudo entre o meio-fio recuado e a avenida. `margin` > 0 encolhe, < 0 alarga.
   */
  onLeadIn(x: number, z: number, margin = 0, sMax = this.spec.leadIn): boolean {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return false;
    const gx = Math.floor(x / GRID_CELL), gz = Math.floor(z / GRID_CELL);
    let best = -1, bestD = Infinity;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const arr = this.grid.get((gx + a) * 73856093 + (gz + b));
        if (!arr) continue;
        for (const i of arr) {
          if (this.ss[i] >= sMax) continue;
          const d2 = (x - this.px[i]) ** 2 + (z - this.pz[i]) ** 2;
          if (d2 < bestD) { bestD = d2; best = i; }
        }
      }
    }
    if (best < 0) return false;
    const dx = x - this.px[best], dz = z - this.pz[best];
    if (Math.abs(dx * this.tx[best] + dz * this.tz[best]) > SAMPLE_STEP) return false;
    const lat = dx * this.tz[best] - dz * this.tx[best];
    const s = this.ss[best];
    if (s >= this.spec.leadIn) return lat <= this.edgeLeftAt(s) - margin && lat >= -this.edgeRightAt(s) + margin;
    if (lat > this.outerLeftAt(s) - margin || lat < -BAY_REACH) return false;
    return this.islandGapAt(s) < ISLAND_MIN || lat >= this.outerRightAt(s) + margin || this.apronSide(x, z) < this.spec.curbOffset;
  }

  /** Distância à linha da bifurcação, para o lado da alça (m). */
  apronSide(x: number, z: number): number {
    const sp = this.spec;
    return ((x - sp.forkX) * sp.dirZ - (z - sp.forkZ) * sp.dirX) / (Math.hypot(sp.dirX, sp.dirZ) || 1);
  }

  /** Largura da ilha de calçada entre a alça e a avenida em `s` (≤ 0 enquanto ainda são a mesma pista). */
  islandGapAt(s: number): number {
    const idx = Viaduct._idx;
    this.indexAt(clamp(s, 0, this.length), idx);
    const i = idx.i, oR = this.outerRightAt(s);
    return this.apronSide(this.px[i] + this.tz[i] * oR, this.pz[i] - this.tx[i] * oR) - this.spec.curbOffset;
  }

  /** Altura da superfície em `s` com deslocamento lateral `lat` (a alça é empenada pela guia rebaixada). */
  surfaceYAt(s: number, lat: number): number {
    const c = Viaduct._hitC;
    this.centerAt(s, c);
    if (s >= this.spec.leadIn) return c.y;
    const idx = Viaduct._idx;
    this.indexAt(clamp(s, 0, this.length), idx);
    return this.apronAt(c.x + this.tz[idx.i] * lat, c.z - this.tx[idx.i] * lat);
  }

  private endDist(s: number): number {
    return Math.min(s - this.spec.leadIn, this.length - s);
  }

  /** 0 nas rampas (1 faixa), 1 no tabuleiro (2 faixas); interpola nos afunilamentos. */
  private taperT(s: number): number {
    const { rampLen, taperLen } = this.spec;
    const total = this.length;
    const up = clamp((s - (this.spec.leadIn + rampLen - taperLen)) / taperLen, 0, 1);
    const down = clamp((total - rampLen + taperLen - s) / taperLen, 0, 1);
    return Math.min(up, down);
  }

  /** Meia-largura da pista à esquerda (borda da pista, sem a calçada) em `s`. */
  edgeLeftAt(s: number): number {
    const t = this.taperT(s);
    return this.spec.laneW * (0.5 + t) + this.shoulderAt(s);
  }

  /** Acostamento: zero nas pontas (a rampa nasce da largura da faixa) e pleno 40 m adiante. */
  private shoulderAt(s: number): number {
    return SHOULDER_W * clamp(Math.min((s - 45) / 25, (this.length - s) / 40), 0, 1);
  }

  /** Meia-largura da pista à direita em `s`. */
  edgeRightAt(s: number): number {
    const t = this.taperT(s);
    return this.spec.laneW * (0.5 + t) + this.shoulderAt(s);
  }

  /** Número de faixas de veículo em `s` (1 nas rampas, 2 no tabuleiro). */
  lanesAt(s: number): number {
    return this.taperT(s) >= 0.5 ? 2 : 1;
  }

  /** Centro lateral da faixa `lane` em `s` (faixa 0 = esquerda). */
  laneCenterAt(s: number, lane: number): number {
    const t = this.taperT(s);
    const w = this.spec.laneW;
    if (lane <= 0) return w * 0.5 * t;
    return -w * 0.5 * t;
  }

  /** Borda interna da calçada protegida (sempre à esquerda). */
  sidewalkInnerAt(s: number): number {
    return this.edgeLeftAt(s) + (this.spec.sidewalkW > 0 ? this.spec.barrierW : 0);
  }

  /** Borda externa (parapeto) à esquerda, incluindo a calçada (se houver). */
  outerLeftAt(s: number): number {
    return this.sidewalkInnerAt(s) + this.sidewalkWAt(s) + this.spec.barrierW;
  }

  /** A passarela nasce da calçada do solo: largura zero nas pontas, plena 40 m adiante. */
  sidewalkWAt(s: number): number {
    return this.spec.sidewalkW * clamp(this.endDist(s) / 40, 0, 1);
  }

  /** Borda externa (parapeto) à direita. */
  outerRightAt(s: number): number {
    return -(this.edgeRightAt(s) + this.spec.barrierW);
  }

  /** Índice de amostra (base) e fração para a estação `s`. */
  private indexAt(s: number, out: { i: number; u: number }): void {
    const n = this.n;
    let i = clamp(Math.floor((s / this.length) * (n - 1)), 0, n - 2);
    while (i > 0 && this.ss[i] > s) i--;
    while (i < n - 2 && this.ss[i + 1] < s) i++;
    const span = this.ss[i + 1] - this.ss[i];
    out.i = i;
    out.u = span > 1e-9 ? clamp((s - this.ss[i]) / span, 0, 1) : 0;
  }

  /** Posição da linha de centro em `s` (clampado). */
  centerAt(s: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const idx = Viaduct._idx;
    this.indexAt(clamp(s, 0, this.length), idx);
    const i = idx.i, u = idx.u;
    out.x = this.px[i] + (this.px[i + 1] - this.px[i]) * u;
    out.y = this.py[i] + (this.py[i + 1] - this.py[i]) * u;
    out.z = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u;
    return out;
  }

  private static readonly _idx = { i: 0, u: 0 };

  /** Amostra completa da linha de centro em `s` (clampado). Escreve e retorna `out`. */
  pointAt(s: number, out: ViaductSupport): ViaductSupport {
    const sc = clamp(s, 0, this.length);
    const idx = Viaduct._idx;
    this.indexAt(sc, idx);
    const i = idx.i, u = idx.u;
    out.s = sc;
    out.y = this.py[i] + (this.py[i + 1] - this.py[i]) * u;
    out.tx = this.tx[i]; out.tz = this.tz[i];
    out.grade = profileGrade(this.spec, this.length, sc);
    out.curvature = this.curv[i];
    out.lateral = 0;
    out.section = this.sec[i];
    out.lanes = this.lanesAt(sc);
    out.edgeL = this.edgeLeftAt(sc);
    out.edgeR = -this.edgeRightAt(sc);
    out.lane = 0;
    return out;
  }

  /**
   * Consulta de superfície de apoio: devolve o suporte do viaduto em (x, z) ou `null`
   * quando o ponto está fora do corredor. `prevS` (estação anterior do ator) dá
   * continuidade: a busca primeiro avança a partir de `prevS`, e a varredura global
   * serve de fallback (entrada no corredor).
   */
  supportAt(x: number, z: number, out: ViaductSupport, prevS: number = -1): ViaductSupport | null {
    if (prevS >= 0) {
      const got = this.projectNear(x, z, prevS, out, 30);
      if (got) return got;
    }
    return this.projectGlobal(x, z, out);
  }

  /** Projeção local: varre a janela de ±`win` m em torno de `prevS`. */
  private projectNear(x: number, z: number, prevS: number, out: ViaductSupport, win: number): ViaductSupport | null {
    const total = this.length;
    let bestS = -1, bestD = Infinity;
    const lo = clamp(prevS - win, 0, total), hi = clamp(prevS + win, 0, total);
    const idx = Viaduct._idx;
    for (let s = lo; s <= hi; s += 2) {
      this.indexAt(s, idx);
      const i = idx.i, u = idx.u;
      const cx = this.px[i] + (this.px[i + 1] - this.px[i]) * u;
      const cz = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u;
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD) { bestD = d2; bestS = s; }
    }
    if (bestS < 0) return null;
    return this.accept(x, z, bestS, out);
  }

  private projectGlobal(x: number, z: number, out: ViaductSupport): ViaductSupport | null {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return null;
    const gx = Math.floor(x / GRID_CELL), gz = Math.floor(z / GRID_CELL);
    let best = -1, bestD = Infinity;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const arr = this.grid.get((gx + a) * 73856093 + (gz + b));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const i = arr[k];
          const dx = x - this.px[i], dz = z - this.pz[i];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD) { bestD = d2; best = i; }
        }
      }
    }
    if (best < 0) return null;
    return this.accept(x, z, this.ss[best], out);
  }

  /** Aceita a estação `s` se (x,z) estiver dentro do corredor; preenche `out`. */
  private accept(x: number, z: number, s: number, out: ViaductSupport): ViaductSupport | null {
    // Refinamento longitudinal: em trecho reto a projeção por amostra mais
    // próxima é ambígua ao longo da tangente — projeta (p − c) na tangente e
    // repousa a estação até convergir (≤ 3 iterações).
    const idx = Viaduct._idx;
    let sc = s;
    let cx = 0, cz = 0;
    let along = 0;
    for (let it = 0; it < 3; it++) {
      this.indexAt(clamp(sc, 0, this.length), idx);
      const i = idx.i, u = idx.u;
      cx = this.px[i] + (this.px[i + 1] - this.px[i]) * u;
      cz = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u;
      along = (x - cx) * this.tx[i] + (z - cz) * this.tz[i];
      if (Math.abs(along) < 0.25) break;
      sc = clamp(sc + along, 0, this.length);
    }
    // Fim da via: além das pontas (bifurcação/fusão) o apoio volta a ser a rua
    // de solo. Sem isto, quem cruza a fusão ficava preso em s = length (a
    // projeção clampava na última amostra) e nunca saía do viaduto.
    if ((sc <= 0 && along < -END_SLACK) || (sc >= this.length && along > END_SLACK)) return null;
    this.pointAt(sc, out);
    // Lateral à esquerda da tangente: normal esquerdo de (tx,tz) é (tz,−tx).
    const dx = x - cx, dz = z - cz;
    out.lateral = dx * out.tz - dz * out.tx;
    const outerL = this.outerLeftAt(sc) + QUERY_MARGIN;
    const outerR = this.outerRightAt(sc) - QUERY_MARGIN;
    if (out.lateral > outerL || out.lateral < outerR) return null;
    const inLane = out.lateral <= out.edgeL + QUERY_MARGIN && out.lateral >= out.edgeR - QUERY_MARGIN;
    if (inLane) {
      if (out.lanes === 2) {
        out.lane = out.lateral >= (out.edgeL + out.edgeR) / 2 ? 0 : 1;
      } else {
        out.lane = 0;
      }
    } else {
      out.lane = -1; // calçada protegida
    }
    return out;
  }

  /**
   * Faixas de estação cujo traçado passa pelo retângulo (centrado em cx,cz com
   * meias-dimensões hw,hd), expandido por `margin`. Serve ao builder de malha por
   * chunk e à reserva de lotes. Retorna pares [s0, s1] ordenados.
   */
  stationRangesInRect(cx: number, cz: number, hw: number, hd: number, margin: number = 0): Array<[number, number]> {
    const x0 = cx - hw - margin, x1 = cx + hw + margin;
    const z0 = cz - hd - margin, z1 = cz + hd + margin;
    const ga = Math.floor(x0 / GRID_CELL), gb = Math.floor(x1 / GRID_CELL);
    const gc = Math.floor(z0 / GRID_CELL), gd = Math.floor(z1 / GRID_CELL);
    const seen = new Set<number>();
    let lo = Infinity, hi = -Infinity;
    for (let gx = ga; gx <= gb; gx++) {
      for (let gz = gc; gz <= gd; gz++) {
        const arr = this.grid.get(gx * 73856093 + gz);
        if (!arr) continue;
        for (const k of arr) {
          if (seen.has(k)) continue;
          seen.add(k);
          if (this.px[k] >= x0 && this.px[k] <= x1 && this.pz[k] >= z0 && this.pz[k] <= z1) {
            if (this.ss[k] < lo) lo = this.ss[k];
            if (this.ss[k] > hi) hi = this.ss[k];
          }
        }
      }
    }
    if (lo > hi) return [];
    // Expande pela folga da amostragem + margem projetada no comprimento.
    const pad = SAMPLE_STEP * 2 + margin;
    return [[Math.max(0, lo - pad), Math.min(this.length, hi + pad)]];
  }

  /** O retângulo (lote) toca o corredor do viaduto (linha de centro ± `margin`)? */
  corridorRectHit(cx: number, cz: number, hw: number, hd: number, margin: number): boolean {
    const ranges = this.stationRangesInRect(cx, cz, hw, hd, margin);
    if (ranges.length === 0) return false;
    const c = Viaduct._hitC;
    for (const [s0, s1] of ranges) {
      for (let s = s0; s <= s1; s += 2) {
        this.centerAt(s, c);
        const dx = Math.max(Math.abs(c.x - cx) - hw, 0);
        const dz = Math.max(Math.abs(c.z - cz) - hd, 0);
        if (dx * dx + dz * dz <= margin * margin) return true;
      }
    }
    return false;
  }

  private static readonly _hitC = { x: 0, y: 0, z: 0 };

  /** Face inferior da estrutura sobre (x, z), contando `margin` m além dos parapeitos; null fora dela. */
  undersideNear(x: number, z: number, margin: number): number | null {
    if (x < this.minX - margin || x > this.maxX + margin || z < this.minZ - margin || z > this.maxZ + margin) return null;
    const gx = Math.floor(x / GRID_CELL), gz = Math.floor(z / GRID_CELL);
    let best = -1, bestD = Infinity;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const arr = this.grid.get((gx + a) * 73856093 + (gz + b));
        if (!arr) continue;
        for (const i of arr) {
          const d2 = (x - this.px[i]) ** 2 + (z - this.pz[i]) ** 2;
          if (d2 < bestD) { bestD = d2; best = i; }
        }
      }
    }
    if (best < 0) return null;
    const dx = x - this.px[best], dz = z - this.pz[best];
    if (Math.abs(dx * this.tx[best] + dz * this.tz[best]) > SAMPLE_STEP + margin) return null;
    const lat = dx * this.tz[best] - dz * this.tx[best];
    const s = this.ss[best];
    if (lat > this.outerLeftAt(s) + margin || lat < this.outerRightAt(s) - margin) return null;
    return this.py[best] - this.spec.deckThickness;
  }

  /**
   * Face inferior do tabuleiro sobre (x, z): a elevação da superfície menos a
   * espessura, ou null fora do corredor. É o teto que um veículo no solo respeita
   * (ponte baixa): se `underside < vehTop`, o vão não comporta o veículo.
   */
  undersideAt(x: number, z: number, scratch: ViaductSupport): number | null {
    const got = this.supportAt(x, z, scratch, -1);
    if (!got) return null;
    return scratch.y - this.spec.deckThickness;
  }

  /**
   * Colisão com as bordas (parapetos): se o corpo em `pos` (Vector2 x,z) ultrapassa a
   * borda da pista em `s`, projeta de volta e devolve a normal horizontal em `out`.
   * Mesma semântica do `RoadQuery.collide`.
   */
  collideEdge(s: number, pos: { x: number; y: number }, radius: number, out: { x: number; y: number }): { x: number; y: number } | null {
    const idx = Viaduct._idx;
    this.indexAt(clamp(s, 0, this.length), idx);
    const i = idx.i, u = idx.u;
    const cx = this.px[i] + (this.px[i + 1] - this.px[i]) * u;
    const cz = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u;
    const tx = this.tx[i], tz = this.tz[i];
    const dx = pos.x - cx, dz = pos.y - cz;
    const lat = dx * tz - dz * tx;
    const lim = this.edgeLeftAt(s) - radius;
    const rim = -(this.edgeRightAt(s) - radius);
    if (lat > lim) {
      // Normal aponta para DENTRO da pista: lado direito da tangente (−tz, tx).
      out.x = -tz; out.y = tx;
      pos.x = cx + tz * lim;
      pos.y = cz - tx * lim;
      return out;
    }
    if (lat < rim) {
      out.x = tz; out.y = -tx;
      pos.x = cx + tz * rim;
      pos.y = cz - tx * rim;
      return out;
    }
    return null;
  }
}

/**
 * SÍTIO-PILOTO (T01, escolhido por tools/viaduct/site-scan.ts — ver drivable-viaduct.md):
 * bifurcação na avenida z=560 no nó J0=(720, 560) (grau 4), saída fundindo na coletora
 * z=320 com jusante em J2=(1600, 320). Cruza a avenida N–S x=960 com 8,3 m de vão livre.
 * A saída pousa na faixa de FORA da coletora (z=309,65), junto à calçada, para a passarela emendar no passeio do solo.
 * Linha de centro: 873,1 m (S de 45° a R=250 m, diagonal de 132,3 m, saída de 348 m;
 * a rampa nasce 36 m depois da caixa do cruzamento para o veículo longo completar a curva;
 * rampas cosseno de 200 m, platô a 9,5 m — declividade máxima 7,46%).
 * Controle plano registrado: avenida z=240 de x=720 a 1680.
 */
export const PILOT_SPEC: ViaductSpec = {
  forkX: 770.0, forkZ: 549.65,
  dirX: 1, dirZ: 0,
  bendRadius: 250, bendAngle: Math.PI / 4, bendSign: 1,
  diagLen: 132.305, exitLen: 348.1,
  deckHeight: 9.5, rampLen: 200,
  laneW: 3.6, sidewalkW: 0, barrierW: 0.4,
  deckThickness: 1.2, taperLen: 40,
  leadIn: 70, apronH: 0, curbOffset: 3.45,
};

/** Junções/ruas do sítio-piloto (coords de mundo), para IA e instrumentação. */
export const PILOT_SITE = {
  J0: { i: 9, j: 7 },          // nó da bifurcação (720, 560)
  avenidaJ: 7,                 // linha z=560 da avenida A
  coletoraJ: 4,                // linha z=320 da coletora C
  J2: { i: 20, j: 4 },         // jusante da fusão (1600, 320)
  controle: { z: 240, x0: 720, x1: 1680 },
} as const;

let PILOT: Viaduct | null = null;

/** O viaduto-piloto (instância única, construída uma vez). */
export function pilotViaduct(): Viaduct {
  if (!PILOT) PILOT = new Viaduct(PILOT_SPEC);
  return PILOT;
}

/** Somente para testes: substitui a instância única. */
export function _setPilotForTests(v: Viaduct | null): void {
  PILOT = v;
}

/**
 * Ponto de mira para direção ao longo do viaduto: o ponto da faixa `lane`
 * `look` m à frente da estação `s`. Reuso do cálculo por raio de grid-nav fica
 * a cargo do chamador via `curvature` do suporte.
 */
export function viaductAim(v: Viaduct, s: number, lane: number, look: number, out: { x: number; z: number }, c: { x: number; y: number; z: number }, sup: ViaductSupport): { x: number; z: number } {
  v.centerAt(s + look, c);
  v.pointAt(s + look, sup);
  const lat = v.laneCenterAt(s + look, lane);
  out.x = c.x + sup.tz * lat;
  out.z = c.z - sup.tx * lat;
  return out;
}

/** Suporte de ator: solo (padrão) ou viaduto (com estação). */
export interface ActorSupport {
  kind: 'ground' | 'viaduct';
  /** Estação no viaduto (só quando kind = 'viaduct'). */
  s: number;
  /** Elevação resolvida da superfície. */
  y: number;
  /** Declive assinado na direção do rumo do ator. */
  grade: number;
  /** Curvatura assinada (1/m) da via no ponto de apoio. */
  curvature: number;
}

export const GROUND_SUPPORT: ActorSupport = { kind: 'ground', s: -1, y: 0, grade: 0, curvature: 0 };

/** Vão livre sob o tabuleiro (para o tráfego que passa por baixo). */
export function viaductClearance(spec: ViaductSpec): number {
  return spec.deckHeight - spec.deckThickness;
}

/** Vão livre mínimo exigido: o veículo jogável mais alto + margem de 1 m. */
export function viaductClearanceOk(spec: ViaductSpec, tallestVehicleH: number): boolean {
  return viaductClearance(spec) >= tallestVehicleH + 1.0;
}

/**
 * Resolve o suporte de um ator em (x, z) dado o suporte anterior (histerese):
 * quem está no viaduto continua nele enquanto estiver dentro do corredor; quem está
 * no solo só entra pelas extremidades conectadas (rampas no nível do solo), com rumo
 * compatível e no nível do solo — passar por baixo do tabuleiro nunca troca o apoio.
 */
export function resolveSupport(
  v: Viaduct,
  x: number,
  z: number,
  prev: ActorSupport,
  scratch: ViaductSupport,
  headingX: number = 1,
  headingZ: number = 0,
): ActorSupport {
  if (prev.kind === 'viaduct') {
    const got = v.supportAt(x, z, scratch, prev.s);
    if (got) {
      const dir = headingX * scratch.tx + headingZ * scratch.tz >= 0 ? 1 : -1;
      return { kind: 'viaduct', s: scratch.s, y: scratch.y, grade: scratch.grade * dir, curvature: scratch.curvature };
    }
    return { kind: 'ground', s: -1, y: 0, grade: 0, curvature: 0 };
  }
  const got = v.supportAt(x, z, scratch, -1);
  if (!got) return GROUND_SUPPORT;
  // Só entra pelo nível do solo: perto das pontas, baixo e alinhado com a
  // tangente (nunca contra o sentido da via: a via é mão única).
  if (scratch.s < CAPTURE_S || scratch.y > 1.2 || scratch.lane < 0) return GROUND_SUPPORT;
  const align = headingX * scratch.tx + headingZ * scratch.tz;
  if (Math.abs(align) < ENTRY_COS) return GROUND_SUPPORT;
  return { kind: 'viaduct', s: scratch.s, y: scratch.y, grade: scratch.grade * Math.sign(align), curvature: scratch.curvature };
}
