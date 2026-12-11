import * as THREE from 'three';
import { PartBin, extrudeProfile, loftSurface, orientLoft, sideDisc } from '../kit';
import { Pt, Pt3, SIDES, Vec3 } from '../types';

export type PlateMap = (a: number, b: number, d: number) => Pt3;

export interface FacetWheelColors {
  tire: number;
  sidewall: number;
  rim: number;
  bolt: number;
  hub: readonly [number, number, number];
}

export interface FacetSpokeColors {
  tire: number;
  sidewall: number;
  lip: number;
  barrel: number;
  spoke: number;
  hub: number;
}

const TIRE_SEGMENTS = 24;
const BOLTS = 10;

export function facetMaterial(name: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name, vertexColors: true, flatShading: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.45 });
}

export function facetGlassMaterial(name: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name, color: 0x12151b, flatShading: true, roughness: 0.16, metalness: 0.4, envMapIntensity: 0.6 });
}

export function addShell(bin: PartBin, color: number, rows: readonly (readonly Pt3[])[], inside: Vec3): void {
  bin.add(orientLoft(loftSurface(rows), inside, -1), color);
}

export function plate(outline: readonly Pt[], thick: number, bevel: number, map: PlateMap): THREE.BufferGeometry {
  const geo = extrudeProfile(outline, thick, bevel);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = map(pos.getZ(i), pos.getY(i), pos.getX(i));
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function addPlate(bin: PartBin, color: number, outline: readonly Pt[], thick: number, bevel: number, map: PlateMap): void {
  bin.add(plate(outline, thick, bevel, map), color);
}

export const sideMap = (planeX: (y: number) => number, side: number): PlateMap => (a, b, d) => [side * planeX(b) + d, b, a];
export const planMap = (y: number): PlateMap => (a, b, d) => [a, y + d, b];

/** Plano inclinado: `a` cruza o carro, `b` sobe por `up` e `d` sai pela normal. */
export function planeMap(origin: Vec3, up: Vec3, normal: Vec3): PlateMap {
  const o = new THREE.Vector3(...origin);
  const u = new THREE.Vector3(...up).normalize();
  const n = new THREE.Vector3(...normal).normalize();
  const r = new THREE.Vector3().crossVectors(n, u);
  return (a, b, d) => {
    const p = o.clone().addScaledVector(r, a).addScaledVector(u, b).addScaledVector(n, d);
    return [p.x, p.y, p.z];
  };
}

/** Arco facetado da caixa de roda, de trás para a frente, cortado em `bottom`. */
export function archPoints(z: number, y: number, radius: number, facets: number, bottom: number): Pt[] {
  const limit = Math.asin((bottom - y) / radius);
  const out: Pt[] = [];
  for (let i = 0; i <= facets; i++) {
    const a = Math.PI - limit - ((Math.PI - 2 * limit) * i) / facets;
    out.push([z + Math.cos(a) * radius, y + Math.sin(a) * radius]);
  }
  return out;
}

/** Desloca o contorno para fora (d > 0) pela bissetriz de cada canto. Só para contornos convexos ou quase. */
export function offsetOutline(points: readonly Pt[], d: number): Pt[] {
  const area = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const sign = area > 0 ? 1 : -1;
  return points.map((p, i) => {
    const prev = points[(i + points.length - 1) % points.length];
    const next = points[(i + 1) % points.length];
    const a = new THREE.Vector2(p[0] - prev[0], p[1] - prev[1]).normalize();
    const b = new THREE.Vector2(next[0] - p[0], next[1] - p[1]).normalize();
    const n = new THREE.Vector2(a.y + b.y, -(a.x + b.x)).normalize();
    const miter = 1 / Math.max(0.5, n.dot(new THREE.Vector2(a.y, -a.x)));
    return [p[0] + n.x * d * miter * sign, p[1] + n.y * d * miter * sign];
  });
}

export function cutCorners(points: readonly Pt[], cut: number): Pt[] {
  return points.flatMap((p, i) => {
    const prev = points[(i + points.length - 1) % points.length];
    const next = points[(i + 1) % points.length];
    const toPrev = new THREE.Vector2(prev[0] - p[0], prev[1] - p[1]).normalize().multiplyScalar(cut);
    const toNext = new THREE.Vector2(next[0] - p[0], next[1] - p[1]).normalize().multiplyScalar(cut);
    return [[p[0] + toPrev.x, p[1] + toPrev.y], [p[0] + toNext.x, p[1] + toNext.y]] as Pt[];
  });
}

function ring(bin: PartBin, color: number, points: readonly Pt[]): void {
  const lathe = (): THREE.BufferGeometry => new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r, x)), TIRE_SEGMENTS).rotateZ(-Math.PI / 2);
  bin.add(lathe(), color);
  bin.add(lathe().rotateY(Math.PI), color);
}

export function facetSpokeWheelGeometry(c: FacetSpokeColors, spokes: number): THREE.BufferGeometry {
  const bin = new PartBin();
  ring(bin, c.tire, [[1, 0], [1, 0.34], [0.965, 0.44]]);
  ring(bin, c.sidewall, [[0.965, 0.44], [0.9, 0.5], [0.76, 0.5]]);
  ring(bin, c.lip, [[0.76, 0.5], [0.72, 0.52], [0.67, 0.47]]);
  ring(bin, c.barrel, [[0.67, 0.47], [0.65, 0.3], [0, 0.3]]);
  ring(bin, c.hub, [[0.22, 0.36], [0.22, 0.43], [0.15, 0.47], [0, 0.47]]);
  for (const side of SIDES) {
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      bin.add(new THREE.BoxGeometry(0.1, 0.46, 0.08).rotateX(a).translate(side * 0.38, Math.cos(a) * 0.44, Math.sin(a) * 0.44), c.spoke);
    }
  }
  return bin.build();
}

export function facetWheelGeometry(c: FacetWheelColors): THREE.BufferGeometry {
  const bin = new PartBin();
  ring(bin, c.tire, [[1, 0], [1, 0.34], [0.965, 0.44]]);
  ring(bin, c.sidewall, [[0.965, 0.44], [0.9, 0.5], [0.67, 0.5]]);
  ring(bin, c.rim, [[0.67, 0.5], [0.63, 0.5], [0.58, 0.42], [0.27, 0.42]]);
  ring(bin, c.hub[0], [[0.27, 0.42], [0.25, 0.48]]);
  ring(bin, c.hub[1], [[0.25, 0.48], [0.15, 0.54]]);
  ring(bin, c.hub[2], [[0.15, 0.54], [0, 0.57]]);
  for (const side of SIDES) {
    for (let i = 0; i < BOLTS; i++) {
      const a = (i / BOLTS) * Math.PI * 2;
      bin.add(sideDisc(0.04, 7, side, 0.424, Math.cos(a) * 0.43, Math.sin(a) * 0.43), c.bolt);
    }
  }
  return bin.build();
}
