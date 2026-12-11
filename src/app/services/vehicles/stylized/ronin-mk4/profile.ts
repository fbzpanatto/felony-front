import { Pt, StylizedWheelSlot } from '../types';
import { archOutline, cubicSamples } from '../kit';
import { Dims } from './dims';
import { ARCH_DIVISIONS, ARCH_HOLE_FLARE, ARCH_LIP, ARCH_RX, ARCH_RY } from './constants';
import { EdgeKind } from './swept';

export interface Profile {
  points: Pt[];
  kinds: EdgeKind[];
}

export function archRx(slot: StylizedWheelSlot): number {
  return ARCH_RX * slot.r;
}

export function archRy(slot: StylizedWheelSlot): number {
  return ARCH_RY * slot.r;
}

/**
 * Silhueta lateral do corpo (vista de +X), anti-horária:
 * base traseira → base dianteira → sobe a frente → capô → cintura → tampa → traseira.
 * O topo entre a cinta e a tampa é a cintura em 0.735 H, onde assenta a cabine.
 */
export function tubProfile(d: Dims): Pt[] {
  const bottom = d.bottom;
  const f = d.half;
  const nose = d.noseTop;

  return [
    [-(f - 0.06), bottom],
    [f - 0.10, bottom],
    [f - 0.032, bottom + 0.062],
    [f - 0.012, bottom + 0.19],
    [f - 0.02, bottom + 0.34],
    [f - 0.05, bottom + 0.46],
    [f - 0.115, nose - 0.07],
    [f - 0.2, nose],
    [f - 0.55, nose + 0.051],
    [f - 0.95, nose + 0.106],
    [f - 1.33, nose + 0.148],
    [d.cowlZ, d.cowlY],
    [0.23, d.cowlY + 0.028],
    [-0.52, d.belt - 0.008],
    [-1.22, d.belt + 0.001],
    [-1.84, d.belt + 0.007],
    [-2.16, d.deckY],
    [-(f - 0.06), d.deckY - 0.02],
    [-(f - 0.02), d.deckY - 0.095],
    [-(f - 0.025), 0.58],
    [-(f - 0.04), 0.38],
    [-(f - 0.09), 0.255],
    [-(f - 0.17), bottom],
  ];
}

/** Perfil do corpo com os recortes das caixas de roda inseridos na base. */
export function shellProfile(d: Dims, slots: readonly StylizedWheelSlot[]): Profile {
  const base = tubProfile(d);
  const arches = slots
    .filter((slot) => slot.x > 0)
    .sort((a, b) => a.z - b.z);

  const points: Pt[] = [base[0]];
  const kinds: EdgeKind[] = ['paint'];
  for (const slot of arches) {
    const outline = archOutline(
      slot.z,
      slot.y,
      archRx(slot),
      archRy(slot),
      ARCH_HOLE_FLARE,
      d.bottom,
      ARCH_DIVISIONS,
    );
    outline.forEach((point, i) => {
      points.push(point);
      // as arestas dentro do arco são o túnel escuro da caixa de roda
      kinds.push(i < outline.length - 1 ? 'dark' : 'paint');
    });
  }
  for (const point of base.slice(1)) {
    points.push(point);
    kinds.push('paint');
  }
  return { points, kinds };
}

/**
 * Cabine: parabrisa, teto abaulado e vigia traseiro, com a base mergulhada na
 * cintura para não aparecer emenda. A cintura alta deixa só 0.31 de vidro.
 */
export function cabinProfile(d: Dims): Pt[] {
  const roof = d.roof;
  const rise = roof - d.cowlY;
  return [
    [d.cabinFrontZ, d.cabinBase],
    [d.cowlZ, d.cowlY + 0.01],
    ...cubicSamples(
      [d.cowlZ, d.cowlY + 0.01],
      [d.cowlZ * 0.62, d.cowlY + rise * 0.3],
      [d.roofFrontZ + 0.2, d.cowlY + rise * 0.78],
      [d.roofFrontZ, roof],
      4,
    ),
    ...cubicSamples([d.roofFrontZ, roof], [-0.2, roof + 0.016], [-0.58, roof + 0.016], [d.roofRearZ, roof], 4),
    ...cubicSamples(
      [d.roofRearZ, roof],
      [-1.08, roof - rise * 0.28],
      [-1.52, d.deckY + rise * 0.22],
      [d.glassRearZ, d.deckY + 0.012],
      5,
    ),
    [d.cabinRearZ, d.cabinBase],
  ];
}

/** Contorno do vidro lateral, recuado das arestas (deixa o caixilho pintado). */
export function sideGlassProfile(d: Dims): Pt[] {
  return [
    [d.cowlZ - 0.14, d.belt + 0.036],
    [d.roofFrontZ + 0.07, d.roof - 0.062],
    [d.roofRearZ + 0.08, d.roof - 0.06],
    [d.glassRearZ + 0.19, d.belt + 0.05],
  ];
}

/**
 * Z da face dianteira/traseira na altura `y` — as peças de detalhe (faróis,
 * grelha, lanternas) encostam na face real do corpo, que é inclinada.
 */
export function faceZ(profile: readonly Pt[], y: number, dir: 1 | -1): number {
  let z = dir > 0 ? -Infinity : Infinity;
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    const [z0, y0] = profile[j];
    const [z1, y1] = profile[i];
    if ((y0 - y) * (y1 - y) > 0 || Math.abs(y1 - y0) < 1e-9) continue;
    const hit = z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
    z = dir > 0 ? Math.max(z, hit) : Math.min(z, hit);
  }
  return Number.isFinite(z) ? z : 0;
}

/** Raio externo da aba do para-lama. */
export function lipRadius(slot: StylizedWheelSlot): Pt {
  return [archRx(slot) + ARCH_LIP, archRy(slot) + ARCH_LIP];
}
