import * as THREE from 'three';
import { cached, block, merged, Faces } from './geometry';
import type { Vec } from './geometry';

const COURSES = 7;

const COURSE_LIFT = 0.03;

const HIP_RINGS = 4;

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

function courses(f: Faces, x0: number, x1: number, eave: readonly [number, number], ridge: readonly [number, number], sign: number): void {
  for (let i = 0; i < COURSES; i++) {
    const a = i / COURSES, b = (i + 1) / COURSES;
    const z0 = eave[0] + (ridge[0] - eave[0]) * a, y0 = eave[1] + (ridge[1] - eave[1]) * a;
    const z1 = eave[0] + (ridge[0] - eave[0]) * b, y1 = eave[1] + (ridge[1] - eave[1]) * b;
    const low: Vec[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0 + COURSE_LIFT, z0], [x0, y0 + COURSE_LIFT, z0]];
    const top: Vec[] = [[x0, y0 + COURSE_LIFT, z0], [x1, y0 + COURSE_LIFT, z0], [x1, y1, z1], [x0, y1, z1]];
    f.poly(sign > 0 ? low : [...low].reverse());
    f.poly(sign > 0 ? top : [...top].reverse());
  }
  const under: Vec[] = [[x0, eave[1], eave[0]], [x1, eave[1], eave[0]], [x1, ridge[1], ridge[0]], [x0, ridge[1], ridge[0]]];
  f.poly(sign > 0 ? [...under].reverse() : under);
}

function verge(f: Faces, x: number, side: number, eave: readonly [number, number], ridge: readonly [number, number]): void {
  const t = 0.07;
  const q: Vec[] = [[x, eave[1], eave[0]], [x, ridge[1], ridge[0]], [x, ridge[1] + t, ridge[0]], [x, eave[1] + t, eave[0]]];
  const outward = eave[0] > ridge[0] ? side > 0 : side < 0;
  f.poly(outward ? q : [...q].reverse());
}

export function gableRoof(): THREE.BufferGeometry {
  return cached('gableRoof', () => {
    const f = new Faces();
    courses(f, -0.5, 0.5, [0.5, 0], [0, 1], 1);
    courses(f, -0.5, 0.5, [-0.5, 0], [0, 1], -1);
    for (const x of [-0.5, 0.5]) {
      verge(f, x, x, [0.5, 0], [0, 1]);
      verge(f, x, x, [-0.5, 0], [0, 1]);
    }
    return f.build();
  });
}

export function shedRoof(): THREE.BufferGeometry {
  return cached('shedRoof', () => {
    const f = new Faces();
    courses(f, -0.5, 0.5, [0.5, 0], [-0.5, 1], 1);
    verge(f, -0.5, -1, [0.5, 0], [-0.5, 1]);
    verge(f, 0.5, 1, [0.5, 0], [-0.5, 1]);
    return f.build();
  });
}

export function gablePrism(): THREE.BufferGeometry {
  return cached('gablePrism', () => {
    const f = new Faces();
    f.poly([[0.5, 0, -0.5], [0.5, 1, 0], [0.5, 0, 0.5]]);
    f.poly([[-0.5, 0, 0.5], [-0.5, 1, 0], [-0.5, 0, -0.5]]);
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
    const hx = (s: number): number => 0.5 - (0.5 - ridge / 2) * s;
    const hz = (s: number): number => 0.5 * (1 - s);
    for (let i = 0; i < HIP_RINGS; i++) {
      const a = i / HIP_RINGS, b = (i + 1) / HIP_RINGS;
      const ax = hx(a), az = hz(a), bx = hx(b), bz = hz(b);
      const l = COURSE_LIFT;
      f.poly([[-ax, a + l, az], [ax, a + l, az], [bx, b, bz], [-bx, b, bz]]);
      f.poly([[ax, a + l, -az], [-ax, a + l, -az], [-bx, b, -bz], [bx, b, -bz]]);
      f.poly([[ax, a + l, az], [ax, a + l, -az], [bx, b, -bz], [bx, b, bz]]);
      f.poly([[-ax, a + l, -az], [-ax, a + l, az], [-bx, b, bz], [-bx, b, -bz]]);
      f.poly([[-ax, a, az], [ax, a, az], [ax, a + l, az], [-ax, a + l, az]]);
      f.poly([[ax, a, -az], [-ax, a, -az], [-ax, a + l, -az], [ax, a + l, -az]]);
      f.poly([[ax, a, az], [ax, a, -az], [ax, a + l, -az], [ax, a + l, az]]);
      f.poly([[-ax, a, -az], [-ax, a, az], [-ax, a + l, az], [-ax, a + l, -az]]);
    }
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
  return cached('dome', () => new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1));
}

export function pyramidGeo(): THREE.BufferGeometry {
  return cached('pyramid', () => {
    const f = new Faces();
    const c: Vec[] = [[0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 0, 0.5]];
    c.forEach((a, i) => f.poly([a, c[(i + 1) % 4], [0, 1, 0]]));
    return f.build();
  });
}
