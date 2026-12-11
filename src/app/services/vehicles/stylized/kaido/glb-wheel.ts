import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIM_FINISH, TIRE_FINISH } from '../finish';

export type RimStyle = 'mesh' | 'five' | 'solidFive' | 'thinStar' | 'ten' | 'eight' | 'three' | 'hubcap' | 'steel';

// Unit wheel for a kit wheel mesh scaled (w, r, r): radius 1 in YZ, width 1 along X, spun by rotation.x.
// Rim radius over tire radius: 0.66 is a real 18" on the game's tire; above ~0.8 the sidewall vanishes.
export const RIM_RATIO = 0.66;
const TIRE_SEGMENTS = 40;
const RIM_SEGMENTS = 32;

export const WHEEL_MATERIALS = [
  new THREE.MeshStandardMaterial({ color: 0x1c1d20, ...TIRE_FINISH }),
  new THREE.MeshStandardMaterial({ color: 0xd3d7dc, ...RIM_FINISH, roughness: 0.4, metalness: 0.25, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }),
];

const cache = new Map<string, THREE.BufferGeometry>();

function tire(ri: number): THREE.BufferGeometry {
  const profile = [[ri, -0.46], [0.9, -0.5], [0.98, -0.44], [1, -0.32], [1, 0.32], [0.98, 0.44], [0.9, 0.5], [ri, 0.46]]
    .map(([r, x]) => new THREE.Vector2(r, x));
  return new THREE.LatheGeometry(profile, TIRE_SEGMENTS).rotateZ(-Math.PI / 2);
}

function disc(r0: number, r1: number, x: number, side: number): THREE.BufferGeometry {
  return new THREE.RingGeometry(r0, r1, RIM_SEGMENTS).rotateY(side * Math.PI / 2).translate(x, 0, 0);
}

function tube(r: number, x0: number, x1: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), RIM_SEGMENTS, 1, true).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, 0, 0);
}

function hubcapWheel(ri: number, side: number): THREE.BufferGeometry {
  const lathe = (profile: readonly [number, number][]) => new THREE.LatheGeometry(
    profile.map(([r, x]) => new THREE.Vector2(r, x)), TIRE_SEGMENTS,
  ).rotateZ(-Math.PI / 2).toNonIndexed();
  const rubber = lathe([
    [0.001, -0.43], [ri, -0.49], [0.84, -0.45], [0.95, -0.37], [0.99, -0.25],
    [1, -0.17], [1, 0.17], [0.99, 0.25], [0.95, 0.37], [0.84, 0.45], [0.72, 0.48], [ri, 0.49],
  ]);
  const rim = lathe([
    [ri, 0.49], [ri * 0.96, 0.50], [ri * 0.84, 0.42], [ri * 0.70, 0.46],
    [ri * 0.64, 0.47], [ri * 0.48, 0.33], [ri * 0.42, 0.33], [ri * 0.36, 0.37],
  ]);
  const cap = lathe([[ri * 0.36, 0.37], [ri * 0.30, 0.38], [0, 0.405]]);
  const wheel = mergeGeometries([rubber, rim, cap], true)!;
  return side < 0 ? wheel.rotateY(Math.PI) : wheel;
}

function steelFace(radius: number, side: number): THREE.BufferGeometry {
  const plate = new THREE.Shape();
  plate.absarc(0, 0, radius * 0.94, 0, Math.PI * 2, false);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const hole = new THREE.Path();
    hole.absarc(radius * 0.72 * Math.cos(a), radius * 0.72 * Math.sin(a), radius * 0.105, 0, Math.PI * 2, true);
    plate.holes.push(hole);
  }
  return new THREE.ShapeGeometry(plate, 8).rotateY(side * Math.PI / 2).translate(side * 0.36, 0, 0);
}

function spoke(r0: number, a0: number, r1: number, a1: number, width: number, depth: number, x: number): THREE.BufferGeometry {
  const y0 = r0 * Math.cos(a0), z0 = r0 * Math.sin(a0);
  const y1 = r1 * Math.cos(a1), z1 = r1 * Math.sin(a1);
  const len = Math.hypot(y1 - y0, z1 - z0);
  return new THREE.BoxGeometry(depth, len, width)
    .rotateX(Math.atan2(z1 - z0, y1 - y0))
    .translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
}

function spokes(style: RimStyle, face: number, rim: number): THREE.BufferGeometry[] {
  const ri = rim * 0.9;
  if (style === 'five') {
    return Array.from({ length: 5 }, (_, k) => {
      const a = (k / 5) * Math.PI * 2;
      return mergeGeometries([spoke(0.16, a, ri, a - 0.09, 0.15, 0.07, face), spoke(0.16, a, ri, a + 0.09, 0.15, 0.07, face)])!;
    });
  }
  if (style === 'three' || style === 'thinStar') {
    const [count, spread, width] = style === 'three' ? [3, 0.3, 0.08] : [5, 0.18, 0.06];
    return Array.from({ length: count }, (_, k) => {
      const a = (k / count) * Math.PI * 2;
      return mergeGeometries([spoke(0.16, a - spread, ri, a, width, 0.07, face), spoke(0.16, a + spread, ri, a, width, 0.07, face)])!;
    });
  }
  if (style === 'ten' || style === 'eight' || style === 'solidFive') {
    const [count, width] = { ten: [10, 0.085], eight: [8, 0.12], solidFive: [5, 0.17] }[style];
    return Array.from({ length: count }, (_, k) => {
      const phase = style === 'ten' ? 0.5 : 0;
      const a = ((k + phase) / count) * Math.PI * 2;
      return spoke(0.16, a, ri, a, width, 0.07, face);
    });
  }
  const n = 5;
  // Beyond half the spoke pitch, neighbouring spokes cross and draw the cross-spoke diamonds.
  const twist = ((Math.PI * 2) / n) * 0.9;
  return Array.from({ length: n * 2 }, (_, k) => {
    const a = (Math.floor(k / 2) / n) * Math.PI * 2;
    const s = k % 2 ? 1 : -1;
    return spoke(0.2, a, ri, a + s * twist, 0.085, 0.06, face);
  });
}

// One geometry per style and side: the spoke face sits on the outer side (+X is the car's left).
// Side 0 is a motorcycle wheel, seen from both sides: centred spokes, a lip on each face and no backing disc.
export function proceduralWheel(style: RimStyle, side: number, widthScale: number, ri = RIM_RATIO): THREE.BufferGeometry {
  const key = `${style}:${side}:${widthScale.toFixed(4)}:${ri}`;
  let geo = cache.get(key);
  if (geo) return geo;
  if (style === 'hubcap') {
    geo = hubcapWheel(ri, side).scale(widthScale, 1, 1);
    cache.set(key, geo);
    return geo;
  }
  const face = side * 0.3;
  const rim = mergeGeometries([
    ...(side ? [side] : [1, -1]).map(s => disc(ri * 0.88, ri, s * 0.44, s)),
    tube(ri * 0.99, -0.44, 0.44),
    ...(style === 'steel' ? [steelFace(ri, side)] : spokes(style, face, ri)),
    new THREE.CylinderGeometry(0.16, 0.18, 0.12, 16).rotateZ(Math.PI / 2).translate(face + side * 0.04, 0, 0),
  ].map(g => g.toNonIndexed()))!;
  const dark = mergeGeometries([...(side ? [disc(0, ri, side * 0.12, side)] : []),
    ...(style === 'steel' ? [disc(0, ri * 0.32, side * 0.42, side)] : []), tube(ri * 0.96, -0.4, 0.4)].map(g => g.toNonIndexed()))!;
  geo = mergeGeometries([tire(ri).toNonIndexed(), rim, dark], true)!.scale(widthScale, 1, 1);
  cache.set(key, geo);
  return geo;
}
