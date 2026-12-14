import { withDistanceModel } from '../building-lod';
import * as THREE from 'three';
import { hash2 } from '../../../models/utils';
import { cached, block, merged, Faces } from './geometry';
import type { Vec } from './geometry';

const TANK_SIDES = 12;

const AC_LAYOUTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 0, 1.3]],
  [[-1.1, 0.1, 1.2], [1, -0.5, 1.5]],
  [[-0.5, -0.9, 1.1], [0.6, 0.8, 1.4]],
  [[-1.7, -0.5, 1.2], [0.1, 0.7, 1.5], [1.7, -0.4, 1.1]],
  [[-1.5, 0.8, 1.4], [0.2, -0.8, 1.2], [1.6, 0.6, 1.3]],
];

export const AC_REACH = 2.5;

export function acLayoutCount(room: number): number {
  return room >= 2 ? AC_LAYOUTS.length : 1;
}

export function acBodies(layout: number): THREE.BufferGeometry {
  return cached(`acBody-${layout}`, () => merged(AC_LAYOUTS[layout].map(([x, z, s]) => block(x, 0.4, z, s, 0.8, s))));
}

export function acFans(layout: number): THREE.BufferGeometry {
  return cached(`acFan-${layout}`, () => merged(AC_LAYOUTS[layout].map(([x, z, s]) =>
    new THREE.CylinderGeometry(s * 0.38, s * 0.38, 0.04, 10).translate(x, 0.82, z))));
}

export function fanDisc(): THREE.BufferGeometry {
  return cached('fan', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
}

export function tankGeo(): THREE.BufferGeometry {
  const full = cached('tank', () => {
    return merged([
      new THREE.CylinderGeometry(0.47, 0.49, 0.63, TANK_SIDES, 1, true).translate(0, 0.625, 0),
      new THREE.CircleGeometry(0.49, TANK_SIDES).rotateX(Math.PI / 2).translate(0, 0.31, 0),
      new THREE.CylinderGeometry(0.12, 0.5, 0.1, TANK_SIDES, 1, true).translate(0, 0.99, 0),
      new THREE.CylinderGeometry(0.13, 0.13, 0.04, 6).translate(0, 1.04, 0),
    ]);
  });
  return withDistanceModel(full, () => merged([
    new THREE.CylinderGeometry(0.47, 0.49, 0.63, 8, 1, true).translate(0, 0.625, 0),
    new THREE.CircleGeometry(0.49, 8).rotateX(Math.PI / 2).translate(0, 0.31, 0),
    new THREE.CylinderGeometry(0.12, 0.5, 0.1, 8).translate(0, 0.99, 0),
  ]), true);
}

export function tankFittings(): THREE.BufferGeometry {
  return cached('tankFittings', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const y of [0.34, 0.91]) parts.push(new THREE.CylinderGeometry(0.5, 0.5, 0.028, TANK_SIDES, 1, true).translate(0, y, 0));
    for (const x of [-0.32, 0.32]) {
      parts.push(block(x, 0.28, 0, 0.12, 0.08, 0.8));
      for (const z of [-0.32, 0.32]) parts.push(block(x, 0.12, z, 0.08, 0.24, 0.08));
    }
    parts.push(new THREE.CylinderGeometry(0.024, 0.024, 0.71, 6, 1, true).translate(0.53, 0.355, 0));
    parts.push(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 6, 1, true).rotateZ(Math.PI / 2).translate(0.48, 0.71, 0));
    return merged(parts);
  });
}

export function solarGeo(): THREE.BufferGeometry {
  return cached('solar', () => merged([
    ...[0, 1, 2].map((i) => block(0, 0, -0.34 + i * 0.34, 1, 0.08, 0.3).rotateX(-0.4).translate(0, 0.5, (i - 1) * 0.02)),
    ...[-0.42, 0.42].map((x) => block(x, 0.28, 0, 0.05, 0.56, 0.05)),
  ]));
}

export function planterRow(n: number, plants: boolean): THREE.BufferGeometry {
  return cached(`planters-${n}-${plants ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.5;
      if (!plants) parts.push(block(x, 0.14, 0, 1.2, 0.28, 0.36));
      else for (const s of [-0.36, 0, 0.36]) parts.push(new THREE.SphereGeometry(0.2, 5, 3).scale(1.3, 0.9 + hash2(i, s * 10) * 0.5, 1).translate(x + s, 0.36, 0));
    }
    return merged(parts);
  });
}

export function ventRun(n: number): THREE.BufferGeometry {
  const draw = (far: boolean): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [block(0, 0.06, 0, (n - 1) * 1.6 + 0.2, 0.06, 0.06)];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.6;
      const h = 0.4 + hash2(i, 3) * 0.3;
      parts.push(new THREE.CylinderGeometry(0.06, 0.06, h, far ? 4 : 6, 1, far).translate(x, h / 2, 0));
      if (!far) parts.push(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 6).translate(x, h, 0));
    }
    return merged(parts);
  };
  return withDistanceModel(cached(`vents-${n}`, () => draw(false)), () => draw(true));
}

export function padRow(n: number): THREE.BufferGeometry {
  return cached(`pads-${n}`, () => {
    const parts: THREE.BufferGeometry[] = [block((n - 1) / 2 * 0.9 + 0.75, 0.13, 0, 0.56, 0.26, 0.56)];
    for (let i = 0; i < n; i++) parts.push(block((i - (n - 1) / 2) * 0.9, 0.015, 0, 0.74, 0.03, 0.5));
    return merged(parts);
  });
}

export function chimneyPots(n: number): THREE.BufferGeometry {
  return cached(`pots-${n}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 2.2;
      parts.push(block(x, 0.25, 0, 0.9, 0.5, 0.42));
      for (const s of [-0.24, 0.24]) parts.push(new THREE.CylinderGeometry(0.07, 0.1, 0.34, 6).translate(x + s, 0.67, 0));
    }
    return merged(parts);
  });
}

export function laundryFrame(span: number): THREE.BufferGeometry {
  return cached(`laundry-${span}`, () => merged([
    block(-span / 2, 0.8, 0, 0.05, 1.6, 0.05),
    block(span / 2, 0.8, 0, 0.05, 1.6, 0.05),
    block(0, 1.55, 0, span, 0.02, 0.02),
  ]));
}

export function laundryCloths(span: number, flip: number): THREE.BufferGeometry {
  return cached(`cloths-${span}-${flip}`, () => {
    const n = Math.floor(span / 0.8);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      if ((i + flip) % 3 === 2) continue;
      const h = 0.45 + hash2(i, flip) * 0.3;
      parts.push(block((i - (n - 1) / 2) * 0.8, 1.54 - h / 2, 0, 0.56, h, 0.03));
    }
    return merged(parts);
  });
}

export function pergolaGeo(): THREE.BufferGeometry {
  return cached('pergola', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const x of [-0.48, 0.48]) for (const z of [-0.48, 0.48]) parts.push(block(x, 0.5, z, 0.05, 1, 0.05));
    for (let i = 0; i < 6; i++) parts.push(block(0, 1, -0.45 + i * 0.18, 1, 0.05, 0.04));
    return merged(parts);
  });
}

export function chimneyGeo(): THREE.BufferGeometry {
  const full = cached('stack', () => merged([
    new THREE.CylinderGeometry(0.34, 0.5, 1, 10).translate(0, 0.5, 0),
    new THREE.CylinderGeometry(0.4, 0.4, 0.05, 10).translate(0, 0.86, 0),
  ]));
  return withDistanceModel(full, () => new THREE.CylinderGeometry(0.34, 0.5, 1, 8).translate(0, 0.5, 0), true);
}

export function siloGeo(): THREE.BufferGeometry {
  const full = cached('silo', () => merged([
    new THREE.CylinderGeometry(0.5, 0.5, 0.88, 12, 1, true).translate(0, 0.44, 0),
    new THREE.CircleGeometry(0.5, 12).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(0.5, 0.12, 12, 1, true).translate(0, 0.94, 0),
  ]));
  return withDistanceModel(full, () => merged([
    new THREE.CylinderGeometry(0.5, 0.5, 0.88, 8, 1, true).translate(0, 0.44, 0),
    new THREE.CircleGeometry(0.5, 8).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(0.5, 0.12, 8, 1, true).translate(0, 0.94, 0),
  ]), true);
}

export function containerGeo(): THREE.BufferGeometry {
  const full = cached('container', () => {
    const ribs = new Faces();
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.16;
        const l: Vec = [x - side * 0.03, 0.02, side * 0.48];
        const r: Vec = [x + side * 0.03, 0.02, side * 0.48];
        const tip: Vec = [x, 0.02, side * 0.5];
        const a: Vec = [l[0], 0.98, l[2]], b: Vec = [r[0], 0.98, r[2]], c: Vec = [x, 0.98, tip[2]];
        ribs.poly([l, tip, c, a]);
        ribs.poly([tip, r, b, c]);
        ribs.poly([a, c, b]);
        ribs.poly([l, r, tip]);
      }
    }
    return merged([block(0, 0.5, 0, 0.96, 1, 0.96), ribs.build()]);
  });
  return withDistanceModel(full, () => block(0, 0.5, 0, 0.96, 1, 0.96), true);
}

export function drumGeo(): THREE.BufferGeometry {
  const full = cached('drum', () => merged([new THREE.CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0)]));
  return withDistanceModel(full, () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0), true);
}

/** Disco voltado para +z, centrado em y = 0: relógio e rosácea. */
export function discFaceGeo(): THREE.BufferGeometry {
  return cached('discFace', () => merged([new THREE.CylinderGeometry(0.5, 0.5, 1, 20).rotateX(Math.PI / 2).translate(0, 0, 0.5)]));
}

export function clockHandsGeo(): THREE.BufferGeometry {
  return cached('clockHands', () => merged([
    block(0, 0.2, 0.5, 0.05, 0.4, 1),
    block(0, 0.13, 0.5, 0.07, 0.26, 1).rotateZ(-2.1),
  ]));
}

export function belfryGeo(): THREE.BufferGeometry {
  return cached('belfry', () => merged([
    block(0, 0.5, 0.51, 0.46, 0.76, 0.02), block(0, 0.5, -0.51, 0.46, 0.76, 0.02),
    block(0.51, 0.5, 0, 0.02, 0.76, 0.46), block(-0.51, 0.5, 0, 0.02, 0.76, 0.46),
  ]));
}

/** `frac` é o diâmetro sobre a largura: escale a profundidade pelo diâmetro real ou o fuste vira elipse. */
export function colonnadeGeo(n: number, frac: number): THREE.BufferGeometry {
  return cached(`colonnade-${n}-${frac}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = -0.5 + (i + 0.5) / n;
      parts.push(new THREE.CylinderGeometry(0.43, 0.5, 0.86, 8, 1, true).scale(frac, 1, 1).translate(x, 0.5, 0));
      parts.push(block(x, 0.035, 0, frac * 1.3, 0.07, 1.3));
      parts.push(block(x, 0.965, 0, frac * 1.3, 0.07, 1.3));
    }
    return merged(parts);
  });
}

export function pondGeo(): THREE.BufferGeometry {
  return cached('pond', () => {
    const f = new Faces();
    const sides = 12;
    const ring: Vec[] = [];
    for (let i = 0; i < sides; i++) {
      const a = -(i / sides) * Math.PI * 2;
      const r = 0.42 + 0.08 * hash2(i * 7 + 3, 41);
      ring.push([r * Math.cos(a), 0, r * Math.sin(a)]);
    }
    f.poly(ring);
    return f.build();
  });
}

export function parkedCar(glass: boolean): THREE.BufferGeometry {
  return cached(`parked${glass ? 1 : 0}`, () => (glass
    ? block(0, 0.9, -0.2, 1.54, 0.34, 2.14)
    : merged([block(0, 0.48, 0, 1.8, 0.52, 4.2), block(0, 0.9, -0.2, 1.46, 0.46, 2.02)])));
}
