import { chevetteWheel } from '../chevette-wheel';
import { ventedFiveWheel } from '../vented-five-wheel';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIM_FINISH, TIRE_FINISH } from '../finish';
import { mapNeutralMetal, mapTireProfile, TIRE_COLOR, TIRE_TEXTURE } from './tire-texture';

export type RimStyle = 'mesh' | 'five' | 'solidFive' | 'thinStar' | 'ten' | 'eight' | 'three' | 'hubcap' | 'steel' | 'bolo' | 'rally' | 'ventedFive' | 'chevette' | 'drilled';

// Unit wheel for a kit wheel mesh scaled (w, r, r): radius 1 in YZ, width 1 along X, spun by rotation.x.
// Rim radius over tire radius: 0.66 is a real 18" on the game's tire; above ~0.8 the sidewall vanishes.
export const RIM_RATIO = 0.66;
const TIRE_SEGMENTS = 40;
const RIM_SEGMENTS = 32;

export const WHEEL_MATERIALS = [
  new THREE.MeshStandardMaterial({ color: TIRE_COLOR, map: TIRE_TEXTURE, roughness: 0.78, metalness: 0, envMapIntensity: 0.22 }),
  new THREE.MeshStandardMaterial({ color: 0xd3d7dc, ...RIM_FINISH, roughness: 0.4, metalness: 0.25, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }),
];

const cache = new Map<string, THREE.BufferGeometry>();
/** Styles whose spokes repeat other than five times. */
const SPOKES: Partial<Record<RimStyle, number>> = { ten: 10, eight: 8, three: 3 };

export const BOLO_WHEEL_MATERIALS = [
  new THREE.MeshStandardMaterial({ color: 0x1c1d20, map: TIRE_TEXTURE, ...TIRE_FINISH }),
  new THREE.MeshStandardMaterial({ color: 0xc7bda7, roughness: 0.34, metalness: 0.38, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: 0x626872, roughness: 0.46, metalness: 0.32, side: THREE.DoubleSide }),
];

function tire(ri: number): THREE.BufferGeometry {
  const profile = [[ri, -0.46], [0.9, -0.5], [0.98, -0.44], [1, -0.32], [1, 0.32], [0.98, 0.44], [0.9, 0.5], [ri, 0.46]]
    .map(([r, x]) => new THREE.Vector2(r, x));
  const rubber = new THREE.LatheGeometry(profile, TIRE_SEGMENTS).rotateZ(-Math.PI / 2);
  return mapTireProfile(rubber, [0, 24, 44, 64, 192, 212, 232, 256]);
}

function disc(r0: number, r1: number, x: number, side: number, segments = RIM_SEGMENTS): THREE.BufferGeometry {
  return new THREE.RingGeometry(r0, r1, segments).rotateY(side * Math.PI / 2).translate(x, 0, 0);
}

function tube(r: number, x0: number, x1: number, segments = RIM_SEGMENTS): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), segments, 1, true).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, 0, 0);
}

function hubcapWheel(ri: number, side: number): THREE.BufferGeometry {
  const lathe = (profile: readonly [number, number][]) => new THREE.LatheGeometry(
    profile.map(([r, x]) => new THREE.Vector2(r, x)), TIRE_SEGMENTS,
  ).rotateZ(-Math.PI / 2);
  const rubber = mapTireProfile(lathe([
    [0.001, -0.43], [ri, -0.49], [0.84, -0.45], [0.95, -0.37], [0.99, -0.25],
    [1, -0.17], [1, 0.17], [0.99, 0.25], [0.95, 0.37], [0.84, 0.45], [0.72, 0.48], [ri, 0.49],
  ]), [0, 0, 19, 36, 51, 64, 192, 205, 220, 237, 249, 256]);
  const rim = lathe([
    [ri, 0.49], [ri * 0.96, 0.50], [ri * 0.84, 0.42], [ri * 0.70, 0.46],
    [ri * 0.64, 0.47], [ri * 0.48, 0.33], [ri * 0.42, 0.33], [ri * 0.36, 0.37],
  ]).toNonIndexed();
  const cap = lathe([[ri * 0.36, 0.37], [ri * 0.30, 0.38], [0, 0.405]]);
  const wheel = mergeGeometries([rubber.toNonIndexed(), rim, cap.toNonIndexed()], true)!;
  return side < 0 ? wheel.rotateY(Math.PI) : wheel;
}

function boloWheel(ri: number, side: number): THREE.BufferGeometry {
  const plate = new THREE.Shape();
  plate.absarc(0, 0, ri * 0.86, 0, Math.PI * 2, false);
  const segments = 24;
  const trim = [disc(ri * 0.93, ri, 0.45, 1, segments), disc(0.12, 0.17, 0.471, 1, 12)];
  const origin = new THREE.Vector2();
  const slot = [[0.46, -0.08], [0.46, 0.08], [0.67, 0.21], [0.76, 0.15], [0.76, -0.15], [0.67, -0.21]];
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const points = slot.map(([x, y]) => new THREE.Vector2(x * ri, y * ri).rotateAround(origin, angle));
    plate.holes.push(new THREE.Path(points));
    trim.push(new THREE.CircleGeometry(0.033, 6).rotateY(Math.PI / 2).translate(0.409, 0.22, 0).rotateX(angle));
    for (const offset of [-0.26, 0.26]) {
      trim.push(new THREE.PlaneGeometry(0.039, 0.039).rotateY(Math.PI / 2).translate(0.453, ri * 0.88, 0).rotateX(angle + offset));
    }
  }
  const face = [
    new THREE.ShapeGeometry(plate, 16).rotateY(Math.PI / 2).translate(0.4, 0, 0),
    disc(ri * 0.83, ri * 0.93, 0.45, 1, segments), tube(ri * 0.83, 0.4, 0.45, segments),
    new THREE.CylinderGeometry(0.17, 0.19, 0.08, 12).rotateZ(-Math.PI / 2).translate(0.43, 0, 0),
  ];
  const backing = new THREE.CircleGeometry(ri, segments).rotateY(Math.PI / 2).translate(0.12, 0, 0);
  const barrel = tube(ri, -0.44, 0.44, segments);
  mapNeutralMetal(backing);
  mapNeutralMetal(barrel);
  const groups = [[tire(ri), backing, barrel], trim, face];
  const wheel = mergeGeometries(groups.map(parts => mergeGeometries(parts)!.toNonIndexed()), true)!;
  return side < 0 ? wheel.rotateY(Math.PI) : wheel;
}

// Deep copper dish with six holes, the same from both sides: this wheel stands clear of the body.
function drilledWheel(ri: number): THREE.BufferGeometry {
  const plate = new THREE.Shape();
  plate.absarc(0, 0, ri * 0.78, 0, Math.PI * 2, false);
  const hole = ri * 0.154;
  const centres = Array.from({ length: 6 }, (_, i) => new THREE.Vector2(0, ri * 0.606).rotateAround(new THREE.Vector2(), i * Math.PI / 3));
  for (const { x, y } of centres) {
    const outline = new THREE.Path().absarc(x, y, hole, 0, Math.PI * 2, true);
    plate.holes.push(new THREE.Path(outline.getPoints(14)));
  }
  const face = new THREE.ShapeGeometry(plate, 24).rotateY(Math.PI / 2).translate(0.17, 0, 0);
  const dish = new THREE.LatheGeometry(
    [[0.78, 0.17], [0.811, 0.264], [0.839, 0.318], [0.894, 0.432], [0.927, 0.49], [1, 0.47]].map(([r, x]) => new THREE.Vector2(r * ri, x)), RIM_SEGMENTS,
  ).rotateZ(-Math.PI / 2);
  const side = mergeGeometries([face.toNonIndexed(), dish.toNonIndexed()])!;
  const bores = centres.map(({ x, y }) => tube(hole, -0.17, 0.17, 14).translate(0, y, -x).toNonIndexed());
  return mergeGeometries([
    tire(ri).toNonIndexed(),
    mergeGeometries([side, side.clone().rotateY(Math.PI), ...bores])!,
    tube(ri * 0.99, -0.45, 0.45).toNonIndexed(),
  ], true)!;
}

function rallyWheel(ri: number, side: number): THREE.BufferGeometry {
  const vents = 14;
  const hub = ri * 0.53;
  const face = [
    disc(ri * 0.84, ri, 0.445, 1), tube(ri * 0.84, 0.34, 0.445),
    new THREE.CylinderGeometry(hub, hub * 1.12, 0.1, 28).rotateZ(-Math.PI / 2).translate(0.34, 0, 0),
  ];
  for (let i = 0; i < vents; i++) {
    const a = i * Math.PI * 2 / vents;
    face.push(spoke(hub * 0.96, a, ri * 0.87, a, ri * 0.14, 0.085, 0.348));
  }
  const details = [disc(0, 0.12, 0.398, 1, 16), disc(0, ri, 0.14, 1), tube(ri, -0.44, 0.44)];
  for (let i = 0; i < 5; i++) {
    details.push(disc(0, 0.038, 0.399, 1, 6).translate(0, hub * 0.65, 0).rotateX(i * Math.PI * 2 / 5));
  }
  const wheel = mergeGeometries([tire(ri), mergeGeometries(face)!, mergeGeometries(details)!], true)!;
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
export function proceduralWheel(style: RimStyle, side: number, widthScale: number, ri = RIM_RATIO, lipColor?: number): THREE.BufferGeometry {
  const key = `${style}:${side}:${widthScale.toFixed(4)}:${ri}:${lipColor}`;
  let geo = cache.get(key);
  if (geo) return geo;
  if (style === 'chevette' || style === 'ventedFive' || style === 'hubcap' || style === 'bolo' || style === 'rally' || style === 'drilled') {
    const build = { chevette: chevetteWheel, ventedFive: ventedFiveWheel, bolo: boloWheel, hubcap: hubcapWheel, rally: rallyWheel, drilled: drilledWheel }[style];
    geo = build(ri, side).scale(widthScale, 1, 1);
    geo.userData = { ...geo.userData, rim: ri };
    cache.set(key, geo);
    return geo;
  }
  const face = side * 0.3;
  const lips = (side ? [side] : [1, -1]).map(s => disc(ri * 0.88, ri, s * 0.44, s));
  const rim = mergeGeometries([
    ...lips,
    tube(ri * 0.99, -0.44, 0.44),
    ...(style === 'steel' ? [steelFace(ri, side)] : spokes(style, face, ri)),
    new THREE.CylinderGeometry(0.16, 0.18, 0.12, 16).rotateZ(Math.PI / 2).translate(face + side * 0.04, 0, 0),
  ].map(g => g.toNonIndexed()))!;
  const dark = mergeGeometries([...(side ? [disc(0, ri, side * 0.12, side)] : []),
    ...(style === 'steel' ? [disc(0, ri * 0.32, side * 0.42, side)] : []), tube(ri * 0.96, -0.4, 0.4)].map(g => g.toNonIndexed()))!;
  geo = mergeGeometries([tire(ri).toNonIndexed(), rim, dark], true)!.scale(widthScale, 1, 1);
  geo.userData = { rim: ri, spokes: SPOKES[style] ?? 5 };
  if (lipColor !== undefined) {
    const colors = new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3);
    const tint = new THREE.Color(lipColor);
    const start = geo.groups[1].start;
    const count = lips.reduce((sum, lip) => sum + lip.index!.count, 0);
    for (let i = start; i < start + count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    geo.setAttribute('color', colors);
  }
  cache.set(key, geo);
  return geo;
}
