import * as THREE from 'three';
import { Pt3, StylizedRigSpec } from '../types';
import { dropDegenerate, loftSurface, orientLoft } from '../kit';

export const UNDERGLOW_NAME = 'underglow';

const GLOW_Y = 0.035;
const PERIMETER = 48;
const POWER = 4;
export type GlowRings = readonly (readonly [number, number])[];

const RINGS: GlowRings = [[0, 0.42], [0.96, 0.42], [1.03, 0.28], [1.17, 0]];

/** Neon sob o carro: mancha aditiva que some em preto na borda, sem precisar de textura. */
export function underglowGeometry(spec: StylizedRigSpec, color: number, rings: GlowRings = RINGS): THREE.BufferGeometry {
  const rows: Pt3[][] = rings.map(([scale]) => Array.from({ length: PERIMETER + 1 }, (_, i): Pt3 => {
    const a = (i / PERIMETER) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / POWER) * spec.wid * 0.5;
    const z = Math.sign(s) * Math.pow(Math.abs(s), 2 / POWER) * spec.len * 0.48;
    return [x * scale, GLOW_Y, z * scale];
  }));
  const geo = orientLoft(loftSurface(rows), [0, 1, 0], 1);
  const tint = new THREE.Color(color);
  const colors = new Float32Array(rings.length * (PERIMETER + 1) * 3);
  rings.forEach(([, power], ring) => {
    for (let i = 0; i <= PERIMETER; i++) {
      const at = (ring * (PERIMETER + 1) + i) * 3;
      colors[at] = tint.r * power;
      colors[at + 1] = tint.g * power;
      colors[at + 2] = tint.b * power;
    }
  });
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return dropDegenerate(geo.toNonIndexed());
}
