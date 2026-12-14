import { withDistanceModel } from '../building-lod';
import * as THREE from 'three';
import { cached, block, merged, Faces } from './geometry';
import type { Vec } from './geometry';

const EAVE_THICKNESS = 0.03;

const PAGODA_RINGS = 4;

const PAGODA_SIDES = 6;

const PAGODA_TOP = 0.86;

const PAGODA_SAG = 1.7;

const PAGODA_LIFT = 0.16;

function pagodaFace(f: Faces, turn: number): void {
  const at = (s: number, t: number): Vec => {
    const a = 0.5 * (1 - t * PAGODA_TOP);
    const x = s * a, z = a;
    const y = Math.pow(t, PAGODA_SAG) + PAGODA_LIFT * (1 - t) * Math.pow(Math.abs(s), 3);
    const c = Math.cos(turn), n = Math.sin(turn);
    return [x * c + z * n, y, z * c - x * n];
  };
  for (let i = 0; i < PAGODA_RINGS; i++) {
    const t0 = i / PAGODA_RINGS, t1 = (i + 1) / PAGODA_RINGS;
    for (let j = 0; j < PAGODA_SIDES; j++) {
      const s0 = -1 + (2 * j) / PAGODA_SIDES, s1 = -1 + (2 * (j + 1)) / PAGODA_SIDES;
      f.poly([at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)]);
    }
  }
}

/** Telhado asiático: a água é côncava e os cantos sobem. Sem isso vira um chapéu de quatro águas. */
export function pagodaRoof(): THREE.BufferGeometry {
  return cached('pagodaRoof', () => {
    const f = new Faces();
    for (let i = 0; i < 4; i++) pagodaFace(f, (i * Math.PI) / 2);
    return f.build();
  });
}

function roofSlope(f: Faces, side: 1 | -1, shed = false): void {
  const eave = 0.5 * side;
  const ridge = shed ? -0.5 : 0;
  const left = -0.5 * side, right = 0.5 * side;
  const a: Vec = [left, 0, eave], b: Vec = [right, 0, eave];
  const c: Vec = [right, 1, ridge], d: Vec = [left, 1, ridge];
  const frontLeft: Vec = [left, EAVE_THICKNESS, eave], frontRight: Vec = [right, EAVE_THICKNESS, eave];
  const backLeft: Vec = [left, 1.01, ridge], backRight: Vec = [right, 1.01, ridge];
  f.poly([frontLeft, frontRight, backRight, backLeft]);
  f.poly([d, c, b, a]);
  f.poly([a, b, frontRight, frontLeft]);
  f.poly([b, c, backRight, frontRight]);
  f.poly([d, a, frontLeft, backLeft]);
  if (shed) f.poly([c, d, backLeft, backRight]);
}

export function gableRoof(): THREE.BufferGeometry {
  return cached('gableRoof', () => {
    const f = new Faces();
    roofSlope(f, 1);
    roofSlope(f, -1);
    return f.build();
  });
}

export function shedRoof(): THREE.BufferGeometry {
  return cached('shedRoof', () => {
    const f = new Faces();
    roofSlope(f, 1, true);
    return f.build();
  });
}

function addGableEnds(f: Faces): void {
  f.poly([[0.5, 0, -0.5], [0.5, 1, 0], [0.5, 0, 0.5]]);
  f.poly([[-0.5, 0, 0.5], [-0.5, 1, 0], [-0.5, 0, -0.5]]);
}

export function gableEnds(): THREE.BufferGeometry {
  return cached('gableEnds', () => {
    const f = new Faces();
    addGableEnds(f);
    return f.build();
  });
}

export function gablePrism(): THREE.BufferGeometry {
  return cached('gablePrism', () => {
    const f = new Faces();
    addGableEnds(f);
    f.poly([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0]]);
    f.poly([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, 0], [0.5, 1, 0]]);
    return f.build();
  });
}

export function shedPrism(): THREE.BufferGeometry {
  return cached('shedPrism', () => {
    const f = new Faces();
    f.poly([[0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 0, 0.5]]);
    f.poly([[-0.5, 0, 0.5], [-0.5, 1, -0.5], [-0.5, 0, -0.5]]);
    f.poly([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]]);
    return f.build();
  });
}

export function hipRoof(ridge: number): THREE.BufferGeometry {
  return cached(`hipRoof${ridge}`, () => {
    const f = new Faces();
    const h = EAVE_THICKNESS;
    const corners: Vec[] = [[-0.5, h, 0.5], [0.5, h, 0.5], [0.5, h, -0.5], [-0.5, h, -0.5]];
    const left: Vec = [-ridge / 2, 1, 0], right: Vec = [ridge / 2, 1, 0];
    const peaks = [left, right, right, left];
    corners.forEach((a, i) => {
      const next = (i + 1) % corners.length;
      const b = corners[next], peak = peaks[next];
      f.poly(peak[0] === peaks[i][0] ? [a, b, peak] : [a, b, peak, peaks[i]]);
      f.poly([[a[0], 0, a[2]], [b[0], 0, b[2]], b, a]);
    });
    return f.build();
  });
}

export function mansardGeo(fx: number, fz: number): THREE.BufferGeometry {
  return cached(`mansard-${fx}-${fz}`, () => {
    const f = new Faces();
    const tx = 0.5 - fx, tz = 0.5 - fz;
    f.poly([[-0.5, 0, 0.5], [0.5, 0, 0.5], [tx, 1, tz], [-tx, 1, tz]]);
    f.poly([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-tx, 1, -tz], [tx, 1, -tz]]);
    f.poly([[0.5, 0, 0.5], [0.5, 0, -0.5], [tx, 1, -tz], [tx, 1, tz]]);
    f.poly([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-tx, 1, tz], [-tx, 1, -tz]]);
    f.poly([[-tx, 1, tz], [tx, 1, tz], [tx, 1, -tz], [-tx, 1, -tz]]);
    return f.build();
  });
}

export function dormerRow(n: number, glass: boolean): THREE.BufferGeometry {
  return cached(`dormers-${n}-${glass ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const u = -0.5 + (i + 0.5) / n;
      const w = 0.44 / n;
      if (glass) parts.push(block(u, 0.52, 0.47, w * 0.62, 0.62, 0.04));
      else {
        parts.push(block(u, 0.5, 0, w, 1, 0.9));
        parts.push(block(u, 1.08, 0.02, w * 1.3, 0.16, 1.1));
      }
    }
    return merged(parts);
  });
}

export function barrelRoof(): THREE.BufferGeometry {
  return cached('barrel', () => {
    const f = new Faces();
    const steps = 8;
    const at = (i: number): readonly [number, number] => {
      const a = Math.PI * (i / steps);
      return [0.5 * Math.cos(a), Math.sin(a)];
    };
    for (let i = 0; i < steps; i++) {
      const [z0, y0] = at(i), [z1, y1] = at(i + 1);
      f.poly([[-0.5, y1, z1], [-0.5, y0, z0], [0.5, y0, z0], [0.5, y1, z1]]);
    }
    const cap = Array.from({ length: steps + 1 }, (_, i) => at(i));
    f.poly(cap.map(([z, y]) => [0.5, y, z] as Vec).reverse());
    f.poly(cap.map(([z, y]) => [-0.5, y, z] as Vec));
    return f.build();
  });
}

export function domeGeo(): THREE.BufferGeometry {
  const full = cached('dome', () => new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1));
  return withDistanceModel(full, () => new THREE.SphereGeometry(0.5, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1), true);
}

export function pyramidGeo(): THREE.BufferGeometry {
  return cached('pyramid', () => {
    const f = new Faces();
    const c: Vec[] = [[0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 0, 0.5]];
    c.forEach((a, i) => f.poly([a, c[(i + 1) % 4], [0, 1, 0]]));
    return f.build();
  });
}
