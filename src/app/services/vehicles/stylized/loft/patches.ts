import * as THREE from 'three';
import { Pt, Pt3, SIDES } from '../types';
import { Carve, PartBin, conformPatch, loftSurface, orientLoft, roundCorners } from '../kit';
import { carveGeometry, chartOf, slotQuads } from './carve';
import { Hull, faceZ, hullX } from './hull';
import { C } from './materials';

const BODY_CENTER = [0, 0.55, 0] as const;
const ARCH_SAMPLES = 8;
const ROUND_ROWS = 18;
const WRAP_BLEND = 0.05;
const SEAM_RADIUS = 0.004;
const SEAM_DEPTH = 0.018;
const SEAM_ROLL = [0, Math.PI / 4, Math.PI / 2];
const SEAM_TUCK = 0.0012;
const SEAM_FLOOR_MARGIN = 0.003;
const SEAM_CARVE_BELOW = 0.015;
const SEAM_CARVE_ABOVE = 0.012;
const SEAM_MIN_FACING = 0.3;

export type LiftMap = (lift: number) => (a: number, b: number) => Pt3;
export type FaceMap = LiftMap;

export function faceMap(h: Hull, dir: number): FaceMap {
  return (lift) => (y, x) => [x, y, faceZ(h, dir, x, y) + dir * lift];
}

/**
 * Face que dobra o canto: até `cornerX` segue a frente ou a traseira e, passando
 * disso, `|x|` vira distância ao longo da lateral. Lanternas envolventes usam
 * isto porque `faceZ` não acha superfície além do canto e a peça vira espinhos.
 */
export function wrapFaceMap(h: Hull, dir: number, cornerX: number): LiftMap {
  return (lift) => (y, x) => {
    const s = Math.sign(x) || 1;
    const edge = Math.min(Math.abs(x), cornerX);
    const past = Math.abs(x) - edge;
    const z = faceZ(h, dir, s * edge, y) - dir * past;
    const t = Math.min(1, Math.max(0, (Math.abs(x) - cornerX + WRAP_BLEND) / (2 * WRAP_BLEND)));
    const out = t * t * (3 - 2 * t);
    return [s * ((past > 0 ? hullX(h, z, y) : edge) + lift * out), y, z + dir * lift * (1 - out)];
  };
}

export function rounded(y0: number, y1: number, x0: number, x1: number, radius: number): Pt[] {
  return roundCorners([[y0, x0], [y1, x0], [y1, x1], [y0, x1]], radius, 3);
}

export function disc(cy: number, cx: number, radius: number, segments: number = 28): Pt[] {
  return Array.from({ length: segments }, (_, i): Pt => {
    const a = (i / segments) * Math.PI * 2;
    return [cy + radius * Math.cos(a), cx + radius * Math.sin(a)];
  });
}

export function ellipse(cy: number, cx: number, ry: number, rx: number, segments: number = 28): Pt[] {
  return Array.from({ length: segments }, (_, i): Pt => {
    const a = (i / segments) * Math.PI * 2;
    return [cy + ry * Math.cos(a), cx + rx * Math.sin(a)];
  });
}

export function patch(outline: readonly Pt[], map: (a: number, b: number) => Pt3, rows: number = 8, cols: number = 8): THREE.BufferGeometry {
  return orientLoft(conformPatch(outline, map, rows, cols), BODY_CENTER, -1);
}

export function addPatch(bin: PartBin, color: number, outline: readonly Pt[], map: (a: number, b: number) => Pt3, rows: number = 8, cols: number = 8): void {
  bin.add(patch(outline, map, rows, cols), color);
}

function centroid(outline: readonly Pt[]): Pt {
  const n = outline.length;
  return [outline.reduce((sum, p) => sum + p[0], 0) / n, outline.reduce((sum, p) => sum + p[1], 0) / n];
}

/** Desloca o contorno na própria normal: `d` positivo expande e negativo encolhe. */
export function offsetOutline(outline: readonly Pt[], d: number): Pt[] {
  const [ca, cb] = centroid(outline);
  const n = outline.length;
  return outline.map(([a, b], i) => {
    const prev = outline[(i - 1 + n) % n];
    const next = outline[(i + 1) % n];
    const ta = next[0] - prev[0];
    const tb = next[1] - prev[1];
    const len = Math.hypot(ta, tb) || 1;
    let na = tb / len;
    let nb = -ta / len;
    if (na * (a - ca) + nb * (b - cb) < 0) { na = -na; nb = -nb; }
    return [a + na * d, b + nb * d];
  });
}

export interface RecessStyle {
  lip: PartBin;
  lipColor: number;
  wall: PartBin;
  wallColor: number;
  floorColor: number;
  crest?: number;
  floor?: number;
  lipWidth?: number;
  rim?: (a: number, b: number) => Pt3;
}

function ring(outline: readonly Pt[], inner: readonly Pt[], map0: (a: number, b: number) => Pt3, map1: (a: number, b: number) => Pt3): Pt3[][] {
  return [...outline, outline[0]].map((p, i) => {
    const q = inner[i % outline.length];
    return [map0(p[0], p[1]), map1(q[0], q[1])];
  });
}

/**
 * Abertura com profundidade real: uma aba sobe da lataria até a crista e uma
 * parede escura desce até o fundo. A crista esconde parte do fundo conforme o
 * ângulo, e é isso que tira a cara de adesivo. O conteúdo vai entre `floor` e `crest`.
 */
export function addRecess(style: RecessStyle, outline: readonly Pt[], map: LiftMap, rows: number = 8, cols: number = 10): void {
  const crest = style.crest ?? 0.02;
  const floor = style.floor ?? 0.004;
  const lipWidth = style.lipWidth ?? 0.016;
  const outer = offsetOutline(outline, lipWidth);
  const [ca, cb] = centroid(outline);
  const above = map(1.0)(ca, cb);
  const mouth = map(crest)(ca, cb);
  const lip = loftSurface(ring(outer, outline, style.rim ?? map(-0.003), map(crest)));
  style.lip.add(orientLoft(lip, above, 1), style.lipColor);
  const wall = loftSurface(ring(outline, offsetOutline(outline, -crest * 0.2), map(crest), map(floor)));
  style.wall.add(orientLoft(wall, mouth, 1), style.wallColor);
  style.wall.add(patch(offsetOutline(outline, -crest * 0.2), map(floor), rows, cols), style.floorColor);
}

/** Lente abaulada: a altura cresce do contorno para o centro. */
export function domeMap(map: LiftMap, ca: number, cb: number, ra: number, rb: number, base: number, bulge: number): (a: number, b: number) => Pt3 {
  return (a, b) => {
    const u = ((a - ca) / ra) ** 2 + ((b - cb) / rb) ** 2;
    return map(base + bulge * Math.max(0, 1 - u))(a, b);
  };
}

/** Faixa com normais próprias, virada para o lado que as normais pedem. */
function addFacingStrip(bin: PartBin, rows: readonly (readonly THREE.Vector3[])[], normals: readonly (readonly THREE.Vector3[])[], color: number, owner: Carve): void {
  const flat = normals.flat();
  const build = (flip: boolean): THREE.BufferGeometry => loftSurface(rows.map((row) => (flip ? [...row].reverse() : row).map((v): Pt3 => v.toArray())));
  let geo = build(false);
  const facing = geo.getAttribute('normal');
  const score = flat.reduce((sum, n, i) => sum + n.x * facing.getX(i) + n.y * facing.getY(i) + n.z * facing.getZ(i), 0);
  const flipped = score < 0;
  if (flipped) geo = build(true);
  const out = geo.getAttribute('normal');
  const cols = rows[0].length;
  normals.forEach((row, r) => row.forEach((n, c) => out.setXYZ(r * cols + (flipped ? cols - 1 - c : c), n.x, n.y, n.z)));
  bin.add(geo, color, owner);
}

/**
 * Divisa de verdade: abre uma fenda na pele e fecha com borda arredondada, parede e fundo escuro.
 * O mapa precisa estar na superfície, com lift 0. Fora dos planos de topo, lado e face vira tira plana.
 */
export function addSeam(body: PartBin, trim: PartBin, path: readonly Pt[], map: (a: number, b: number) => Pt3, width: number = 0.008, steps: number = 40): void {
  const points = new THREE.SplineCurve(path.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(steps);
  const half = width * 0.5;
  const edge = half + SEAM_RADIUS;
  const chart = chartOf(path, map);
  const center = new THREE.Vector3(...BODY_CENTER);
  const frames = points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
    const da = -(next.y - prev.y) / len;
    const db = (next.x - prev.x) / len;
    const at = (d: number): THREE.Vector3 => new THREE.Vector3(...map(p.x + da * d, p.y + db * d));
    const across = at(half).sub(at(-half)).normalize();
    const tangent = new THREE.Vector3(...map(next.x, next.y)).sub(new THREE.Vector3(...map(prev.x, prev.y))).normalize();
    const normal = tangent.clone().cross(across).normalize();
    if (normal.dot(at(0).sub(center)) < 0) normal.negate();
    return { p, da, db, at, across, tangent, normal };
  });
  type Frame = (typeof frames)[number];
  const sunk = (f: Frame, d: number, depth: number): THREE.Vector3 => f.at(d).addScaledVector(f.normal, -depth);
  if (!chart) {
    const flat: Carve = (geo) => geo;
    addFacingStrip(trim, frames.map((f) => [f.at(half), f.at(-half)]), frames.map((f) => [f.normal, f.normal]), C.frame, flat);
    return;
  }
  const chartPoint = (f: Frame, d: number): Pt => [f.p.x + f.da * d, f.p.y + f.db * d];
  const reach = edge;
  const facing = frames.reduce((sum, f) => sum + f.normal.getComponent(chart.axis), 0);
  const steepest = Math.max(SEAM_MIN_FACING, Math.min(...frames.map((f) => Math.abs(f.normal.getComponent(chart.axis)))));
  const carve: Carve = (geo) => carveGeometry(geo, {
    chart,
    map,
    quads: slotQuads(frames.map((f) => chartPoint(f, reach)), frames.map((f) => chartPoint(f, -reach))),
    outward: facing >= 0 ? 1 : -1,
    below: SEAM_CARVE_BELOW / steepest,
    above: SEAM_CARVE_ABOVE / steepest,
  });
  body.addCarve(carve);
  trim.addCarve(carve);
  for (const sign of SIDES) {
    addFacingStrip(
      body,
      frames.map((f) => [...SEAM_ROLL.map((t) => sunk(f, sign * (half + SEAM_RADIUS * (1 - Math.sin(t))), SEAM_TUCK + SEAM_RADIUS * (1 - Math.cos(t)))), sunk(f, sign * half, SEAM_DEPTH)]),
      frames.map((f) => [...SEAM_ROLL, Math.PI / 2].map((t) => f.normal.clone().multiplyScalar(Math.cos(t)).addScaledVector(f.across, -sign * Math.sin(t)).normalize())),
      C.paint,
      carve,
    );
  }
  const floor = half + SEAM_FLOOR_MARGIN;
  addFacingStrip(trim, frames.map((f) => [sunk(f, floor, SEAM_DEPTH), sunk(f, -floor, SEAM_DEPTH)]), frames.map((f) => [f.normal, f.normal]), C.frame, carve);
  for (const [f, dir] of [[frames[0], 1], [frames[frames.length - 1], -1]] as const) {
    const inward = f.tangent.clone().multiplyScalar(dir);
    addFacingStrip(body, [[sunk(f, edge, 0), sunk(f, -edge, 0)], [sunk(f, half, SEAM_DEPTH), sunk(f, -half, SEAM_DEPTH)]], [[inward, inward], [inward, inward]], C.paint, carve);
  }
}

/** Portinhola cortada na chapa, como a do tanque: quatro divisas retas em (a, b). */
export function addHatch(body: PartBin, trim: PartBin, map: (a: number, b: number) => Pt3, a0: number, a1: number, b0: number, b1: number, width: number): void {
  const corners: Pt[] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length];
    addSeam(body, trim, [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q], map, width, 6);
  });
}

/**
 * Face suave para painéis e lanternas: curva só em x, sem seguir as ondas da
 * lataria, então um disco continua redondo e todos ficam no mesmo plano.
 */
export function archedFace(h: Hull, dir: number, y0: number, y1: number, xEdge: number, power: number = 2): LiftMap {
  const heights = Array.from({ length: ARCH_SAMPLES + 1 }, (_, i) => y0 + ((y1 - y0) * i) / ARCH_SAMPLES);
  const outermost = (x: number): number => Math.max(...heights.map((y) => dir * faceZ(h, dir, x, y)));
  const center = outermost(0);
  const edge = outermost(xEdge);
  let proud = 0;
  for (let i = 0; i <= ARCH_SAMPLES; i++) {
    const u = i / ARCH_SAMPLES;
    proud = Math.max(proud, outermost(xEdge * u) - (center + (edge - center) * u ** power));
  }
  return (lift) => (a, b) => {
    const u = Math.abs(b / xEdge);
    return [b, a, dir * (center + proud + (edge - center) * u ** power + lift)];
  };
}

export const LAMP_LENS_SHARE = 0.86;

/** Domo da lente de uma lanterna redonda, compartilhado com o overlay aceso. */
export function lampLensMap(map: LiftMap, y: number, x: number, radius: number, extra: number = 0): (a: number, b: number) => Pt3 {
  const r = radius * LAMP_LENS_SHARE;
  return domeMap(map, y, x, r, r, 0.008 + extra, 0.010);
}

/** Lanterna redonda: aro fino de metal, parede funda, lente abaulada e miolo escuro. */
export function addRoundLamp(trim: PartBin, colors: { ring: number; deep: number; lens: number }, map: LiftMap, y: number, x: number, radius: number): void {
  addRecess({
    lip: trim,
    lipColor: colors.ring,
    wall: trim,
    wallColor: colors.deep,
    floorColor: colors.deep,
    crest: 0.016,
    floor: 0.004,
    lipWidth: 0.010,
  }, disc(y, x, radius), map, ROUND_ROWS, 8);
  addPatch(trim, colors.lens, disc(y, x, radius * LAMP_LENS_SHARE), lampLensMap(map, y, x, radius), ROUND_ROWS, 10);
}
