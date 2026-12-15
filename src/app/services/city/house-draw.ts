import { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { LAYER } from './geometry';
import { Lot } from './lot';
import { GROUND, MIN_PAINT, WALK_CLEAR, BODY_INSET, GARAGE_H, PILLAR, FENCE_SPEC, IRON_BAR_STEP, S_BUSH, S_FENCE, DECK_TEX_M, frameRect, put, clearOf, clipSpan, type Span, type Frame, type Roll, type Fence } from './house-shared';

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
