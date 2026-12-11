import * as THREE from 'three';
import { Pt, Pt3 } from '../types';
import { dropDegenerate, mergeAll } from '../kit';

/**
 * Perfil varrido: a mesma ideia do `extrudeProfile` (uma silhueta lateral
 * extrudida no eixo X), mas com a largura variando ao longo do comprimento.
 *
 * A diferença é o que separa um carro de um tijolo: a ponta fecha, os quadris
 * abrem e a cintura afina — tudo com arestas vivas e normais por face, que é o
 * que a linguagem low-poly do ônibus/van/camião pede.
 *
 * As tampas laterais são trianguladas (earcut) e cada triângulo ganha a sua
 * normal, por isso a lateral lê como painel facetado e não como superfície
 * lisa. Não há booleanas: os recortes das caixas de roda já entram no contorno.
 */

export type EdgeKind = 'paint' | 'dark';

export interface SweptBody {
  paint: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
}

type Sink = number[];

function tri(sink: Sink, a: Pt3, b: Pt3, c: Pt3): void {
  sink.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

function geometryFrom(pos: Sink): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return dropDegenerate(geo);
}

/**
 * Índices de triângulos de um polígono simples em (z,y), já mapeados de volta
 * para o array original (earcut devolve vazio se houver pontos repetidos, por
 * isso os duplicados são podados antes, guardando a correspondência).
 */
export function triangulate(points: readonly Pt[]): number[] {
  const contour: THREE.Vector2[] = [];
  const source: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const [z, y] = points[i];
    const last = contour[contour.length - 1];
    if (last && Math.abs(last.x - z) <= 1e-9 && Math.abs(last.y - y) <= 1e-9) continue;
    contour.push(new THREE.Vector2(z, y));
    source.push(i);
  }
  while (contour.length > 1) {
    const first = contour[0];
    const last = contour[contour.length - 1];
    if (Math.abs(first.x - last.x) > 1e-9 || Math.abs(first.y - last.y) > 1e-9) break;
    contour.pop();
    source.pop();
  }
  const flat: number[] = [];
  for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
    flat.push(source[face[0]], source[face[1]], source[face[2]]);
  }
  return flat;
}

export function signedArea(points: readonly Pt[]): number {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return area / 2;
}

export interface SweptOptions {
  /** Meia-largura da peça na estação z. */
  halfAt(z: number): number;
  /** Tipo da faixa entre o ponto i e o i+1 (túnel da caixa de roda entra como 'dark'). */
  edgeKind?(edge: number): EdgeKind;
  /** Altura da cumeeira no meio das arestas de cima (0 desliga). */
  crown?: number;
  /** Abaixo desta altura a cumeeira não entra (só capô/tampa/teto). */
  crownMinY?: number;
}

export function sweptProfile(points: readonly Pt[], opts: SweptOptions): SweptBody {
  let poly = [...points];
  let kinds: EdgeKind[] = poly.map((_, i) => (opts.edgeKind ? opts.edgeKind(i) : 'paint'));
  if (signedArea(poly) < 0) {
    const n = poly.length;
    // invertido: aresta j do novo contorno é a aresta (n-2-j) do antigo
    kinds = poly.map((_, j) => kinds[(n - 2 - j + n) % n]);
    poly = poly.reverse();
  }

  const paint: Sink = [];
  const dark: Sink = [];
  const halves = poly.map(([z]) => opts.halfAt(z));
  const crown = opts.crown ?? 0;
  const crownMinY = opts.crownMinY ?? 0;

  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const [zi, yi] = poly[i];
    const [zj, yj] = poly[j];
    const hi = halves[i];
    const hj = halves[j];
    const sink = kinds[i] === 'dark' ? dark : paint;
    const li: Pt3 = [-hi, yi, zi];
    const ri: Pt3 = [hi, yi, zi];
    const lj: Pt3 = [-hj, yj, zj];
    const rj: Pt3 = [hj, yj, zj];

    // arestas viradas para cima ganham uma cumeeira: o pano deixa de ser um
    // plano só (o reflexo do capô/tampa parte em duas águas, como chapa real)
    const crownHere = crown > 0 && (yi + yj) / 2 > crownMinY;
    if (crownHere) {
      const mi: Pt3 = [0, yi + crown, zi];
      const mj: Pt3 = [0, yj + crown, zj];
      tri(sink, li, mi, mj);
      tri(sink, li, mj, lj);
      tri(sink, mi, ri, rj);
      tri(sink, mi, rj, mj);
    } else {
      tri(sink, li, ri, rj);
      tri(sink, li, rj, lj);
    }
  }

  const caps = new THREE.BufferGeometry();
  const capPos: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    capPos.push(-halves[i], poly[i][1], poly[i][0], halves[i], poly[i][1], poly[i][0]);
  }
  const faces = triangulate(poly);
  const indices: number[] = [];
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]];
    // tampa esquerda (-x): sentido do contorno; direita (+x): invertido
    indices.push(a * 2, b * 2, c * 2);
    indices.push(a * 2 + 1, c * 2 + 1, b * 2 + 1);
  }
  caps.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  caps.setIndex(indices);
  caps.computeVertexNormals();
  const smoothCaps = caps.toNonIndexed();
  caps.dispose();

  return {
    paint: mergeAll([geometryFrom(paint), smoothCaps]),
    dark: geometryFrom(dark),
  };
}

/**
 * Painel plano em (z,y) colocado em `x = side * xAt(z,y)`. Usado para o vidro
 * lateral, a aba do para-lama e o fundo escuro da caixa de roda, que precisam
 * acompanhar a planta do carro em vez de ficarem presos a um x fixo.
 */
export function flatCap(
  points: readonly Pt[],
  xAt: (z: number, y: number) => number,
  side: number,
): THREE.BufferGeometry {
  const poly = signedArea(points) < 0 ? [...points].reverse() : [...points];
  const faces = triangulate(poly);
  const pos: Sink = [];
  const xs = poly.map(([z, y]) => side * xAt(z, y));
  for (let i = 0; i < faces.length; i += 3) {
    const [ia, ib, ic] = [faces[i], faces[i + 1], faces[i + 2]];
    const a = poly[ia];
    const b = poly[ib];
    const c = poly[ic];
    const pa: Pt3 = [xs[ia], a[1], a[0]];
    const pb: Pt3 = [xs[ib], b[1], b[0]];
    const pc: Pt3 = [xs[ic], c[1], c[0]];
    if (side > 0) tri(pos, pa, pc, pb);
    else tri(pos, pa, pb, pc);
  }
  return geometryFrom(pos);
}

/** Placa fechada de quatro cantos (parabrisas, lanternas, grelhas). */
export function plate(corners: readonly Pt3[], thickness: number): THREE.BufferGeometry {
  const [p0, p1, p2, p3] = corners;
  const n = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    .cross(new THREE.Vector3(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]))
    .normalize()
    .multiplyScalar(thickness / 2);
  const shift = (p: Pt3, dir: number): Pt3 => [p[0] + n.x * dir, p[1] + n.y * dir, p[2] + n.z * dir];
  const front = corners.map((p) => shift(p, 1));
  const back = corners.map((p) => shift(p, -1));
  const pos: Sink = [];
  tri(pos, front[0], front[1], front[2]);
  tri(pos, front[0], front[2], front[3]);
  tri(pos, back[0], back[2], back[1]);
  tri(pos, back[0], back[3], back[2]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tri(pos, front[i], back[i], back[j]);
    tri(pos, front[i], back[j], front[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
