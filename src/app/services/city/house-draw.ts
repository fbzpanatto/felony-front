import { HOUSE_DOOR_FRAC, HOUSE_TILE_COUNT } from '../graphics/facades';
import { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { countBays } from './facade-relief';
import { LAYER, Rect } from './geometry';
import { Lot } from './lot';
import type { HouseStyle, HouseKit } from './houses';
import { GROUND, FLOOR_M, OVERHANG, MIN_PAINT, WALK_CLEAR, BODY_INSET, SHELL_INSET, GARAGE_H, PILLAR, FENCE_SPEC, IRON_BAR_STEP, GABLE_RISE, S_FAMILY, S_BUSH, S_FENCE, ROOF_TEX_M, DECK_TEX_M, frameRect, put, clearOf, clipSpan, type Span, type Frame, type Roll, type RidgeAxis, type Fence } from './house-shared';

/**
 * Construção da casa: parede e janela saem de `facade-houses` (7 construções x 2 sementes),
 * nunca das famílias de prédio — é o que faz casa não parecer prédio pequeno.
 */
export function houseStyle(gfx: GraphicsService, roll: Roll): HouseStyle {
  const pick = Math.floor(roll(S_FAMILY) * HOUSE_TILE_COUNT) % HOUSE_TILE_COUNT;
  return { key: gfx.houseMat(pick), trim: gfx.houseTrim(pick) };
}

/**
 * Eixo da porta na mesma grade de baías da casca (`facadeShell`): a arte do térreo deixa a
 * metade direita da baía lisa (`HOUSE_DOOR_FRAC`), então a porta cai ali em vez de cobrir a
 * janela pintada.
 */
export function doorSpot(gfx: GraphicsService, style: HouseStyle, f: Rect, onZ: boolean, span: Span): number {
  const look = gfx.facadeLook(style.key);
  const face = (onZ ? f.sx : f.sz) * 0.94;
  const bays = countBays(face, look?.bayM ?? 3.2);
  const bw = face / bays;
  const start = (onZ ? f.x : f.z) - face / 2;
  const mid = (span.u0 + span.u1) / 2;
  let best = mid;
  let bestD = Infinity;
  for (let i = 0; i < bays; i++) {
    const u = start + bw * (i + HOUSE_DOOR_FRAC);
    if (u < span.u0 + 0.6 || u > span.u1 - 0.6) continue;
    const d = Math.abs(u - mid);
    if (d < bestD) { best = u; bestD = d; }
  }
  return best;
}

export function shellCost(gfx: GraphicsService, style: HouseStyle, w: number, d: number, floors: number): number {
  const look = gfx.facadeLook(style.key);
  if (!look) return 1;
  const nx = countBays(w * 0.94, look.bayM);
  const nz = countBays(d * 0.94, look.bayM);
  const ring = nx > 2 && nz > 2 ? nx * nz - (nx - 2) * (nz - 2) : nx * nz;
  return ring * Math.ceil(floors / Math.max(1, look.rows));
}

export function drawBody(bk: Buckets, kit: HouseKit, style: HouseStyle, f: Rect, floors: number): number {
  const h = GROUND + floors * FLOOR_M;
  bk.in(LAYER.construcao, () => {
    bk.box(style.trim, f.x, 0.25, f.z, f.sx, 0.5, f.sz);
    kit.shell(style, f, GROUND, h);
  });
  return h;
}

/**
 * Telhado de duas águas: as águas levam a textura de telha (UV em metros), as empenas
 * triangulares vão na cor do corpo, senão o oitão vira um pedaço de telhado em pé.
 *
 * `ridge` diz em que eixo do frame a CUMEEIRA corre: 'u' acompanha a fachada (era o único
 * caso: toda casa tinha cumeeira paralela à rua, e o quarteirão lia como um telhado só),
 * 'v' atravessa o corpo e a casa fica de oitão para a rua. A geometria local tem a cumeeira
 * no eixo X, então virar a cumeeira é girar 90° E trocar o par de escalas — nunca esticar:
 * a telha é métrica (ROOF_TEX_M) e o par `uv` é recomposto sobre o comprimento real da
 * cumeeira e da água, senão o tile entorta.
 */
export function gableRoof(
  bk: Buckets, gfx: GraphicsService, fr: Frame, key: string, trim: string, f: Rect,
  eaveY: number, rise: number, ridge: RidgeAxis,
): void {
  const sx = f.sx + 2 * OVERHANG, sz = f.sz + 2 * OVERHANG;
  // cumeeira no eixo X do mundo? ('u' é x quando o frame é onZ)
  const alongX = (ridge === 'u') === fr.onZ;
  const len = alongX ? sx : sz;                       // comprimento da cumeeira
  const span = alongX ? sz : sx;                      // vão da água (base do triângulo)
  const slope = Math.hypot(span / 2, rise);
  const m: [number, number] = [len / ROOF_TEX_M, slope / ROOF_TEX_M];
  bk.in(LAYER.construcao, () => {
    bk.geo(key, gfx.geo['gable'], f.x, eaveY + rise / 2, f.z, len, rise, span, alongX ? 0 : Math.PI / 2, m);
    bk.geo(trim, gfx.geo['gableEnd'], f.x, eaveY + rise / 2, f.z, len, rise, span, alongX ? 0 : Math.PI / 2);
  });
}

/** Altura da água quando a cumeeira corre no eixo dado: a inclinação segue o vão, não o lote. */
export function gableRise(f: Rect, onZ: boolean, ridge: RidgeAxis): number {
  const span = ((ridge === 'u') === onZ ? f.sz : f.sx) + 2 * OVERHANG;
  return Math.min(GABLE_RISE, span * 0.35);
}

/** Quatro águas: mesma silhueta do antigo cone de 45°, agora com UV de telha por água. */
export function hippedRoof(bk: Buckets, gfx: GraphicsService, key: string, f: Rect, eaveY: number, rise: number): void {
  const side = f.sx + 2 * OVERHANG;
  const slope = Math.hypot(side / 2, rise);
  bk.in(LAYER.construcao, () => {
    bk.geo(key, gfx.geo['hip'], f.x, eaveY + rise / 2, f.z, side, rise, side, 0, [side / ROOF_TEX_M, slope / ROOF_TEX_M]);
  });
}

/** Face real da parede: a casca é recuada `SHELL_INSET` da pegada do corpo. */
export function wallFace(depth: number): number {
  return depth * SHELL_INSET;
}

/** Porta de casa: batente na cor do arremate com a folha de madeira recuada. */
export function drawDoor(bk: Buckets, fr: Frame, trim: string, u: number, t0: number, depth: number): void {
  const tf = t0 + wallFace(depth);
  bk.in(LAYER.detalhe, () => {
    put(bk, fr, trim, u, GROUND + 1.13, tf + 0.02, 1.2, 2.26, 0.06);
    put(bk, fr, 'wood', u, GROUND + 1.05, tf - 0.02, 1.0, 2.1, 0.10);
  });
}

export function drawPorch(bk: Buckets, fr: Frame, trim: string, roofKey: string, u: number, t0: number, depth: number, floorY: number): void {
  // Alpendre estreito: a porta fica na metade direita da baía e o vão da janela é a 60% dela,
  // então um alpendre largo passaria na frente da janela pintada.
  const w = 1.7, d = 1.5;
  const tf = t0 + wallFace(depth);
  const slabTop = floorY + 0.04;
  const postH = 2.5;
  bk.in(LAYER.detalhe, () => {
    put(bk, fr, trim, u, (GROUND + slabTop) / 2, tf - d / 2 + 0.1, w, slabTop - GROUND, d);
    put(bk, fr, 'wood', u - (w / 2 - 0.15), slabTop + postH / 2, tf - d + 0.25, 0.14, postH, 0.14);
    put(bk, fr, 'wood', u + (w / 2 - 0.15), slabTop + postH / 2, tf - d + 0.25, 0.14, postH, 0.14);
    put(bk, fr, roofKey, u, slabTop + postH + 0.06, tf - (d + 0.1) / 2, w + 0.3, 0.12, d + 0.3);
  });
}

export function drawChimney(bk: Buckets, fr: Frame, u: number, t: number, baseY: number, topY: number): void {
  bk.in(LAYER.detalhe, () => {
    put(bk, fr, 'brick', u, (baseY + topY) / 2, t, 0.7, topY - baseY, 0.7);
    put(bk, fr, 'dark', u, topY + 0.05, t, 0.9, 0.1, 0.9);
  });
}

/**
 * Garagem: volume BAIXO da casa (cornija + laje impermeabilizada, não uma caixa preta) e
 * portão de metal na face real da parede, virado para a entrada de veículo.
 */
export function drawGarage(bk: Buckets, fr: Frame, lot: Lot, trim: string, span: Span, t0: number, t1: number): void {
  const f = lot.footprint(frameRect(fr, span.u0, span.u1, t0, t1), BODY_INSET);
  const deck = GROUND + GARAGE_H;
  bk.in(LAYER.construcao, () => {
    bk.box(trim, f.x, GROUND + GARAGE_H / 2, f.z, f.sx, GARAGE_H, f.sz);
    bk.box(trim, f.x, deck + 0.09, f.z, f.sx + 0.2, 0.18, f.sz + 0.2);
    const dw = f.sx + 0.06, dd = f.sz + 0.06;
    bk.box('roofDeck', f.x, deck + 0.23, f.z, dw, 0.12, dd, 0, false, [dw / DECK_TEX_M, dd / DECK_TEX_M]);
  });
  bk.in(LAYER.detalhe, () => {
    // a caixa da garagem não é casca: a face dela é a da pegada, recuada só os 2% do `footprint`
    const face = t0 + BODY_INSET * (t1 - t0);
    const cu = (span.u0 + span.u1) / 2;
    const doorW = (span.u1 - span.u0) * 0.72;
    const doorH = 2.2;
    put(bk, fr, 'dark', cu, GROUND + doorH / 2 + 0.06, face + 0.01, doorW + 0.24, doorH + 0.12, 0.06);
    put(bk, fr, 'metal', cu, GROUND + doorH / 2, face - 0.02, doorW, doorH, 0.10);
    // portão seccionado: as ripas dão escala e evitam o retângulo chapado
    for (let i = 1; i <= 4; i++) {
      put(bk, fr, 'dark', cu, GROUND + 0.12 + (doorH - 0.2) * (i / 5), face - 0.075, doorW - 0.08, 0.05, 0.03);
    }
  });
}

export function fenceKind(roll: Roll): Fence {
  const r = roll(S_FENCE);
  return r < 0.5 ? 'wall' : r < 0.72 ? 'iron' : 'open';
}

function fenceSpec(kind: Fence): { top: number; pillar: number } {
  return FENCE_SPEC[kind === 'iron' ? 'iron' : 'wall'];
}

export function drawFence(
  bk: Buckets, fr: Frame, plot: Span, gaps: readonly Span[], kind: Fence, roll: Roll, floorY: number, wall: number,
): void {
  if (kind === 'open') return;
  // trechos de cerca entre os vãos (portão de carro e passagem de pedestre)
  const spans: Span[] = [];
  let a = plot.u0;
  for (const g of gaps) {
    if (g.u0 > a) spans.push({ u0: a, u1: g.u0 });
    a = Math.max(a, g.u1);
  }
  if (plot.u1 > a) spans.push({ u0: a, u1: plot.u1 });
  bk.in(LAYER.detalhe, () => {
    for (const sp of spans) {
      for (const c of clipSpan(fr, sp.u0, sp.u1, WALK_CLEAR)) {
        const len = c.u1 - c.u0;
        if (len < MIN_PAINT) continue;
        const cu = (c.u0 + c.u1) / 2;
        if (kind === 'wall') {
          put(bk, fr, 'concrete', cu, GROUND + 0.275, wall, len, 0.55, 0.14);
        } else {
          // Gradil: base de alvenaria baixa + travessa superior + montantes esparsos. A chapa
          // cheia de 1,04 m que havia aqui não lia como grade: de longe virava um MURO PRETO
          // de 1,3 m e a casa parecia cercada de tapume. Topo vazado é o que define o gradil.
          const railY = GROUND + FENCE_SPEC.iron.top - 0.04;
          const baseTop = GROUND + 0.28;
          put(bk, fr, 'concrete', cu, GROUND + 0.14, wall, len, 0.28, 0.22);
          put(bk, fr, 'iron', cu, railY, wall, len, 0.07, 0.05);
          const barH = railY - 0.035 - baseTop;
          const bars = Math.max(2, Math.round(len / IRON_BAR_STEP));
          for (let i = 0; i <= bars; i++) {
            const bu = c.u0 + (i / bars) * len;
            put(bk, fr, 'iron', bu, baseTop + barH / 2, wall, 0.05, barH, 0.05);
          }
        }
      }
    }
  });
}

/**
 * Portão do muro: pilaretes em cada lado do vão (dão escala ao acesso) e, no vão do carro,
 * uma folha de metal — sem isso o acesso vira um buraco no muro.
 */
export function drawGate(bk: Buckets, fr: Frame, gap: Span, trim: string, gate: boolean, kind: Fence, wall: number): void {
  const spec = fenceSpec(kind);
  bk.in(LAYER.detalhe, () => {
    const cu = (gap.u0 + gap.u1) / 2;
    const w = gap.u1 - gap.u0;
    if (gate && w > 1.8) {
      // Portão vazado: duas travessas + montantes. Chapa cheia virava um painel preto na
      // frente da casa; vazado lê como portão e ainda deixa ver o jardim.
      const gw = w - PILLAR;
      const y0 = GROUND + 0.16, y1 = GROUND + Math.min(1.46, spec.top - 0.05);
      put(bk, fr, 'metal', cu, y0, wall, gw, 0.08, 0.07);
      put(bk, fr, 'metal', cu, y1, wall, gw, 0.08, 0.07);
      const bars = Math.max(3, Math.round(gw / 0.42));
      for (let i = 0; i <= bars; i++) {
        const bu = gap.u0 + PILLAR / 2 + (i / bars) * gw;
        put(bk, fr, 'metal', bu, (y0 + y1) / 2, wall, 0.06, y1 - y0, 0.06);
      }
    }
    for (const u of [gap.u0, gap.u1]) {
      put(bk, fr, trim, u, GROUND + spec.pillar / 2, wall, PILLAR, spec.pillar, 0.36);
      put(bk, fr, 'concrete', u, GROUND + spec.pillar + 0.05, wall, PILLAR + 0.1, 0.1, 0.44);
    }
  });
}

export function drawBushes(bk: Buckets, fr: Frame, roll: Roll, span: Span, t0: number, floorY: number): void {
  const t = t0 - 0.8;
  const v = fr.vFront - fr.dir * t;
  const count = 2;
  bk.in(LAYER.detalhe, () => {
    for (let i = 0; i < count; i++) {
      const u = i === 0 ? span.u0 + 0.7 : span.u1 - 0.7;
      const variant = Math.floor(roll(S_BUSH + i) * GraphicsService.BUSH_VARIANTS) % GraphicsService.BUSH_VARIANTS;
      const s = 0.9 + roll(S_BUSH + 7 + i) * 0.4;
      const ry = roll(S_BUSH + 3 + i) * Math.PI * 2;
      const r = 1.1 * s;
      if (!clearOf(fr, u - r, u + r, t - r, t + r, WALK_CLEAR)) continue;
      if (fr.onZ) bk.bush(variant, u, floorY, v, s, s, s, ry);
      else bk.bush(variant, v, floorY, u, s, s, s, ry);
    }
  });
}

export function paintYards(
  lot: Lot, bk: Buckets, fr: Frame, plot: Span, solid: Span, t0: number, t1: number,
  wall: number, drive: Span | null, path: Span | null,
): void {
  const strip = (key: string, c: string, u0: number, u1: number, a: number, b: number): void => {
    if (u1 - u0 < MIN_PAINT || b - a < MIN_PAINT) return;
    lot.paint(bk, key, frameRect(fr, u0, u1, a, b), c);
  };
  // O jardim fica ATRÁS do muro: a faixa entre o muro e a calçada é o recuo pavimentado do
  // lote (piso base). Com grama ali o muro deixa de ser limite e a grama "vaza" para o
  // passeio. A entrada de veículo e a passagem do portão, sim, cruzam o recuo E o jardim.
  //
  // Os acessos são RECORTADOS da grama, nunca pintados por cima: os quads de piso ficam a 4 mm
  // um do outro (`MARK_STEP`) e, à distância, o z-buffer não separa os dois — o caminho sumia
  // exatamente na borda do gramado e sobrava só o trecho sobre o recuo.
  // A linha do muro é do LOTE (perfil de recuo), não uma constante: `min` só protege o caso
  // de um perfil futuro encostar a face antes do muro (aí a grama começa na face).
  const yard0 = Math.min(wall, t0);
  const cuts = [drive, path].filter((s): s is Span => s !== null).sort((a, b) => a.u0 - b.u0);
  let cut = plot.u0;
  for (const c of cuts) {
    strip('grass', 'green', cut, Math.min(c.u0, plot.u1), yard0, t0);
    cut = Math.max(cut, c.u1);
  }
  strip('grass', 'green', cut, plot.u1, yard0, t0);
  for (const c of cuts) strip('sidewalk', 'paved', c.u0, c.u1, 0, t0);
  strip('grass', 'green', plot.u0, solid.u0, t0, t1);
  strip('grass', 'green', solid.u1, plot.u1, t0, t1);
  strip('grass', 'green', plot.u0, plot.u1, t1, fr.depth);
}
