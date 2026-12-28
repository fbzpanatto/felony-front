import * as THREE from 'three';
import { pacer } from '../../city/street-pacer';
import { RAIL_OFFSET, type RealRoad, type RoadSection } from './real-road';
import type { RoadRelief } from './rally-relief';

export type RallyRoad = RealRoad & { tarmac?: (metres: number) => boolean; relief?: RoadRelief };

const STEP = .625, LANES = 20, VERGE = 5, REACH = .12;

/** Swaps the flat gravel and verges of a rally tile for a grid that follows the relief under the wheels. */
export function* carveGravel(deck: THREE.Mesh, road: RallyRoad, spans: readonly number[]): Generator<void, void, void> {
  const { geometry } = deck, { relief } = road;
  const index = geometry.index!, strip = geometry.getAttribute('pavement');
  const count = strip.count;
  if (!relief) {
    geometry.setAttribute('relief', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    return;
  }
  const gravel = (meters: number) => !road.tarmac?.(meters);
  const tint = geometry.getAttribute('color'), dirt = new THREE.Color(), grass = new THREE.Color();
  const flat = (v: number) => gravel(strip.getY(v)) && (strip.getW(v) > 0
    || strip.getW(v) === -1 && Math.abs(strip.getZ(v)) * RAIL_OFFSET <= road.vergeWidth + .001);
  const kept: number[] = [];
  for (let k = 0; k < index.count; k += 3) {
    const a = index.getX(k), b = index.getX(k + 1), c = index.getX(k + 2);
    if (!(flat(a) && flat(b) && flat(c))) kept.push(a, b, c);
  }
  for (let v = 0; v < count; v++) (strip.getW(v) > 0 ? dirt : grass).fromBufferAttribute(tint, v);

  const position: number[] = [], normal: number[] = [], color: number[] = [], pavement: number[] = [], lift: number[] = [];
  const up = new THREE.Vector3();
  function vertex(a: RoadSection, b: RoadSection, t: number, side: number, verge: boolean) {
    const mix = THREE.MathUtils.lerp, m = mix(a.meters, b.meters, t);
    const y = relief!(m, side), length = Math.max(.01, Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z));
    const along = (b.p.y - a.p.y) / length + (relief!(m + REACH, side) - y) / REACH;
    const across = (relief!(m, side + REACH) - y) / REACH;
    const tx = mix(a.tx, b.tx, t), tz = mix(a.tz, b.tz, t);
    position.push(mix(a.p.x + a.tz * side, b.p.x + b.tz * side, t), mix(a.p.y, b.p.y, t) + y, mix(a.p.z - a.tx * side, b.p.z - b.tx * side, t));
    up.set(-along * tx - across * tz, 1, -along * tz + across * tx).normalize().toArray(normal, normal.length);
    (verge ? grass : dirt).toArray(color, color.length);
    pavement.push(side - a.divider, m, verge ? (Math.abs(side) - a.radius) / RAIL_OFFSET : side, verge ? -1 : a.radius);
    lift.push(y);
  }
  const pause = pacer();
  for (const i of spans) {
    if (pause()) yield;
    const a = road.sections[i], b = road.sections[i + 1];
    if (!gravel(a.meters) || !gravel(b.meters)) continue;
    const rows = Math.max(1, Math.round(Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) / STEP)), edge = a.radius + road.vergeWidth;
    for (const [from, to, cells] of [[-edge, -a.radius, VERGE], [-a.radius, a.radius, LANES], [a.radius, edge, VERGE]]) {
      const first = count + position.length / 3;
      for (let j = 0; j <= rows; j++) for (let n = 0; n <= cells; n++) {
        vertex(a, b, j / rows, from + (to - from) * n / cells, cells === VERGE);
        if (!j || !n) continue;
        const k = first + j * (cells + 1) + n, back = k - cells - 1;
        kept.push(back - 1, k - 1, back, back, k - 1, k);
      }
    }
  }
  yield;
  const append = (name: string, size: number, extra: number[], base = geometry.getAttribute(name)) => {
    const values = new Float32Array(count * size + extra.length);
    if (base) values.set(base.array);
    values.set(extra, count * size);
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  };
  append('position', 3, position);
  append('normal', 3, normal);
  append('color', 3, color);
  append('pavement', 4, pavement);
  append('relief', 1, lift);
  geometry.setIndex(kept);
  geometry.boundingBox = geometry.boundingSphere = null;
}
