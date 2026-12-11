import { Pt, Pt3, SIDES, StylizedWheelSlot } from '../types';
import { PartBin, addChamfer, archOutline, extrudeProfile } from '../kit';
import { Dims, bodyHalfAt } from './dims';
import { C } from './materials';
import {
  ARCH_DIVISIONS,
  ARCH_HOLE_FLARE,
  ARCH_LIP,
  ARCH_LIP_GAP,
  CABIN_BEVEL,
  LINER_INSET,
} from './constants';
import { archRx, archRy, cabinProfile, shellProfile, sideGlassProfile, tubProfile } from './profile';
import { flatCap, plate, sweptProfile } from './swept';

/** Corpo: perfil varrido com largura variável (planta do carro) + poços escuros. */
export function addBody(body: PartBin, trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const profile = shellProfile(d, slots);
  const swept = sweptProfile(profile.points, {
    halfAt: (z) => bodyHalfAt(d, z),
    edgeKind: (edge) => profile.kinds[edge],
    crown: 0.02,
    crownMinY: 0.8,
  });
  body.add(swept.paint, C.paint);
  trim.add(swept.dark, C.arch);
}

/** Aba do para-lama (peça pintada com espessura) + parede escura da caixa. */
export function addArches(body: PartBin, trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  for (const slot of slots) {
    const rx = archRx(slot);
    const ry = archRy(slot);
    const outer = archOutline(slot.z, slot.y, rx + ARCH_LIP, ry + ARCH_LIP, ARCH_HOLE_FLARE, d.bottom, ARCH_DIVISIONS);
    const inner = archOutline(slot.z, slot.y, rx, ry, 0, d.bottom, ARCH_DIVISIONS);
    const ring: Pt[] = [...outer, ...[...inner].reverse()];
    const rim = extrudeProfile(ring, ARCH_LIP, 0.012, 1);
    const wall = archOutline(slot.z, slot.y, rx + LINER_INSET, ry + LINER_INSET, 0, d.bottom, ARCH_DIVISIONS);
    const surface = bodyHalfAt(d, slot.z);

    for (const side of SIDES) {
      body.add(
        rim.clone().translate(side * (surface - ARCH_LIP_GAP + ARCH_LIP / 2), 0, 0),
        C.paint,
      );
      trim.add(flatCap(wall, () => d.wallX, side), C.arch);
    }
    rim.dispose();
  }
}

/** Cabine: volume pintado + vidro lateral encostado + parabrisa e vigia. */
export function addCabin(body: PartBin, glass: PartBin, trim: PartBin, d: Dims): void {
  body.add(extrudeProfile(cabinProfile(d), 2 * d.cabinHalf, CABIN_BEVEL, 2), C.paint);

  // a tampa lateral do extrude fica em x = cabinHalf e o contorno dela recua
  // CABIN_BEVEL; o vidro encosta 4 mm à frente dessa tampa.
  const glassX = d.cabinHalf + 0.012;
  const side = sideGlassProfile(d);
  for (const s of SIDES) glass.add(flatCap(side, () => glassX, s), C.glassSide);

  const inner = d.cabinHalf - CABIN_BEVEL - 0.012;
  glass.add(
    plate(paneCorners([d.cowlZ, d.cowlY + 0.012], [d.roofFrontZ, d.roof], inner, 0.016), 0.016),
    C.glassScreen,
  );
  glass.add(
    plate(paneCorners([d.roofRearZ, d.roof], [d.glassRearZ, d.deckY + 0.012], inner - 0.02, 0.016), 0.016),
    C.glassRear,
  );

  // friso da cintura: fecha o degrau entre corpo e cabine, só no vão das portas
  const beltZ0 = d.glassRearZ + 0.16;
  const beltZ1 = d.cowlZ - 0.24;
  for (const s of SIDES) {
    addChamfer(trim, C.trim, [s * (d.cabinHalf + 0.002), d.belt + 0.018, (beltZ0 + beltZ1) / 2], [0.018, 0.024, beltZ1 - beltZ0], 0.006);
  }
}

/** Saias laterais entre as caixas de roda. */
export function addSkirt(body: PartBin, trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const front = slots.find((s) => s.front && s.x > 0);
  const rear = slots.find((s) => !s.front && s.x > 0);
  const z1 = front ? front.z - archRx(front) + 0.01 : 1.1;
  const z0 = rear ? rear.z + archRx(rear) - 0.01 : -1.1;
  const mid = (z0 + z1) / 2;
  const len = Math.max(0.2, z1 - z0);
  const x = Math.min(bodyHalfAt(d, z0), bodyHalfAt(d, z1)) - 0.01;
  for (const side of SIDES) {
    addChamfer(body, C.paint, [side * x, d.bottom + 0.062, mid], [0.04, 0.095, len], 0.022);
    addChamfer(trim, C.skirt, [side * (x + 0.004), d.bottom + 0.012, mid], [0.03, 0.036, len - 0.04], 0.012);
  }
}

/** Cantos de uma placa inclinada entre dois pontos do perfil (parabrisa/vigia). */
export function paneCorners(from: Pt, to: Pt, halfWidth: number, offset: number): Pt3[] {
  const dz = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dz, dy) || 1;
  const nz = (dy / len) * offset;
  const ny = (-dz / len) * offset;
  return [
    [-halfWidth, from[1] + ny, from[0] + nz],
    [halfWidth, from[1] + ny, from[0] + nz],
    [halfWidth, to[1] + ny, to[0] + nz],
    [-halfWidth, to[1] + ny, to[0] + nz],
  ];
}

export { tubProfile };
