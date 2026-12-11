import * as THREE from 'three';
import { Pt, Pt3, SIDES } from '../types';
import { PartBin, conformPatch, loftSurface, orientLoft } from '../kit';
import { addWheelLiners } from '../arches';
import { C } from './materials';
import { offsetOutline } from './patches';
import { Hull, faceZ, hullRow, hullRowNormals, hullTop, hullX, lowerEdge, stationsFor } from './hull';

const BODY_CENTER = [0, 0.55, 0] as const;
const CAP_ROWS = 18;
const CAP_COLS = 24;
const CAP_OVERLAP = 0.006;
const WELL_MARGIN = 0.02;
const ARCH_LIP_DEPTH = 0.012;
const NORMAL_STEP = 0.012;
const MIN_FACE_NORMAL = 0.3;

/** Casco único: seções em superelipse ao longo do carro, com a borda inferior contornando os arcos. */
export function addHullSkin(body: PartBin, h: Hull): void {
  const stations = stationsFor(h);
  const rows = stations.map((z) => hullRow(h, z));
  const skin = orientLoft(loftSurface(rows), BODY_CENTER, -1);
  const normals = skin.getAttribute('normal');
  stations.flatMap((z) => hullRowNormals(h, z)).forEach((n, i) => normals.setXYZ(i, n[0], n[1], n[2]));
  body.add(skin, C.paint);
  for (const dir of SIDES) {
    const end = dir > 0 ? rows[rows.length - 1] : rows[0];
    const outline = offsetOutline(end.map(([x, y]): Pt => [y, x]), CAP_OVERLAP);
    const cap = orientLoft(conformPatch(outline, (y, x) => [x, y, faceZ(h, dir, x, y)], CAP_ROWS, CAP_COLS), BODY_CENTER, -1);
    applyFaceNormals(h, cap, dir, 0, cap.getAttribute('position').count);
    body.add(cap, C.paint);
  }
}

/** Normais pelo gradiente da face: a pele e a tampa compartilham a mesma derivada, então a emenda some. */
function applyFaceNormals(h: Hull, geo: THREE.BufferGeometry, dir: number, start: number, count: number): void {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = start; i < start + count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const dzdx = (faceZ(h, dir, x + NORMAL_STEP, y) - faceZ(h, dir, x - NORMAL_STEP, y)) / (2 * NORMAL_STEP);
    const dzdy = (faceZ(h, dir, x, y + NORMAL_STEP) - faceZ(h, dir, x, y - NORMAL_STEP)) / (2 * NORMAL_STEP);
    n.set(-dzdx * dir, -dzdy * dir, 1).normalize();
    n.z *= dir;
    if (Math.abs(n.z) > MIN_FACE_NORMAL) nor.setXYZ(i, n.x, n.y, n.z);
  }
}

/** Aba enrolada da boca do para-lama: dobra a borda da pele para dentro. */
export function addArchLips(body: PartBin, trim: PartBin, h: Hull, lipColor: number = C.paint): void {
  const style = h.shape.archStyle;
  const wallX = Math.min(...h.arches.map((arch) => arch.innerWallX));
  addWheelLiners(trim, h.arches, style, h.shape.rockerY, h.shape.linerX + style.rimWidth, wallX, C.arch);
  for (const arch of h.arches) {
    const rows: Pt3[][] = arch.outline.map(([z, y]) => {
      const x = hullX(h, z, y);
      return [[arch.side * x, y, z], [arch.side * (h.shape.linerX - WELL_MARGIN), y + ARCH_LIP_DEPTH, z]];
    });
    body.add(orientLoft(loftSurface(rows), [arch.side * arch.slot.x, arch.cy, arch.z], 1), lipColor);
  }
}

/** Assoalho escuro: fecha a pele por baixo, recuando para dentro das caixas de roda. */
export function addUnderbody(trim: PartBin, h: Hull): void {
  const style = h.shape.archStyle;
  const floor = h.shape.rockerY;
  const wallX = Math.min(...h.arches.map((arch) => arch.innerWallX));
  const rows = stationsFor(h).map((z): Pt3[] => {
    const inArch = h.arches.some((arch) => Math.abs(z - arch.z) <= arch.rx + style.holeInset);
    const edge = inArch ? wallX : hullX(h, z, lowerEdge(h, z));
    return [[-edge, floor, z], [0, floor, z], [edge, floor, z]];
  });
  trim.add(orientLoft(loftSurface(rows), [0, 0, 0], 1), C.skirt);
}

export function onTop(h: Hull, lift: number): (z: number, x: number) => Pt3 {
  return (z, x) => [x, hullTop(h, z, x) + lift, z];
}

/** Lateral do carro: `side` escolhe o lado e `lift` afasta a peça da pele. */
export function onSide(h: Hull, side: number, lift: number): (z: number, y: number) => Pt3 {
  return (z, y) => [side * (hullX(h, z, y) + lift), y, z];
}

function sillSpan(h: Hull): Pt {
  const hole = h.shape.archStyle.holeInset;
  const left = h.arches.filter((arch) => arch.side === 1).sort((a, b) => a.z - b.z);
  return [left[0].z + left[0].rx + hole * 0.5, left[1].z - left[1].rx - hole * 0.5];
}

/** Faixa plana entre as caixas de roda, encostada nos arcos. */
export function addSideBand(bin: PartBin, color: number, h: Hull, y0: number, y1: number, lift: number): void {
  const [z0, z1] = sillSpan(h);
  for (const side of SIDES) {
    bin.add(orientLoft(conformPatch([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], onSide(h, side, lift), 14, 3), [0, y0, 0], -1), color);
  }
}

/** Saia com volume: a seção incha no meio, como uma peça aplicada sobre a soleira. */
export function addSill(bin: PartBin, color: number, h: Hull, y0: number, y1: number, bulge: number): void {
  const [z0, z1] = sillSpan(h);
  for (const side of SIDES) {
    const map = (z: number, y: number): Pt3 => {
      const t = Math.sin((Math.PI * (y - y0)) / (y1 - y0));
      return onSide(h, side, 0.002 + bulge * t)(z, y);
    };
    bin.add(orientLoft(conformPatch([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], map, 14, 6), [0, y0, 0], -1), color);
  }
}

/** Dois tons: pinta de `color` tudo abaixo da altura `y`, com a linha presa às colunas da lateral. */
export function paintBelow(geo: THREE.BufferGeometry, y: number, color: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const tint = new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < y) col.setXYZ(i, tint.r, tint.g, tint.b);
  }
  return geo;
}
