import * as THREE from 'three';
import { GLASS_FINISH } from './finish';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { positionPoints } from '../shared/shared';
import { Pt, Pt3, StylizedRigSpec, StylizedWheelSlot, Vec3 } from './types';

export type Carve = (geo: THREE.BufferGeometry) => THREE.BufferGeometry;

const MIN_DOUBLE_AREA_SQ = 4e-24;

export class PartBin {
  private parts: THREE.BufferGeometry[] = [];
  private readonly carves: Carve[] = [];
  private readonly owners = new Map<THREE.BufferGeometry, Carve>();

  /** Aplicado em `build`, depois de todas as peças: a ordem das chamadas não importa. */
  addCarve(carve: Carve): void {
    this.carves.push(carve);
  }

  add(source: THREE.BufferGeometry, color: number | 'vertex' = 0xffffff, owner?: Carve): void {
    const geo = source.index ? source.toNonIndexed() : source;
    if (geo !== source) source.dispose();
    geo.deleteAttribute('uv');
    if (color !== 'vertex') {
      const count = geo.getAttribute('position').count;
      const c = new THREE.Color(color);
      const data = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        data[i * 3] = c.r;
        data[i * 3 + 1] = c.g;
        data[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(data, 3));
    }
    if (owner) this.owners.set(geo, owner);
    this.parts.push(geo);
  }

  build(): THREE.BufferGeometry {
    for (const carve of this.carves) {
      this.parts = this.parts.map((part) => {
        if (this.owners.get(part) === carve) return part;
        const carved = carve(part);
        const owner = this.owners.get(part);
        if (carved !== part && owner) this.owners.set(carved, owner);
        return carved;
      });
    }
    const merged = mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    this.carves.length = 0;
    this.owners.clear();
    return merged ? dropDegenerate(merged) : new THREE.BufferGeometry();
  }
}

/** Tira triângulos de área nula (malha sem índice): normal zero neles vira NaN no shader. */
export function dropDegenerate(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const keep: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    if (b.cross(c).lengthSq() > MIN_DOUBLE_AREA_SQ) keep.push(i);
  }
  if (keep.length * 3 === pos.count) return geo;
  for (const name of Object.keys(geo.attributes)) {
    const attr = geo.getAttribute(name);
    const size = attr.itemSize;
    keep.forEach((from, tri) => attr.array.copyWithin(tri * 3 * size, from * size, (from + 3) * size));
    geo.setAttribute(name, new THREE.BufferAttribute(attr.array.slice(0, keep.length * 3 * size), size));
  }
  return geo;
}

export class AssetCache<T> {
  private readonly items = new Map<string, T>();

  get(key: string, build: () => T): T {
    const cached = this.items.get(key);
    if (cached) return cached;
    const built = build();
    this.items.set(key, built);
    return built;
  }

  values(): IterableIterator<T> {
    return this.items.values();
  }

  clear(): void {
    this.items.clear();
  }
}

export function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(list, false);
  for (const geo of list) geo.dispose();
  return merged ?? new THREE.BufferGeometry();
}

export function addBox(bin: PartBin, color: number, c: Vec3, s: Vec3): void {
  bin.add(new THREE.BoxGeometry(s[0], s[1], s[2]).translate(c[0], c[1], c[2]), color);
}

export function chamferBox(c: Vec3, s: Vec3, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-s[0] / 2, -s[1] / 2);
  shape.lineTo(s[0] / 2, -s[1] / 2);
  shape.lineTo(s[0] / 2, s[1] / 2);
  shape.lineTo(-s[0] / 2, s[1] / 2);
  shape.closePath();
  const depth = s[2] - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    steps: 1,
    curveSegments: 1,
  });
  return geo.translate(c[0], c[1], c[2] - depth / 2);
}

export function chamferBoxSteps(c: Vec3, s: Vec3, bevel: number, bevelSegments: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-s[0] / 2, -s[1] / 2);
  shape.lineTo(s[0] / 2, -s[1] / 2);
  shape.lineTo(s[0] / 2, s[1] / 2);
  shape.lineTo(-s[0] / 2, s[1] / 2);
  shape.closePath();
  const depth = s[2] - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments,
    steps: 1,
    curveSegments: 1,
  });
  return geo.translate(c[0], c[1], c[2] - depth / 2);
}

export function addChamfer(bin: PartBin, color: number, c: Vec3, s: Vec3, bevel: number): void {
  bin.add(chamferBox(c, s, bevel), color);
}

export function extrudeProfile(points: readonly Pt[], width: number, bevel: number, bevelSegments: number = 1, creaseDeg: number = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points.length; i++) {
    const [z, y] = points[i];
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  shape.closePath();
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, bevel > 0
    ? { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, steps: 1, curveSegments: 1 }
    : { depth, bevelEnabled: false, steps: 1, curveSegments: 1 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  return creaseDeg > 0 ? toCreasedNormals(geo, (creaseDeg * Math.PI) / 180) : geo;
}

/** Amostras de uma curva quadrática (bézier) de `from` até `to`, sem repetir `from`. */
export function quadSamples(from: Pt, ctrl: Pt, to: Pt, divisions: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= divisions; i++) {
    const t = i / divisions;
    const u = 1 - t;
    out.push([
      u * u * from[0] + 2 * u * t * ctrl[0] + t * t * to[0],
      u * u * from[1] + 2 * u * t * ctrl[1] + t * t * to[1],
    ]);
  }
  return out;
}

/** Amostras de uma curva cúbica (bézier) de `from` até `to`, sem repetir `from`. */
export function cubicSamples(from: Pt, c1: Pt, c2: Pt, to: Pt, divisions: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= divisions; i++) {
    const t = i / divisions;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const e = t * t * t;
    out.push([
      a * from[0] + b * c1[0] + c * c2[0] + e * to[0],
      a * from[1] + b * c1[1] + c * c2[1] + e * to[1],
    ]);
  }
  return out;
}

/** Altura da superfície (topo) de um perfil fechado ZY na estação z. */
export function profileTopAt(profile: readonly Pt[], z: number): number {
  let top = -Infinity;
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    const [z0, y0] = profile[j];
    const [z1, y1] = profile[i];
    if ((z0 - z) * (z1 - z) > 0) continue;
    if (Math.abs(z1 - z0) < 1e-9) continue;
    top = Math.max(top, y0 + ((y1 - y0) * (z - z0)) / (z1 - z0));
  }
  return top;
}

/**
 * Superfície de loft: uma grade de pontos [x, y, z] onde as linhas correm no
 * sentido do comprimento e as colunas atravessam a peça. Gera normais suaves.
 */
export function loftSurface(rows: readonly (readonly Pt3[])[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [];
  for (const row of rows) for (const p of row) pos.push(p[0], p[1], p[2]);
  const cols = rows[0].length;
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Inverte a malha de um loft quando as normais não apontam para o lado de `target` (sinal +1) ou para longe dele (-1). */
export function orientLoft(geo: THREE.BufferGeometry, target: Vec3, sign: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const index = geo.getIndex();
  if (!index) return geo;
  let score = 0;
  for (let i = 0; i < pos.count; i++) {
    score += nor.getX(i) * (target[0] - pos.getX(i)) + nor.getY(i) * (target[1] - pos.getY(i)) + nor.getZ(i) * (target[2] - pos.getZ(i));
  }
  if (score * sign >= 0) return geo;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  return geo;
}

/** Vão [min, max] de um polígono fechado na coordenada `a` (eixo 0 do ponto). */
export function polygonSpan(poly: readonly Pt[], a: number): Pt | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a0, b0] = poly[j];
    const [a1, b1] = poly[i];
    if ((a0 - a) * (a1 - a) > 0 || Math.abs(a1 - a0) < 1e-9) continue;
    const b = b0 + ((b1 - b0) * (a - a0)) / (a1 - a0);
    lo = Math.min(lo, b);
    hi = Math.max(hi, b);
  }
  return hi > lo ? [lo, hi] : null;
}

/**
 * Remenda uma superfície paramétrica: o contorno `outline` (a, b) é fatiado em
 * linhas de `a` e cada ponto passa por `map`, então a peça acompanha a curvatura
 * em vez de ser uma placa reta.
 */
export function conformPatch(outline: readonly Pt[], map: (a: number, b: number) => Pt3, rows: number, cols: number): THREE.BufferGeometry {
  const as = outline.map((p) => p[0]);
  const lo = Math.min(...as);
  const hi = Math.max(...as);
  const grid: Pt3[][] = [];
  for (let i = 0; i <= rows; i++) {
    const a = lo + ((hi - lo) * (0.5 - 0.5 * Math.cos((Math.PI * i) / rows))) * 0.999 + (hi - lo) * 0.0005;
    const span = polygonSpan(outline, a);
    if (!span) continue;
    const row: Pt3[] = [];
    for (let j = 0; j <= cols; j++) row.push(map(a, span[0] + ((span[1] - span[0]) * j) / cols));
    grid.push(row);
  }
  return loftSurface(grid);
}

export function sideDisc(radius: number, segments: number, side: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.CircleGeometry(radius, segments).rotateY((side * Math.PI) / 2).translate(side * x, y, z);
}

/**
 * Placa inclinada entre dois pontos do perfil lateral (para-brisa, vidro traseiro).
 * `off` desloca a placa na normal do plano, para não brigar com a carroceria.
 */
export function rakedPane(from: Pt, to: Pt, width: number, thickness: number, off: number, crown = 0): THREE.BufferGeometry {
  const { theta, midZ, midY, len, nz, ny } = positionPoints(from, to);
  const pane = new THREE.BoxGeometry(width, thickness, len, crown ? 8 : 1);
  if (crown) {
    const pos = pane.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const u = 2 * pos.getX(i) / width;
      pos.setY(i, pos.getY(i) + crown * (1 - u * u));
    }
    pane.computeVertexNormals();
  }
  return pane.rotateX(theta)
    .translate(0, midY + ny * off, midZ + nz * off);
}

export function quad(w: number, h: number, x: number, y: number, z: number, facing: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h).toNonIndexed();
  if (facing < 0) geo.rotateY(Math.PI);
  return geo.translate(x, y, z);
}

/**
 * Substitui cada vértice de um polígono por uma curva quadrática (fillet),
 * eliminando cantos vivos em recortes e vidros.
 */
export function roundCorners(points: readonly Pt[], radius: number, divisions: number): Pt[] {
  const out: Pt[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const d1 = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) || 1;
    const d2 = Math.hypot(next[0] - cur[0], next[1] - cur[1]) || 1;
    const r1 = Math.min(radius, d1 * 0.45) / d1;
    const r2 = Math.min(radius, d2 * 0.45) / d2;
    const a: Pt = [cur[0] + (prev[0] - cur[0]) * r1, cur[1] + (prev[1] - cur[1]) * r1];
    const b: Pt = [cur[0] + (next[0] - cur[0]) * r2, cur[1] + (next[1] - cur[1]) * r2];
    out.push(a, ...quadSamples(a, cur, b, divisions));
  }
  return out;
}

export function arcProfile(zCenter: number, yCenter: number, radius: number, segments: number, clipY: number | null): Pt[] {
  let a0 = 0;
  if (clipY !== null) {
    const dy = Math.max(0, Math.min(radius * 0.95, clipY - yCenter));
    a0 = Math.asin(dy / radius);
  }
  const pts: Pt[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI - a0 - (i * (Math.PI - 2 * a0)) / segments;
    pts.push([zCenter + radius * Math.cos(a), yCenter + radius * Math.sin(a)]);
  }
  return pts;
}

export interface FlareParams {
  slots: readonly StylizedWheelSlot[];
  panelX: number;
  innerScale: number;
  rim: number;
  segments: number;
  holeInset: number;
  holeWidth: number;
  rimWidth: number;
  rimBevel: number;
  bottomY: number;
  clipArcToBottom: boolean;
  holeBottomCorners: boolean;
  rimBottomCorners: boolean;
  centerY: number | 'slot';
  holeTarget: PartBin;
  rimTarget: PartBin;
  holeColor: number;
  rimColor: number;
}

export function addFlareSet(p: FlareParams): void {
  const clipY = p.clipArcToBottom ? p.bottomY : null;
  for (const slot of p.slots) {
    const side = slot.x < 0 ? -1 : 1;
    const cy = p.centerY === 'slot' ? slot.y : p.centerY;
    const inner = slot.r * p.innerScale;
    const outer = inner + p.rim;
    const hole: Pt[] = [];
    if (p.holeBottomCorners) hole.push([slot.z - inner - p.holeInset, p.bottomY]);
    hole.push(...arcProfile(slot.z, cy, inner + p.holeInset, p.segments, clipY));
    if (p.holeBottomCorners) hole.push([slot.z + inner + p.holeInset, p.bottomY]);
    p.holeTarget.add(extrudeProfile(hole, p.holeWidth, 0).translate(side * p.panelX, 0, 0), p.holeColor);
    const rim: Pt[] = [];
    if (p.rimBottomCorners) rim.push([slot.z - outer, p.bottomY]);
    rim.push(...arcProfile(slot.z, cy, outer, p.segments, clipY));
    if (p.rimBottomCorners) rim.push([slot.z + outer, p.bottomY], [slot.z + inner, p.bottomY]);
    rim.push(...arcProfile(slot.z, cy, inner, p.segments, clipY).reverse());
    if (p.rimBottomCorners) rim.push([slot.z - inner, p.bottomY]);
    p.rimTarget.add(extrudeProfile(rim, p.rimWidth, p.rimBevel).translate(side * p.panelX, 0, 0), p.rimColor);
  }
}

export interface BezierArchParams {
  z: number;
  cy: number;
  rx: number;
  ry: number;
  lipCrown: number;
  lipBottom: number;
  bottomY: number;
  holeInset: number;
  divisions: number;
}

export interface BezierArchProfiles {
  hole: Pt[];
  rim: Pt[];
}

const ELLIPSE_K = 0.5523;

export function archOutline(z: number, cy: number, rx: number, ry: number, flare: number, bottomY: number, divisions: number): Pt[] {
  const path = new THREE.Path();
  path.moveTo(z - rx - flare, bottomY);
  path.quadraticCurveTo(z - rx, bottomY, z - rx, cy);
  path.bezierCurveTo(z - rx, cy + ELLIPSE_K * ry, z - ELLIPSE_K * rx, cy + ry, z, cy + ry);
  path.bezierCurveTo(z + ELLIPSE_K * rx, cy + ry, z + rx, cy + ELLIPSE_K * ry, z + rx, cy);
  path.quadraticCurveTo(z + rx, bottomY, z + rx + flare, bottomY);
  return path.getPoints(divisions).map((p): Pt => [p.x, p.y]);
}

export function bezierArchProfiles(p: BezierArchParams): BezierArchProfiles {
  const hole = archOutline(p.z, p.cy, p.rx + p.holeInset, p.ry + p.holeInset, p.holeInset, p.bottomY, p.divisions);
  const outer = archOutline(p.z, p.cy, p.rx + p.lipCrown, p.ry + p.lipCrown, p.lipBottom - p.lipCrown, p.bottomY, p.divisions);
  const inner = archOutline(p.z, p.cy, p.rx, p.ry, p.holeInset, p.bottomY, p.divisions).reverse();
  return { hole, rim: [...outer, ...inner] };
}

export function sideShape(points: readonly Pt[], x: number, side: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y))));
  const pos = geo.getAttribute('position');
  const normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, x, pos.getY(i), pos.getX(i));
    normals[i * 3] = side;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const index = geo.getIndex();
  if (!index || side < 0) return geo;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  return geo;
}

/** Vãos livres de [lo, hi] depois de descontar os trechos ocupados de `blocked`. */
export function freeSpans(lo: number, hi: number, blocked: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  let cursor = lo;
  for (const [a, b] of blocked) {
    if (b <= cursor || a >= hi) continue;
    if (a > cursor) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < hi) out.push([cursor, hi]);
  return out;
}

export function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], cast: boolean, receive: boolean): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

export function assetKey(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): string {
  const parts = slots.map((s) => `${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)},${s.r.toFixed(3)}`);
  return [spec.len, spec.wid, spec.hgt, ...parts].join('|');
}

export function addWheelSet(
  root: THREE.Group,
  slots: readonly StylizedWheelSlot[],
  wheelGeo: THREE.BufferGeometry,
  wheelMat: THREE.Material | THREE.Material[],
  tuck: number,
): { wheels: THREE.Mesh[]; frontWheelPivots: THREE.Group[] } {
  const wheels: THREE.Mesh[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  for (const slot of slots) {
    const wheel = makeMesh(wheelGeo, wheelMat, true, false);
    wheel.scale.set(slot.w, slot.r, slot.r);
    const tucked = slot.x - (slot.x < 0 ? -tuck : tuck);
    if (slot.front) {
      const pivot = new THREE.Group();
      pivot.position.set(tucked, slot.y, slot.z);
      pivot.add(wheel);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wheel.position.set(tucked, slot.y, slot.z);
      root.add(wheel);
    }
    wheels.push(wheel);
  }
  return { wheels, frontWheelPivots };
}

export interface LampOverlaySet {
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  reverse: THREE.BufferGeometry;
}

export interface LampOverlayMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  reverse: THREE.Material;
}

export function addLampOverlays(
  root: THREE.Group,
  overlays: LampOverlaySet,
  mats: LampOverlayMaterials,
): { headLamp: THREE.Mesh; tailLamp: THREE.Mesh; reverseLamp: THREE.Mesh } {
  const headLamp = makeMesh(overlays.head, mats.head, false, false);
  const tailLamp = makeMesh(overlays.tail, mats.tail, false, false);
  const reverseLamp = makeMesh(overlays.reverse, mats.reverse, false, false);
  reverseLamp.visible = false;
  root.add(headLamp, tailLamp, reverseLamp);
  return { headLamp, tailLamp, reverseLamp };
}

export function createGlassMaterial(name: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name,
    color: 0x161a24,
    ...GLASS_FINISH,
    transparent: true,
    opacity: 0.88,
  });
}

export function createTintedGlassMaterial(name: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name,
    color: 0xffffff,
    vertexColors: true,
    ...GLASS_FINISH,
    transparent: true,
    opacity: 0.88,
  });
}

export function createReverseMaterial(name: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ name, color: 0xffffff });
}

export interface WeatherOptions {
  height: number;
  dirtBelow?: number;
  dirtStrength?: number;
  underside?: number;
  streakStrength?: number;
}

/** Bake de sujeira/AO nas cores de vértice: escurece e esquenta a base e as faces voltadas pra baixo. Barato: roda uma vez por cache. */
export function weatherGeometry(geo: THREE.BufferGeometry, opts: WeatherOptions): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = geo.getAttribute('color') as THREE.BufferAttribute;
  if (!pos || !nor || !col) return geo;
  const below = opts.dirtBelow ?? 0.56;
  const strength = opts.dirtStrength ?? 0.42;
  const underside = opts.underside ?? 0.5;
  const streakStrength = opts.streakStrength ?? 0.05;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(1 - y / (opts.height * below), 0, 1);
    const grime = t * t * (3 - 2 * t);
    const streak = 0.95 + streakStrength * Math.sin(pos.getZ(i) * 2.3 + y * 5.1 + pos.getX(i) * 1.3);
    const down = THREE.MathUtils.clamp(-nor.getY(i), 0, 1);
    const k = (1 - strength * grime) * (1 - underside * down) * streak;
    const warm = 0.35 * grime;
    col.setXYZ(
      i,
      col.getX(i) * k * (1 + 0.06 * warm),
      col.getY(i) * k * (1 - 0.02 * warm),
      col.getZ(i) * k * (1 - 0.14 * warm),
    );
  }
  col.needsUpdate = true;
  return geo;
}
