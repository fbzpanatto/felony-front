import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, extrudeProfile, quadSamples, sideShape } from '../kit';
import { Dims } from './dims';
import { C, GLASS_TINT } from './palette';
import { BAR_THICK, CABIN_BEVEL, FRAME_W, GLASS_LIFT } from './constants';
import { rakedBox, rakedPlane } from './draw';

/** Silhueta da cabine: para-brisa, teto em curva e vidro traseiro. */
export function cabinProfile(d: Dims): Pt[] {
  const roofFront: Pt = [d.roofFrontZ, d.roof - 0.028];
  const roofRear: Pt = [d.roofRearZ, d.roof - 0.022];
  return [
    [d.windshieldZ, d.cabinBase],
    roofFront,
    ...quadSamples(roofFront, [d.roofPeakZ, d.roof + 0.020], roofRear, 10),
    [d.glassRearZ, d.cabinBase],
  ];
}

/** Ponto a `at` de distância de `from`, caminhando na direção de `to`. */
function alongRake(from: Pt, to: Pt, at: number): Pt {
  const dz = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dz, dy) || 1;
  return [from[0] + (dz / len) * at, from[1] + (dy / len) * at];
}

/** Barra entre dois pontos do plano lateral: moldura dos vidros. */
export function edgeBar(bin: PartBin, side: number, x: number, a: Pt, b: Pt, w: number, color: number, thick: number = BAR_THICK): void {
  const dz = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dz, dy);
  if (len < 1e-6) return;
  const theta = -Math.atan2(dy, dz);
  const geo = new THREE.BoxGeometry(thick, w, len)
    .rotateX(theta)
    .translate(side * x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
  bin.add(geo, color);
}

/**
 * Para-brisa e vidro traseiro são placas inclinadas sobre a face pintada da
 * cabine: primeiro uma placa preta mais larga (a moldura) e a lente por cima.
 */
function addRakedGlass(trim: PartBin, glass: PartBin, from: Pt, to: Pt, tint: number, width: number): void {
  const frameFrom = alongRake(from, to, -0.014);
  const frameTo = alongRake(to, from, -0.022);
  rakedBox(trim, C.frame, frameFrom, frameTo, width + 0.115, 0.030, 0.0);

  const paneFrom = alongRake(from, to, 0.055);
  const paneTo = alongRake(to, from, 0.065);
  rakedPlane(glass, tint, paneFrom, paneTo, width, 0.019);
}

function addSidePane(trim: PartBin, glass: PartBin, side: number, x: number, pane: readonly Pt[], tint: number): void {
  glass.add(sideShape(pane, side * x, side), tint);
  for (let i = 0; i < pane.length; i++) {
    edgeBar(trim, side, x + BAR_THICK / 2, pane[i], pane[(i + 1) % pane.length], FRAME_W, C.frame);
  }
}

/** Vidro da porta e a pequena janela traseira, separados pela coluna B. */
export function sidePaneOutlines(d: Dims): Pt[][] {
  const top = d.roof - 0.105;
  const low = d.belt + 0.020;
  const door: Pt[] = [
    [d.windshieldZ - 0.120, low],
    [d.roofFrontZ + 0.045, top],
    [-0.330, top + 0.004],
    [-0.378, low],
  ];
  const quarter: Pt[] = [
    [-0.470, low],
    [-0.494, top + 0.002],
    [d.roofRearZ + 0.020, top - 0.002],
    [d.glassRearZ + 0.210, low],
  ];
  return [door, quarter];
}

export function addCabin(body: PartBin, trim: PartBin, glass: PartBin, d: Dims): void {
  body.add(extrudeProfile(cabinProfile(d), 2 * d.cabinX, CABIN_BEVEL), C.paint);

  const pillarWidth = 2 * (d.cabinX - CABIN_BEVEL);
  addRakedGlass(trim, glass, [d.windshieldZ, d.cabinBase], [d.roofFrontZ, d.roof - 0.028], GLASS_TINT.screen, pillarWidth - 0.330);
  addRakedGlass(trim, glass, [d.glassRearZ, d.cabinBase], [d.roofRearZ, d.roof - 0.024], GLASS_TINT.rear, pillarWidth - 0.430);

  const [door, quarter] = sidePaneOutlines(d);
  const capX = d.cabinX + GLASS_LIFT;
  for (const side of SIDES) {
    addSidePane(trim, glass, side, capX, door, GLASS_TINT.side);
    addSidePane(trim, glass, side, capX, quarter, GLASS_TINT.quarter);
  }
}
