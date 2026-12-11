import * as THREE from 'three';
import { PartBin } from '../kit';
import { C, loftMaterials } from '../loft/materials';

const RIM_SHARE = 0.80;
const DISC_SEGMENTS = 48;
const WINDOWS = 6;
const WINDOW_IN = 0.235;
const WINDOW_OUT = 0.445;
const WINDOW_HALF_IN = 0.20;
const WINDOW_HALF_OUT = 0.25;
const FACE_OUT = 0.50;
const FACE_IN = 0.14;
const FACE_X = 0.432;
const FACE_DEPTH = 0.07;
const LUGS = 4;
const LUG_RING = 0.105;

function discRing(profile: readonly (readonly [number, number])[], side: number): THREE.BufferGeometry {
  const points = profile.map(([r, x]) => new THREE.Vector2(r, x));
  const geo = new THREE.LatheGeometry(points, DISC_SEGMENTS).rotateZ(Math.PI / 2);
  return side > 0 ? geo.rotateY(Math.PI) : geo;
}

function polar(r: number, a: number): THREE.Vector2 {
  return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
}

/** Face lisa da roda com janelas trapezoidais vazadas: atrás delas aparece o tambor escuro. */
function windowedFace(side: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, FACE_OUT, 0, Math.PI * 2, false);
  const hub = new THREE.Path();
  hub.absarc(0, 0, FACE_IN, 0, Math.PI * 2, true);
  shape.holes.push(hub);
  for (let i = 0; i < WINDOWS; i++) {
    const a = (i / WINDOWS) * Math.PI * 2;
    const hole = new THREE.Path();
    const corners = [
      polar(WINDOW_IN, a - WINDOW_HALF_IN),
      polar(WINDOW_IN, a + WINDOW_HALF_IN),
      polar(WINDOW_OUT, a + WINDOW_HALF_OUT),
      polar(WINDOW_OUT, a - WINDOW_HALF_OUT),
    ];
    hole.moveTo(corners[0].x, corners[0].y);
    for (const p of corners.slice(1)) hole.lineTo(p.x, p.y);
    hole.closePath();
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: FACE_DEPTH, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelOffset: -0.008, bevelSegments: 1, curveSegments: 16 });
  return geo.translate(0, 0, -FACE_DEPTH).rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2).translate(side * FACE_X, 0, 0);
}

/** Roda fundida de janelas: aba polida, face plana com seis janelas, cubo com quatro porcas e tampa lisa. */
function addSlotWheel(bin: PartBin, side: number): void {
  bin.add(windowedFace(side), C.spoke);
  bin.add(discRing([[0.585, 0.468], [0.565, 0.452], [0.530, FACE_X + 0.004], [FACE_OUT - 0.004, FACE_X + 0.002]], side), C.rim);
  bin.add(discRing([[FACE_IN + 0.004, FACE_X + 0.002], [0.13, 0.452], [0.10, 0.470], [0.07, 0.478], [0.0, 0.482]], side), C.hub);
  bin.add(discRing([[0.066, 0.482], [0.060, 0.490], [0.030, 0.496], [0.0, 0.497]], side), C.spoke);
  for (let i = 0; i < LUGS; i++) {
    const a = ((i + 0.5) / LUGS) * Math.PI * 2;
    bin.add(new THREE.CylinderGeometry(0.018, 0.022, 0.03, 8).rotateZ(Math.PI / 2).translate(side * 0.476, Math.cos(a) * LUG_RING, Math.sin(a) * LUG_RING), C.lug);
  }
}

export const ESPRIT_MATERIALS = loftMaterials('esprit', { roughness: 0.38, metalness: 0.34, rimColor: C.rim, rimShare: RIM_SHARE }, addSlotWheel);
