import { Pt, StylizedWheelSlot } from './types';
import { PartBin, archOutline, bezierArchProfiles, extrudeProfile, sideShape } from './kit';

/**
 * Parâmetros de caixa de roda genéricos, derivados da bitola dos pneus e da
 * velocidade máxima de esterço. Ônibus e caminhão têm as suas próprias versões
 * (com folgas próprias de veículo pesado); os carros de passeio compartilham
 * este módulo.
 */
export interface WheelArchStyle {
  /** raio longitudinal mínimo, em múltiplos do raio do pneu */
  rxFactor: number;
  /** raio vertical mínimo, em múltiplos do raio do pneu */
  ryFactor: number;
  /** espessura da aba do para-lama no topo do arco */
  crownLip: number;
  /** espessura da aba nas laterais do arco */
  lipBottom: number;
  /** quanto a abertura recua para dentro do arco */
  holeInset: number;
  /** largura (em x) da aba do para-lama */
  rimWidth: number;
  rimBevel: number;
  /** recuo do revestimento interno da caixa de roda */
  linerInset: number;
  linerThick: number;
  /** folga entre o revestimento e a parede interna do veículo */
  wallGap: number;
  /** folga entre o pneu e o arco */
  clearance: number;
  /** quanto o pneu entra para dentro da carroceria */
  tuck: number;
  steerMax: number;
  divisions: number;
}

export interface WheelArch {
  side: 1 | -1;
  slot: StylizedWheelSlot;
  z: number;
  cy: number;
  rx: number;
  ry: number;
  crownY: number;
  /** paredes internas da carroceria que delimitam a caixa de roda */
  innerWallX: number;
  /** contorno da abertura recortada na lateral da carroceria */
  outline: Pt[];
}

interface WheelExtent {
  zExtent: number;
  xInner: number;
}

function wheelExtent(slot: StylizedWheelSlot, style: WheelArchStyle): WheelExtent {
  const steer = slot.front ? style.steerMax : 0;
  const half = slot.w / 2;
  return {
    zExtent: slot.r * Math.cos(steer) + half * Math.sin(steer),
    xInner: half * Math.cos(steer) + slot.r * Math.sin(steer),
  };
}

export function archRadiusZ(slot: StylizedWheelSlot, style: WheelArchStyle): number {
  return Math.max(
    style.rxFactor * slot.r,
    wheelExtent(slot, style).zExtent + style.clearance + style.linerInset + style.linerThick,
  );
}

export function archRadiusY(slot: StylizedWheelSlot, style: WheelArchStyle): number {
  return Math.max(
    style.ryFactor * slot.r,
    slot.r + style.clearance + style.linerInset + style.linerThick,
  );
}

export function wheelCenterX(slot: StylizedWheelSlot, style: WheelArchStyle): number {
  return Math.abs(slot.x) - style.tuck;
}

export function innerWallXFor(
  side: number,
  slots: readonly StylizedWheelSlot[],
  style: WheelArchStyle,
): number {
  const walls = slots
    .filter((slot) => (slot.x < 0 ? -1 : 1) === side)
    .map((slot) => wheelCenterX(slot, style) - wheelExtent(slot, style).xInner - style.clearance - style.wallGap);
  return Math.min(...walls);
}

export function wheelArches(
  slots: readonly StylizedWheelSlot[],
  bottomY: number,
  style: WheelArchStyle,
): WheelArch[] {
  const walls: Record<number, number> = {
    1: innerWallXFor(1, slots, style),
    [-1]: innerWallXFor(-1, slots, style),
  };
  return slots.map((slot): WheelArch => {
    const side: 1 | -1 = slot.x < 0 ? -1 : 1;
    const rx = archRadiusZ(slot, style);
    const ry = archRadiusY(slot, style);
    return {
      side,
      slot,
      z: slot.z,
      cy: slot.y,
      rx,
      ry,
      crownY: slot.y + ry,
      innerWallX: walls[side],
      outline: archOutline(slot.z, slot.y, rx, ry, style.holeInset, bottomY, style.divisions),
    };
  });
}

/** Contorno da abertura recuada `inset` para dentro do arco (linha do revestimento). */
export function archOutlineInset(arch: WheelArch, inset: number, bottomY: number, style: WheelArchStyle): Pt[] {
  return archOutline(arch.z, arch.cy, arch.rx + inset, arch.ry + inset, style.holeInset, bottomY, style.divisions);
}

export function archesForSide(arches: readonly WheelArch[], side: number): WheelArch[] {
  return arches.filter((arch) => arch.side === side).sort((a, b) => a.z - b.z);
}

/**
 * Desenha o para-lama (aba externa) e o revestimento escuro da caixa de roda de
 * cada arco. A parede interna da carroceria (`wallX`) fecha a caixa.
 */
export function addWheelArches(
  body: PartBin,
  trim: PartBin,
  arches: readonly WheelArch[],
  style: WheelArchStyle,
  bottomY: number,
  outerX: number,
  wallX: number,
  paint: number,
  dark: number,
): void {
  for (const arch of arches) {
    const { rim } = bezierArchProfiles({
      z: arch.z,
      cy: arch.cy,
      rx: arch.rx,
      ry: arch.ry,
      lipCrown: style.crownLip,
      lipBottom: style.lipBottom,
      bottomY,
      holeInset: style.holeInset,
      divisions: style.divisions,
    });
    body.add(
      extrudeProfile(rim, style.rimWidth, style.rimBevel).translate(arch.side * (outerX - style.rimWidth / 2), 0, 0),
      paint,
    );

  }
  addWheelLiners(trim, arches, style, bottomY, outerX, wallX, dark);
}

/** Revestimento escuro da caixa de roda e a parede interna que a fecha. */
export function addWheelLiners(
  trim: PartBin,
  arches: readonly WheelArch[],
  style: WheelArchStyle,
  bottomY: number,
  outerX: number,
  wallX: number,
  dark: number,
): void {
  for (const arch of arches) {
    const inner = archOutlineInset(arch, style.linerInset, bottomY, style);
    const outer = archOutlineInset(arch, style.linerInset + style.linerThick, bottomY, style);
    const ring: Pt[] = [...inner, ...outer.slice().reverse()];
    // o revestimento termina dentro da aba do para-lama: encostar na face
    // externa faria as duas peças brigarem pelo mesmo plano (z-fighting).
    const depth = Math.max(0.01, outerX - style.rimWidth + 0.002 - wallX);
    trim.add(
      extrudeProfile(ring, depth, 0).translate(arch.side * (wallX + depth / 2), 0, 0),
      dark,
    );
    trim.add(sideShape(inner, arch.side * wallX, arch.side), dark);
  }
}

/**
 * Insere os recortes dos arcos no contorno lateral, caminhando pela aresta
 * inferior de trás para a frente — mesma técnica do ônibus e do caminhão.
 */
export function cutArches(profile: readonly Pt[], arches: readonly WheelArch[]): Pt[] {
  const notches = archesForSide(arches, 1).flatMap((arch) => arch.outline);
  return notches.length === 0 ? [...profile] : [profile[0], ...notches, ...profile.slice(1)];
}
