import * as THREE from 'three';
import { hash2 } from '../../models/utils';
import { Faces, Vec, block, cached, merged } from './building-kit';

export type Pt = readonly [number, number];

const BLOB_SIDES = 28;

export function blobRadius(seed: number, a: number): number {
  return 1 + 0.14 * Math.sin(2 * a + seed * 1.7) + 0.09 * Math.sin(3 * a - seed) + 0.05 * Math.sin(5 * a + seed * 2.3);
}

export function blobGeo(seed: number): THREE.BufferGeometry {
  return cached(`blob-${seed}`, () => {
    const f = new Faces();
    const ring: Vec[] = [];
    for (let i = 0; i < BLOB_SIDES; i++) {
      const a = -(i / BLOB_SIDES) * Math.PI * 2;
      const r = blobRadius(seed, a);
      ring.push([r * Math.cos(a), 0, r * Math.sin(a)]);
    }
    f.poly(ring);
    return f.build();
  });
}

export function inBlob(u: number, v: number, cu: number, cv: number, r: number, seed: number, margin: number = 0): boolean {
  const du = u - cu, dv = v - cv;
  return Math.hypot(du, dv) < r * blobRadius(seed, Math.atan2(dv, du)) + margin;
}

export function smoothPath(points: readonly Pt[], steps: number, closed: boolean = false): Pt[] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed);
  return curve.getPoints(steps).map((p) => [p.x, p.z] as Pt);
}

export function nearPath(u: number, v: number, path: readonly Pt[], reach: number): boolean {
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(u - ax - dx * t, v - az - dz * t) < reach) return true;
  }
  return false;
}

function sides(path: readonly Pt[], width: number): { left: Pt[]; right: Pt[] } {
  const left: Pt[] = [], right: Pt[] = [];
  path.forEach(([x, z], i) => {
    const [ax, az] = path[Math.max(0, i - 1)], [bx, bz] = path[Math.min(path.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    left.push([x + nx * width / 2, z + nz * width / 2]);
    right.push([x - nx * width / 2, z - nz * width / 2]);
  });
  return { left, right };
}

function upward(points: readonly Vec[]): Vec[] {
  let area = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    area += a[0] * b[2] - b[0] * a[2];
  });
  return area < 0 ? [...points] : [...points].reverse();
}

export function ribbonGeo(key: string, path: readonly Pt[], width: number): THREE.BufferGeometry {
  return cached(`ribbon-${key}`, () => {
    const { left, right } = sides(path, width);
    const f = new Faces();
    for (let i = 0; i + 1 < path.length; i++) {
      f.poly(upward([[left[i][0], 0, left[i][1]], [right[i][0], 0, right[i][1]], [right[i + 1][0], 0, right[i + 1][1]], [left[i + 1][0], 0, left[i + 1][1]]]));
    }
    return f.build();
  });
}

function disc(radius: number, y: number, x: number = 0, z: number = 0, sides: number = 16): THREE.BufferGeometry {
  return new THREE.CircleGeometry(radius, sides).rotateX(-Math.PI / 2).translate(x, y, z);
}

export function discGeo(): THREE.BufferGeometry {
  return cached('parkDisc', () => disc(1, 0, 0, 0, 24));
}

export function rockGeo(look: number): THREE.BufferGeometry {
  return cached(`rock-${look % 3}`, () => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes['position'];
    const s = look * 2.1 + 0.7;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 1 + 0.26 * Math.sin(x * 3.1 + z * 2.3 + s) * Math.cos(y * 2.7 - s);
      p.setXYZ(i, x * d, Math.max(-0.1, y * d * 0.62), z * d);
    }
    g.computeVertexNormals();
    return g;
  });
}

export function reedGeo(): THREE.BufferGeometry {
  return cached('reeds', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const a = hash2(i, 5) * Math.PI * 2, r = Math.sqrt(hash2(i + 9, 2));
      const h = 0.7 + 0.5 * hash2(i, 13);
      parts.push(new THREE.ConeGeometry(0.1, h, 3).translate(Math.cos(a) * r, h / 2, Math.sin(a) * r));
    }
    return merged(parts);
  });
}

export function lilyGeo(): THREE.BufferGeometry {
  return cached('lilies', () => merged(Array.from({ length: 9 }, (_, i) => {
    const a = hash2(i, 7) * Math.PI * 2, r = Math.sqrt(hash2(i + 3, 11));
    return disc(0.14 + 0.1 * hash2(i, 3), 0, Math.cos(a) * r, Math.sin(a) * r, 7);
  })));
}

export function boatGeo(): THREE.BufferGeometry {
  return cached('boat', () => {
    const f = new Faces();
    const top: Vec[] = [[0, 0.3, 1], [0.42, 0.3, 0.3], [0.42, 0.3, -0.9], [-0.42, 0.3, -0.9], [-0.42, 0.3, 0.3]];
    const low: Vec[] = top.map(([x, , z]) => [x * 0.7, 0, z * 0.86]);
    f.poly([...top].reverse());
    top.forEach((a, i) => {
      const j = (i + 1) % top.length;
      f.poly([low[i], low[j], top[j], a].reverse());
    });
    return f.build();
  });
}

export function bridgeGeo(): THREE.BufferGeometry {
  return cached('bridge', () => {
    const f = new Faces();
    const steps = 8;
    const y = (t: number): number => Math.sin(t * Math.PI);
    for (let i = 0; i < steps; i++) {
      const x0 = -0.5 + i / steps, x1 = x0 + 1 / steps;
      const y0 = y(i / steps), y1 = y((i + 1) / steps);
      f.poly(upward([[x0, y0, -0.5], [x1, y1, -0.5], [x1, y1, 0.5], [x0, y0, 0.5]]));
      for (const z of [-0.5, 0.5]) {
        const q: Vec[] = [[x0, y0 - 0.5, z], [x1, y1 - 0.5, z], [x1, y1 + 0.35, z], [x0, y0 + 0.35, z]];
        f.poly(z > 0 ? q : [...q].reverse());
        const cap: Vec[] = [[x0, y0 + 0.35, z], [x1, y1 + 0.35, z], [x1, y1 + 0.35, z * 0.86], [x0, y0 + 0.35, z * 0.86]];
        f.poly(upward(cap));
      }
    }
    return f.build();
  });
}

export function fountainGeo(): THREE.BufferGeometry {
  return cached('fountain', () => merged([
    new THREE.CylinderGeometry(1, 1.04, 0.5, 18, 1, true).translate(0, 0.25, 0),
    disc(1, 0.5, 0, 0, 18),
    new THREE.CylinderGeometry(0.1, 0.14, 1.25, 8, 1, true).translate(0, 0.975, 0),
    new THREE.CylinderGeometry(0.42, 0.18, 0.24, 12).translate(0, 1.6, 0),
    new THREE.CylinderGeometry(0.05, 0.08, 0.8, 6, 1, true).translate(0, 2.0, 0),
    new THREE.CylinderGeometry(0.2, 0.08, 0.14, 10).translate(0, 2.36, 0),
  ]));
}

export function fountainWater(): THREE.BufferGeometry {
  return cached('fountainWater', () => merged([disc(0.92, 0.52, 0, 0, 18), disc(0.38, 1.73, 0, 0, 12)]));
}

export function statueGeo(): THREE.BufferGeometry {
  return cached('parkStatue', () => {
    const limb = (from: Vec, to: Vec, base: number, tip: number): THREE.BufferGeometry => {
      const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
      const axis = end.clone().sub(start);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
      const center = start.lerp(end, 0.5);
      return new THREE.CylinderGeometry(tip, base, axis.length(), 6).applyQuaternion(rotation)
        .translate(center.x, center.y, center.z);
    };
    const coat = new THREE.CylinderGeometry(0.53, 0.45, 1.19, 10).scale(1, 1, 0.65).translate(0, 2.32, 0);
    const head = new THREE.SphereGeometry(0.34, 10, 6).scale(0.84, 1.17, 0.91).translate(0.03, 3.27, 0.08);
    return merged([
      block(0, 0.06, 0, 1.21, 0.12, 0.72),
      block(-0.28, 0.25, 0.06, 0.39, 0.28, 0.66),
      block(0.35, 0.25, -0.05, 0.37, 0.28, 0.64),
      limb([-0.28, 0.31, 0.02], [-0.18, 1.85, 0], 0.17, 0.27),
      limb([0.35, 0.31, -0.11], [0.22, 1.86, 0], 0.17, 0.27),
      coat,
      limb([0, 2.84, 0], [0.03, 3.16, 0.07], 0.18, 0.16),
      limb([-0.41, 2.74, 0], [-0.76, 2.19, 0.19], 0.24, 0.16),
      limb([-0.76, 2.19, 0.19], [-0.30, 2.16, 0.43], 0.16, 0.12),
      limb([0.42, 2.77, 0], [0.91, 2.57, 0.12], 0.23, 0.15),
      limb([0.91, 2.57, 0.12], [1.31, 2.91, 0.3], 0.15, 0.09),
      block(1.34, 2.93, 0.32, 0.25, 0.18, 0.22),
      head,
    ]);
  });
}

export function gazeboGeo(roof: boolean): THREE.BufferGeometry {
  return cached(`gazebo-${roof ? 1 : 0}`, () => {
    if (roof) return merged([new THREE.ConeGeometry(1.2, 0.55, 8).translate(0, 0.86, 0), new THREE.CylinderGeometry(1.2, 1.2, 0.07, 8).translate(0, 0.56, 0)]);
    const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(1.08, 1.12, 0.1, 8).translate(0, 0.05, 0)];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      parts.push(new THREE.CylinderGeometry(0.03, 0.03, 0.54, 6).translate(Math.cos(a) * 0.98, 0.32, Math.sin(a) * 0.98));
    }
    return merged(parts);
  });
}

export function umbrellaGeo(top: boolean): THREE.BufferGeometry {
  return cached(`umbrella-${top ? 1 : 0}`, () => {
    if (top) return new THREE.ConeGeometry(1, 0.34, 8).translate(0, 2.1, 0);
    return merged([
      new THREE.CylinderGeometry(0.03, 0.03, 2.1, 5).translate(0, 1.05, 0),
      new THREE.CylinderGeometry(0.42, 0.42, 0.04, 8).translate(0, 0.72, 0),
      ...[0, 1, 2, 3].map((i) => block(Math.cos(i * 1.57 + 0.78) * 0.72, 0.22, Math.sin(i * 1.57 + 0.78) * 0.72, 0.3, 0.44, 0.3)),
    ]);
  });
}

export function sunbedRow(n: number): THREE.BufferGeometry {
  return cached(`sunbeds-${n}`, () => merged(Array.from({ length: n }, (_, i) => block((i - (n - 1) / 2) * 1.2, 0.18, 0, 0.68, 0.14, 1.8))));
}

export function bedRows(n: number, plants: boolean): THREE.BufferGeometry {
  return cached(`beds-${n}-${plants ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.5;
      if (!plants) parts.push(block(x, 0.14, 0, 1.05, 0.28, 3.4));
      else for (let j = 0; j < 5; j++) parts.push(new THREE.IcosahedronGeometry(0.22 + 0.08 * hash2(i, j), 0).scale(1.4, 0.8, 1).translate(x, 0.36, -1.3 + j * 0.65));
    }
    return merged(parts);
  });
}

export function fenceRing(): THREE.BufferGeometry {
  return cached('fenceRing', () => {
    const parts: THREE.BufferGeometry[] = [];
    const rail = 0.02;
    for (const s of [-0.5, 0.5]) {
      parts.push(block(0, 0.98, s, 1, 0.04, rail), block(s, 0.98, 0, rail, 0.04, 1), block(0, 0.5, s, 1, 0.02, rail), block(s, 0.5, 0, rail, 0.02, 1));
      for (let i = 0; i <= 8; i++) {
        const t = -0.5 + i / 8;
        parts.push(block(t, 0.5, s, 0.02, 1, rail));
        if (i > 0 && i < 8) parts.push(block(s, 0.5, t, rail, 1, 0.02));
      }
    }
    return merged(parts);
  });
}

export function pitchLines(length: number, width: number): THREE.BufferGeometry {
  return cached(`pitchLines-${length}-${width}`, () => {
    const t = 0.16, y = 0.01;
    const parts: THREE.BufferGeometry[] = [];
    const bar = (x: number, z: number, sx: number, sz: number): void => { parts.push(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(x, y, z)); };
    const ring = (x: number, inner: number, start: number, arc: number): void => {
      parts.push(new THREE.RingGeometry(inner, inner + t, 28, 1, start, arc).rotateX(-Math.PI / 2).translate(x, y, 0));
    };
    for (const s of [-1, 1]) {
      bar(0, s * width / 2, length + t, t);
      bar(s * length / 2, 0, t, width + t);
      const box = length * 0.16, boxW = width * 0.6;
      bar(s * (length / 2 - box), 0, t, boxW);
      for (const e of [-1, 1]) bar(s * (length / 2 - box / 2), e * boxW / 2, box, t);
      const six = length * 0.06, sixW = width * 0.28;
      bar(s * (length / 2 - six), 0, t, sixW);
      for (const e of [-1, 1]) bar(s * (length / 2 - six / 2), e * sixW / 2, six, t);
      parts.push(disc(0.2, y, s * (length / 2 - length * 0.11), 0, 8));
      ring(s * (length / 2 - length * 0.11), width * 0.13, s > 0 ? Math.PI * 0.72 : -Math.PI * 0.28, Math.PI * 0.56);
    }
    bar(0, 0, t, width);
    ring(0, width * 0.14, 0, Math.PI * 2);
    parts.push(disc(0.22, y, 0, 0, 8));
    return merged(parts.map((g) => g.toNonIndexed()));
  });
}

export function goalGeo(net: boolean): THREE.BufferGeometry {
  return cached(`goal-${net ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    if (!net) {
      for (const s of [-0.5, 0.5]) parts.push(block(0, 0.5, s, 0.06, 1, 0.022), block(-0.5, 0.42, s, 1, 0.03, 0.02));
      parts.push(block(0, 1, 0, 0.06, 0.06, 1.022));
      return merged(parts);
    }
    for (let i = 0; i <= 8; i++) parts.push(block(-1, 0.5, -0.5 + i / 8, 0.012, 1, 0.006));
    for (let j = 0; j <= 4; j++) parts.push(block(-1, j / 4, 0, 0.012, 0.012, 1));
    for (let i = 0; i <= 8; i++) parts.push(block(-0.5, 1, -0.5 + i / 8, 1, 0.012, 0.006));
    return merged(parts);
  });
}

const SEAT_BLOCKS = 4;
const AISLE = 0.025;

/** Open box (top, front, both ends) between x0..x1, y0..y1, back z1 to front z0; its back and bottom are never seen. */
function seatBox(f: Faces, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  f.poly(upward([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]));
  f.poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]);
  f.poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]);
  f.poly([[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]]);
}

/**
 * Terrace in a unit box, rows stepping up toward -z. `seats = false` is the concrete (risers, treads,
 * back, ends); `seats = true` is one seat bench with a backrest per row, split by aisles.
 */
export function standGeo(rows: number, seats: boolean): THREE.BufferGeometry {
  return cached(`stand2-${rows}-${seats ? 1 : 0}`, () => {
    const f = new Faces();
    const t = 1 / rows;
    for (let r = 0; r < rows; r++) {
      const z0 = 0.5 - r * t, z1 = z0 - t, y0 = r * t, y1 = y0 + t;
      if (!seats) {
        f.poly([[-0.5, y0, z0], [0.5, y0, z0], [0.5, y1, z0], [-0.5, y1, z0]]);
        f.poly(upward([[-0.5, y1, z0], [0.5, y1, z0], [0.5, y1, z1], [-0.5, y1, z1]]));
        continue;
      }
      const span = (1 - AISLE * (SEAT_BLOCKS - 1)) / SEAT_BLOCKS;
      for (let i = 0; i < SEAT_BLOCKS; i++) {
        const x0 = -0.5 + i * (span + AISLE), x1 = x0 + span;
        seatBox(f, x0, x1, y1, y1 + 0.34 * t, z1 + 0.62 * t, z1 + 0.14 * t);
        seatBox(f, x0, x1, y1, y1 + 0.66 * t, z1 + 0.14 * t, z1 + 0.05 * t);
      }
    }
    if (!seats) {
      f.poly([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]]);
      // Stepped ends: one column per row, so the end wall follows the treads instead of a diagonal.
      for (let r = 0; r < rows; r++) {
        const z0 = 0.5 - r * t, z1 = z0 - t, y1 = (r + 1) * t;
        for (const x of [-0.5, 0.5]) {
          const end: Vec[] = [[x, 0, z0], [x, 0, z1], [x, y1, z1], [x, y1, z0]];
          f.poly(x > 0 ? end : [...end].reverse());
        }
      }
    }
    return f.build();
  });
}

export function floodBank(): THREE.BufferGeometry {
  return cached('floodBank', () => merged(Array.from({ length: 9 }, (_, i) => block((i % 3 - 1) * 0.64, 0.44 * Math.floor(i / 3), 0.06, 0.56, 0.36, 0.05))));
}

export function marqueeGeo(path: readonly Pt[], width: number): THREE.BufferGeometry {
  return cached('marquee', () => {
    const { left, right } = sides(path, width);
    const f = new Faces();
    const t = 0.55;
    for (let i = 0; i + 1 < path.length; i++) {
      f.poly(upward([[left[i][0], t, left[i][1]], [right[i][0], t, right[i][1]], [right[i + 1][0], t, right[i + 1][1]], [left[i + 1][0], t, left[i + 1][1]]]));
      f.poly([...upward([[left[i][0], 0, left[i][1]], [right[i][0], 0, right[i][1]], [right[i + 1][0], 0, right[i + 1][1]], [left[i + 1][0], 0, left[i + 1][1]]])].reverse());
      for (const edge of [left, right]) {
        const q: Vec[] = [[edge[i][0], 0, edge[i][1]], [edge[i + 1][0], 0, edge[i + 1][1]], [edge[i + 1][0], t, edge[i + 1][1]], [edge[i][0], t, edge[i][1]]];
        f.poly(edge === left ? q : [...q].reverse());
        f.poly(edge === left ? [...q].reverse() : q);
      }
    }
    return f.build();
  });
}

export function pillarRow(path: readonly Pt[], width: number, height: number, every: number): THREE.BufferGeometry {
  return cached('marqueePillars', () => {
    const { left, right } = sides(path, width * 0.72);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < path.length; i += every) {
      for (const edge of [left, right]) parts.push(new THREE.CylinderGeometry(0.17, 0.17, height, 6).translate(edge[i][0], height / 2, edge[i][1]));
    }
    return merged(parts);
  });
}

export function domeGeo2(): THREE.BufferGeometry {
  return cached('saucer', () => new THREE.SphereGeometry(1, 22, 6, 0, Math.PI * 2, 0, Math.PI / 2));
}

export function slitRing(count: number): THREE.BufferGeometry {
  return cached(`slits-${count}`, () => merged(Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return block(0, 0, 0, 0.28, 0.16, 0.02).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * 0.985, 0.08, Math.sin(a) * 0.985);
  })));
}

export function wedgeGeo(): THREE.BufferGeometry {
  return cached('wedge', () => {
    const f = new Faces();
    const lo = 0.32;
    f.poly([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, lo, 0.5], [-0.5, lo, 0.5]]);
    f.poly([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]]);
    f.poly([[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, lo, 0.5]]);
    f.poly([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, lo, 0.5], [-0.5, 1, -0.5]]);
    f.poly(upward([[-0.5, lo, 0.5], [0.5, lo, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]]));
    return f.build();
  });
}

export function tongueGeo(): THREE.BufferGeometry {
  return cached('tongue', () => {
    const f = new Faces();
    const steps = 9;
    const at = (t: number): { z: number; y: number; w: number } => ({ z: t, y: 0.2 + 0.42 * Math.sin(t * Math.PI * 0.9), w: 0.5 * (1 - t * t * 0.86) });
    for (let i = 0; i < steps; i++) {
      const a = at(i / steps), b = at((i + 1) / steps);
      const shift = (t: number): number => 0.22 * Math.sin(t * Math.PI);
      const sa = shift(i / steps), sb = shift((i + 1) / steps);
      f.poly(upward([[sa - a.w, a.y, a.z], [sa + a.w, a.y, a.z], [sb + b.w, b.y, b.z], [sb - b.w, b.y, b.z]]));
      for (const s of [-1, 1]) {
        const q: Vec[] = [[sa + s * a.w, a.y - 0.05, a.z], [sb + s * b.w, b.y - 0.05, b.z], [sb + s * b.w, b.y, b.z], [sa + s * a.w, a.y, a.z]];
        f.poly(s > 0 ? [...q].reverse() : q);
      }
    }
    return f.build();
  });
}

export function needleGeo(): THREE.BufferGeometry {
  return cached('needle', () => {
    const f = new Faces();
    const lo = 0.5, hi = 0.28, top = 0.92;
    const c = (r: number, y: number): Vec[] => [[r, y, r], [r, y, -r], [-r, y, -r], [-r, y, r]];
    const a = c(lo, 0), b = c(hi, top);
    a.forEach((p, i) => {
      const j = (i + 1) % 4;
      f.poly([p, a[j], b[j], b[i]].reverse());
      f.poly([b[i], b[j], [0, 1, 0]].reverse() as Vec[]);
    });
    return f.build();
  });
}

export function vPilotis(n: number): THREE.BufferGeometry {
  return cached(`vPilotis-${n}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = -0.5 + (i + 0.5) / n;
      for (const z of [-0.36, 0.36]) {
        for (const s of [-1, 1]) parts.push(block(0, 0, 0, 0.012, 1.1, 0.02).rotateZ(s * 0.28).translate(x + s * 0.016, 0.5, z));
      }
    }
    return merged(parts);
  });
}

export function ribFrames(n: number): THREE.BufferGeometry {
  return cached(`ribs-${n}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const steps = 8;
    for (let i = 0; i <= n; i++) {
      const x = -0.5 + i / n;
      for (let s = 0; s < steps; s++) {
        const a = Math.PI * (s / steps), b = Math.PI * ((s + 1) / steps);
        const z0 = 0.51 * Math.cos(a), y0 = 1.01 * Math.sin(a), z1 = 0.51 * Math.cos(b), y1 = 1.01 * Math.sin(b);
        const tilt = Math.atan2(z1 - z0, y1 - y0);
        parts.push(block(0, 0, 0, 0.01, Math.hypot(y1 - y0, z1 - z0) + 0.02, 0.02).rotateX(tilt).translate(x, (y0 + y1) / 2, (z0 + z1) / 2));
      }
    }
    return merged(parts);
  });
}

export function parterreGeo(): THREE.BufferGeometry {
  return cached('parterre', () => merged([
    block(0, 0.5, 0.48, 1, 1, 0.04), block(0, 0.5, -0.48, 1, 1, 0.04),
    block(0.48, 0.5, 0, 0.04, 1, 0.92), block(-0.48, 0.5, 0, 0.04, 1, 0.92),
    block(0, 0.3, 0, 0.03, 0.6, 0.92), block(0, 0.3, 0, 0.96, 0.6, 0.03),
  ]));
}

export function cafeSetGeo(n: number): THREE.BufferGeometry {
  return cached(`cafe-${n}`, () => merged(Array.from({ length: n }, (_, i) => {
    const x = (i - (n - 1) / 2) * 2.6;
    return merged([block(x, 0.74, 0, 1, 0.05, 1), block(x, 0.37, 0, 0.1, 0.74, 0.1), block(x - 0.72, 0.42, 0, 0.36, 0.06, 0.36), block(x + 0.72, 0.42, 0, 0.36, 0.06, 0.36),
      block(x - 0.72, 0.2, 0, 0.06, 0.4, 0.06), block(x + 0.72, 0.2, 0, 0.06, 0.4, 0.06)]);
  })));
}

export function gateGeo(): THREE.BufferGeometry {
  return cached('alleyGate', () => {
    const parts: THREE.BufferGeometry[] = [block(0, 1, 0, 1, 0.05, 0.05), block(0, 0.04, 0, 1, 0.08, 0.05), block(0, 0.5, 0, 1, 0.03, 0.03)];
    for (let i = 0; i <= 9; i++) parts.push(block(-0.5 + i / 9, 0.5, 0, 0.018, 1, 0.03));
    return merged(parts);
  });
}

export function stringLights(lamps: boolean): THREE.BufferGeometry {
  return cached(`stringLights-${lamps ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const count = 7;
    for (let i = 0; i < count; i++) {
      const t = -0.5 + (i + 0.5) / count;
      const y = 0.06 * (1 - Math.pow(t * 2, 2));
      if (lamps) parts.push(new THREE.IcosahedronGeometry(0.018, 0).scale(1, 2.2, 1).translate(t, -y - 0.03, 0));
      else parts.push(block(t, -y, 0, 1 / count + 0.01, 0.004, 0.004).toNonIndexed());
    }
    return merged(parts);
  });
}
