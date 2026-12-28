import * as THREE from 'three';
import { loftSurface } from '../stylized/kit';
import { Pt, Pt3, SIDES } from '../stylized/types';
import { ART, bavarianArt } from './bavarian-art';
import { CABIN_ORDER, Cabin, CabinBin, cabinMaterial, creased, facing, knob, openBack, pad, pipe, sheet, solid, trimBar } from './cabin-kit';
import { POD_SIZE, cluster, pod } from './instruments';
import { type Mirror, mirror, mirrorRim } from './mirror';
import { windscreen } from './windscreen';

const C = {
  suede: 0x3a4560, face: 0x35405a, deep: 0x131a29, foam: 0x1c2436, carpet: 0x2a3346,
  silver: 0xc6d0e0, steel: 0x7d8aa4, cage: 0xd3dcea, red: 0xe0263f, lime: 0xc3ff43,
} as const;

const SEAT_X = 0.37;

/** Dash section from the windscreen to the foot well, as [height, z]. */
const DASH: readonly Pt[] = [
  [0.93, 0.87], [0.962, 0.8], [0.972, 0.7], [0.968, 0.6], [0.956, 0.52], [0.93, 0.465],
  [0.89, 0.445], [0.85, 0.442], [0.8, 0.446], [0.74, 0.47], [0.66, 0.54], [0.56, 0.62],
];
const dashCurve = new THREE.SplineCurve(DASH.map(([y, z]) => new THREE.Vector2(y, z)));

/** Half width of the pit that holds the cluster (m). */
const WELL = 0.196;

function dash(x: number, v: number, lift = 0): Pt3 {
  const { x: y, y: z } = dashCurve.getPoint(v);
  const side = Math.min(1, Math.abs(x) / 0.72);
  const { x: ty, y: tz } = dashCurve.getTangent(v);
  const top = Math.abs(x - SEAT_X) < WELL && z < 0.5 ? Math.min(y, 0.868) : y;
  return [x * (z > 0.6 ? 1 - 0.12 * (z - 0.6) / 0.27 : 1), top + tz * -lift - 0.012 * side ** 4, z + ty * lift - 0.028 * (1 - side ** 2)];
}

function addDash(bin: CabinBin): void {
  const columns = Array.from({ length: 25 }, (_, i) => (i / 12 - 1) * 0.72);
  for (const s of SIDES) columns.push(SEAT_X + s * WELL, SEAT_X + s * (WELL - 0.001));
  columns.sort((a, b) => a - b);
  bin.add(creased(loftSurface(Array.from({ length: 31 }, (_, j) => columns.map(x => dash(x, j / 30)))), 0.9), C.suede);
  const strip = (from: number, to: number, v0: number, v1: number, lift: number): THREE.BufferGeometry =>
    sheet(12, 2, (u, v) => dash(from + (to - from) * u, v0 + (v1 - v0) * v, lift + 0.004 * Math.sin(Math.PI * v)));
  for (const [from, to] of [[-0.715, -0.17], [0.17, 0.715]]) {
    bin.paint(strip(from, to, 0.585, 0.655, 0.005), ART.body);
    bin.add(strip(from, to, 0.66, 0.672, 0.005), C.silver);
  }
  // Red seam sewn along the lip of the suede.
  for (const [from, to] of [[-0.715, 0.165], [0.575, 0.715]]) bin.add(strip(from, to, 0.418, 0.432, 0.003), C.red);
  // The big top: demister slots under the glass, two sewn seams and the car's slashes running to the lip.
  for (let i = 0; i < 9; i++) bin.add(strip(-0.6 + i * 0.137, -0.6 + i * 0.137 + 0.108, 0.075, 0.1, 0.003), C.deep);
  const slash = (at: number, wide: number, lift = 0.0035): THREE.BufferGeometry =>
    sheet(2, 14, (u, v) => dash(at + wide * u - 0.2 * v, 0.135 + 0.27 * v, lift));
  bin.paint(slash(-0.13, -0.075), ART.body);
  bin.add(slash(-0.225, -0.03), C.silver);
  bin.add(slash(-0.275, -0.012), C.red);
  for (const x of [0.13, -0.6]) bin.add(sheet(1, 14, (u, v) => dash(x + 0.005 * u, 0.12 + 0.29 * v, 0.003)), C.deep);
  bin.paint(sheet(14, 4, (u, v) => dash(-0.212 - 0.48 * u, 0.695 + 0.235 * v, 0.01)), ART.glovebox);

  // The binnacle: over the cluster, round the lip and back in to the dial plane.
  const rings: readonly (readonly [number, number, number])[] = [
    [0.66, 0.17, 0.07], [0.57, 0.198, 0.122], [0.47, 0.212, 0.158], [0.385, 0.217, 0.169], [0.366, 0.214, 0.166],
    [0.364, 0.205, 0.156], [0.38, 0.2, 0.151], [0.5, 0.197, 0.147],
  ];
  bin.add(creased(sheet(24, rings.length - 1, (u, v) => {
    const [z, rx, ry] = rings[Math.round(v * (rings.length - 1))];
    const a = -0.12 + u * (Math.PI + 0.24), c = Math.cos(a), t = Math.sin(a);
    return [SEAT_X + rx * Math.sign(c) * Math.abs(c) ** 0.72, 0.886 + ry * Math.sign(t) * Math.abs(t) ** 0.62, z];
  }), 0.8), C.suede);
  bin.add(sheet(1, 1, (u, v) => [SEAT_X + 0.2 * (u * 2 - 1), 0.862, 0.36 + 0.15 * v]), C.deep);
  for (const s of SIDES) addVent(bin, facing([s * 0.632, 0.9, 0.45], s * -0.1, 0.16), 0.105, 0.058);
}

function addVent(bin: CabinBin, place: THREE.Matrix4, w: number, h: number): void {
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number): void =>
    bin.add(geo.translate(x, y, z).applyMatrix4(place), color);
  at(pad(w, h, 0.02, 0.014), 0, 0, 0, C.steel);
  at(pad(w - 0.012, h - 0.012, 0.02, 0.01), 0, 0, 0.0015, C.deep);
  for (let i = 0; i < 4; i++) at(pad(w - 0.018, 0.006, 0.012, 0.002, 0.002), 0, (i - 1.5) * (h - 0.018) / 4, 0.01, C.face);
  at(pad(0.012, 0.018, 0.014, 0.004), 0, 0, 0.014, C.silver);
}

/** The centre stack leans to the driver, as in the car it comes from. */
const STACK = facing([-0.03, 0.795, 0.4], 0.17, 0.2);

function addStack(bin: CabinBin): void {
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => geo.translate(x, y, z).applyMatrix4(STACK);
  bin.add(at(pad(0.302, 0.33, 0.1, 0.03, 0.012), 0, -0.02, -0.04), C.face);
  bin.add(at(pad(0.276, 0.304, 0.012, 0.018), 0, -0.02, 0.01), C.deep);
  for (const s of SIDES) addVent(bin, STACK.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.066, 0.092, 0.018)), 0.118, 0.062);
  // Plate units follow the picture: 520 px over 26 cm.
  const px = (x: number, y: number): Pt => [(x - 260) * 0.0005, 0.05 - y * 0.0005];
  bin.paint(at(sheet(1, 1, (u, v) => [(u - 0.5) * 0.26, 0.05 - 0.22 * v, 0]), 0, 0, 0.018), ART.plate);
  for (let i = 0; i < 4; i++) {
    const [x, y] = px(85 + i * 117, 118), up = i === 2 ? -1 : 1;
    bin.add(at(knob(0.0085, 0.008, 12), x, y, 0.021), C.steel);
    bin.add(at(pipe([[0, 0, 0], [0, up * 0.013, 0.024]], 0.0046, 1, 8), x, y, 0.022), C.silver);
    if (i === 3) for (const s of SIDES) bin.add(at(pad(0.004, 0.042, 0.03, 0.0015, 0.001), x + s * 0.014, y, 0.032), C.red);
  }
  for (const x of [100, 256]) {
    const [kx, ky] = px(x, 322);
    bin.add(at(knob(0.024, 0.024, 20), kx, ky, 0.028), C.foam);
    bin.add(at(pad(0.005, 0.02, 0.004, 0.001, 0.001), kx + 0.004, ky + 0.007, 0.041), C.lime);
  }
  const [sx, sy] = px(420, 322);
  bin.add(at(knob(0.033, 0.008, 24), sx, sy, 0.021), C.silver);
  bin.add(at(knob(0.026, 0.02, 24), sx, sy, 0.028), C.red);
}

/** The gauge stands on the dash between the wheel and the passenger, turned to the driver. */
const POD = facing([0.07, 1.012, 0.55], 0.3, 0.12);

function addPod(bin: CabinBin): void {
  const [w, h] = POD_SIZE;
  bin.add(pad(w + 0.016, h + 0.014, 0.03, 0.012, 0.004).translate(0, 0, -0.0165).applyMatrix4(POD), C.foam);
  for (const s of SIDES) bin.add(pad(0.012, 0.05, 0.02, 0.003, 0.002).translate(s * 0.05, -h / 2 - 0.02, -0.02).applyMatrix4(POD), C.silver);
}

/** `tail` takes what the mirror shows: the roof skin, the rear pillars and the shelf. */
function addPillarsAndRoof(bin: CabinBin, tail: CabinBin): void {
  const roof = (x: number, z: number): number => {
    const back = Math.max(0, -0.55 - z), front = Math.max(0, z + 0.4), a = Math.abs(x) / 0.5;
    const skin = 1.425 - 0.2 * front ** 2 - 0.02 * front - 0.13 * back ** 2 - 0.032 * a ** 2 - 0.062 * a ** 6;
    return THREE.MathUtils.lerp(skin, 1.38 - 0.136 * x ** 2, THREE.MathUtils.smoothstep(z, -0.25, 0.1));
  };
  tail.paint(sheet(16, 12, (u, v) => {
    const z = 0.12 - 1.42 * v, x = (0.5 - u) * 1.06;
    return [x, roof(x, z), z];
  }), ART.roof);
  bin.add(trimBar([[-0.51, 1.31, 0.107], [-0.42, 1.336, 0.1], [0, 1.37, 0.124], [0.42, 1.346, 0.098], [0.521, 1.302, 0.115]], 0.036, 0.02, [0, 1, 0.4], 30), C.foam);
  for (const s of SIDES) {
    // Every edge is a straight line in space, so the driver sees a straight pillar however far each end is. The top ends above the roof skin.
    const line = ([ax, ay, az]: Pt3, [bx, by, bz]: Pt3) => (v: number): Pt3 => [s * (ax + (bx - ax) * v), ay + (by - ay) * v, az + (bz - az) * v];
    const inner = line([0.718, 0.96, 0.6], [0.462, 1.409, -0.038]), outer = line([0.753, 0.9675, 0.57], [0.53, 1.393, -0.07]);
    bin.paint(sheet(8, 10, (u, v) => {
      const [ax, ay, az] = inner(v), [bx, by, bz] = outer(v), crown = 0.01 * Math.sin(Math.PI * u);
      return [ax + (bx - ax) * u - s * crown * 0.5, ay + (by - ay) * u, az + (bz - az) * u - crown];
    }), ART.body);
    const seal = (edge: (v: number) => Pt3, width: number): void => bin.add(trimBar([edge(0), edge(0.5), edge(1)], width, 0.01, [s, 0.35, 0.35], 6, 8), C.foam);
    seal(line([0.707, 0.96, 0.605], [0.466, 1.409, -0.033]), 0.02);
    seal(line([0.759, 0.9675, 0.575], [0.536, 1.393, -0.065]), 0.014);
    bin.add(trimBar([[s * 0.525, 1.335, 0.05], [s * 0.525, 1.34, -0.35], [s * 0.515, 1.335, -0.8], [s * 0.49, 1.3, -1.25]], 0.045, 0.03, [s, 0.5, 0], 10), C.foam);
    bin.paint(trimBar([[s * 0.715, 0.95, -0.66], [s * 0.665, 1.08, -0.66], [s * 0.61, 1.2, -0.655], [s * 0.525, 1.335, -0.64]], 0.11, 0.03, [s, 0.3, 0]), ART.body);
    tail.paint(trimBar([[s * 0.7, 0.95, -1.47], [s * 0.64, 1.12, -1.42], [s * 0.54, 1.29, -1.28]], 0.24, 0.03, [s, 0.4, 0]), ART.body);
  }
}

/** Roll cage of the race car: hoops and door cross. The front legs hide against the pillars, out of the driver's view. */
function addCage(bin: CabinBin): void {
  const tube = (points: readonly Pt3[], radius = 0.019, steps = 1, color: number = C.cage): void => bin.add(pipe(points, radius, steps, 10), color);
  for (const s of SIDES) {
    tube([[s * 0.625, 0.3, -0.8], [s * 0.625, 0.95, -0.8], [s * 0.57, 1.17, -0.8], [s * 0.455, 1.332, -0.8]], 0.02, 10);
    // Points close to both ends keep the curve straight between them, up the middle of the pillar.
    tube([[s * 0.66, 0.3, 0.44], [s * 0.673, 0.93, 0.47], [s * 0.6648, 0.95, 0.4462], [s * 0.5162, 1.31, 0.0181], [s * 0.508, 1.33, -0.006], [s * 0.478, 1.336, -0.12], [s * 0.455, 1.335, -0.8]], 0.0115, 36);
    tube([[s * 0.65, 0.74, 0.44], [s * 0.63, 0.42, -0.8]]);
    tube([[s * 0.65, 0.4, 0.44], [s * 0.63, 0.72, -0.8]]);
  }
  tube([[-0.455, 1.332, -0.8], [-0.2, 1.372, -0.8], [0.2, 1.372, -0.8], [0.455, 1.332, -0.8]], 0.02, 10);
  tube([[-0.61, 0.93, -0.8], [0.61, 0.93, -0.8]]);
  tube([[-0.61, 0.93, -0.8], [0.455, 1.332, -0.8]], 0.017);
}

/** Bare door skin below the rubber sill, as [half width, height]. */
const SILL: readonly Pt[] = [[0.735, 0.962], [0.716, 0.978], [0.694, 0.974], [0.684, 0.95], [0.686, 0.93]];
const SKIN: readonly Pt[] = [[0.688, 0.936], [0.684, 0.82], [0.682, 0.68], [0.686, 0.5], [0.692, 0.25]];

function addDoor(bin: CabinBin, s: number): void {
  const curve = (points: readonly Pt[]): THREE.SplineCurve => new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const run = (line: THREE.SplineCurve, u: number, v: number): Pt3 => {
    const { x, y } = line.getPoint(v);
    return [s * x, y, 0.62 - 1.75 * u];
  };
  const sill = curve(SILL), skin = curve(SKIN);
  bin.add(sheet(10, 8, (u, v) => run(sill, u, v)), C.foam);
  bin.paint(sheet(10, 10, (u, v) => run(skin, u, v)), ART.door);
  // Cloth loop to pull the door shut, held by two bolts.
  bin.add(trimBar([[s * 0.68, 0.862, 0.24], [s * 0.648, 0.848, 0.17], [s * 0.638, 0.838, 0.08], [s * 0.648, 0.848, -0.01], [s * 0.68, 0.862, -0.08]], 0.028, 0.006, [s, 0, 0], 14, 8), C.red);
  for (const z of [0.24, -0.08]) bin.add(knob(0.013, 0.01, 12).rotateY(-s * Math.PI / 2).translate(s * 0.674, 0.862, z), C.silver);
  // Kick panel between the door, the dash and the foot well.
  bin.add(sheet(2, 1, (u, v) => [s * (0.69 - 0.06 * u), 0.24 + 0.5 * v, 0.6 + 0.3 * u]), C.deep);
}

/** Seat spine from the front of the cushion to the head rest: [height, z, half width, bolster]. */
const SPINE: readonly (readonly [number, number, number, number])[] = [
  [0.4, 0.13, 0.23, 0.02], [0.45, 0.1, 0.25, 0.05], [0.445, -0.05, 0.255, 0.075], [0.43, -0.25, 0.255, 0.08], [0.47, -0.39, 0.24, 0.07],
  [0.62, -0.46, 0.235, 0.085], [0.8, -0.52, 0.25, 0.11], [0.95, -0.57, 0.265, 0.11], [1.03, -0.595, 0.2, 0.07], [1.08, -0.61, 0.15, 0.055], [1.2, -0.63, 0.13, 0.045], [1.235, -0.645, 0.1, 0.02],
];

function addSeat(bin: CabinBin, x: number): void {
  const path = new THREE.CatmullRomCurve3(SPINE.map(([y, z]) => new THREE.Vector3(0, y, z)));
  const sizes = new THREE.SplineCurve(SPINE.map(([, , half, bolster]) => new THREE.Vector2(half, bolster)));
  const at = (u: number, v: number, lift: number): Pt3 => {
    const p = path.getPoint(v), run = path.getTangent(v), { x: half, y: bolster } = sizes.getPoint(v);
    const side = u * 2 - 1, rise = lift + bolster * Math.abs(side) ** 3.2 - 0.05 * Math.max(0, Math.abs(side) - 0.9) / 0.1;
    return [x + side * half, p.y - run.z * rise, p.z + run.y * rise];
  };
  bin.add(sheet(14, 30, (u, v) => at(u, v, 0)), C.suede);
  bin.add(sheet(14, 1, (u, v) => at(u, 1, -0.05 * v)), C.suede);
  bin.paint(sheet(6, 26, (u, v) => at(0.75 - 0.5 * u, 0.96 - 0.92 * v, 0.005)), ART.seat);
  for (const s of SIDES) {
    bin.add(sheet(1, 30, (u, v) => at(0.5 + s * 0.5, v, -0.05 * u)), C.suede);
    bin.add(sheet(1, 26, (u, v) => at(0.5 + s * (0.25 + 0.014 * u), 0.04 + 0.92 * v, 0.008)), C.red);
    bin.add(sheet(1, 14, (u, v) => at(0.5 + s * (0.13 + 0.08 * u), 0.36 + 0.4 * v, 0.016)), C.red);
    bin.add(sheet(1, 1, (u, v) => at(0.5 + s * (0.125 + 0.09 * u), 0.52 + 0.025 * v, 0.02)), C.silver);
  }
  bin.add(pad(0.42, 0.44, 0.12, 0.04).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).translate(x, 0.33, -0.12), C.deep);
}

function addFloor(bin: CabinBin, tail: CabinBin): void {
  bin.add(sheet(8, 10, (u, v) => [(u * 2 - 1) * 0.7, 0.27 + 0.36 * Math.max(0, 1 - v * 6) ** 2, 0.86 - 2 * v]), C.carpet);
  bin.add(creased(sheet(12, 8, (u, v) => {
    const a = u * Math.PI, z = 0.52 - 1.6 * v;
    return [0.125 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5, 0.27 + 0.24 * Math.sin(a) ** 0.5 + 0.1 * Math.max(0, 1 - v * 4), z];
  }), 0.6), C.face);
  // Tall racing lever on a bare gate, with the hand brake standing behind it.
  bin.add(pad(0.13, 0.19, 0.012, 0.012).rotateX(-Math.PI / 2).translate(0, 0.525, 0.14), C.silver);
  bin.add(creased(new THREE.ConeGeometry(0.045, 0.06, 12, 1, true).translate(0, 0.56, 0.16)), C.red);
  bin.add(pipe([[0, 0.56, 0.16], [0.006, 0.75, 0.14]], 0.009, 2), C.silver);
  bin.add(new THREE.SphereGeometry(0.028, 16, 12).translate(0.007, 0.77, 0.139), C.lime);
  bin.add(pipe([[-0.055, 0.53, 0.02], [-0.06, 0.74, -0.03]], 0.0135, 2), C.foam);
  bin.add(new THREE.SphereGeometry(0.0145, 10, 8).translate(-0.06, 0.748, -0.032), C.red);
  for (const [x, w] of [[0.27, 0.055], [0.37, 0.06], [0.465, 0.045]]) {
    const place = facing([x, 0.42, 0.62], 0, 0.7);
    bin.add(pad(w, 0.085, 0.014, 0.008).applyMatrix4(place), C.silver);
    for (const y of [-0.022, 0, 0.022]) bin.add(pad(w - 0.018, 0.008, 0.004, 0.002, 0.001).translate(0, y, 0.008).applyMatrix4(place), C.deep);
  }
  // Rear seats are gone: a bulkhead and the parcel shelf close the cabin.
  bin.add(sheet(6, 1, (u, v) => [(u * 2 - 1) * 0.7, 0.25 + 0.71 * v, -1.12]), C.carpet);
  tail.paint(sheet(8, 6, (u, v) => [(u * 2 - 1) * (0.72 - 0.05 * v), 0.96 + 0.02 * Math.sin(Math.PI * v), -1.12 - 0.78 * v]), ART.body);
}

const MIRROR = facing([0, 1.272, 0.12], 0.33, -0.06);

function addMirror(bin: CabinBin): Mirror {
  bin.add(pad(0.258, 0.072, 0.022, 0.03, 0.006).translate(0, 0, -0.004).applyMatrix4(MIRROR), C.deep);
  bin.add(mirrorRim(0.25, 0.064, 0.025, 0.007, 0.013, 0).applyMatrix4(MIRROR), C.foam);
  bin.add(pipe([[0, 1.29, 0.135], [0, 1.355, 0.15]], 0.011, 2), C.foam);
  const place = MIRROR.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0085));
  return mirror({ wide: 0.245, tall: 0.059, corner: 0.0225, place, aim: [0, -0.04, -1], view: 43, clear: 1, drop: 0.1 });
}

/** The housing belongs to the imported body, whose flat back takes a deep rim with the glass loose in it. */
function addDoorMirror(bin: CabinBin, s: number): Mirror {
  const housing = facing([s * 0.9, 1.012, 0.35], -s * 0.464);
  bin.add(mirrorRim(0.172, 0.086, 0.024, 0.013, 0.02).applyMatrix4(housing), C.foam);
  bin.add(pad(0.176, 0.09, 0.004, 0.024, 0.001).applyMatrix4(housing), C.deep);
  // The driver has turned the glass inside its housing, so it stands closer to the rim on the side of the car.
  const place = housing.multiply(new THREE.Matrix4().makeRotationY(-s * 0.06).setPosition(0, 0, 0.0085));
  return mirror({ wide: 0.165, tall: 0.079, corner: 0.021, place, aim: [s * 0.14, -0.088, -1], view: 34, outside: true });
}

/** Wish ribbons tied to the mirror, as in half the cars of the country. They hang from the origin. */
function ribbons(material: THREE.Material): THREE.Mesh {
  const bin = new CabinBin();
  for (const [i, color] of [0x4fe07c, 0xffd84a, 0x4aa8ff, 0xff4a60, 0xffffff].entries()) {
    const long = 0.07 + 0.014 * (i * 3 % 4), lean = (i - 2) * 0.0092, wave = i * 1.9;
    bin.add(sheet(1, 9, (u, v) => [lean * (0.35 + v * 1.7) + (u - 0.5) * 0.0105 + 0.004 * Math.sin(v * 5 + wave), -0.006 - long * v, 0.007 * Math.sin(v * 6 + wave) + (i - 2) * 0.0016]), color);
  }
  bin.add(new THREE.SphereGeometry(0.008, 10, 8).scale(1.25, 0.8, 1), 0xf5f2ea);
  return solid(bin, material);
}

const RIM = 0.19;

function buildWheel(material: THREE.Material): THREE.Mesh {
  const bin = new CabinBin();
  const arc = (from: number, sweep: number, r: number, tube: number, color: number, sides = 10): void =>
    bin.add(new THREE.TorusGeometry(r, tube, sides, Math.max(4, Math.round(48 * sweep / (Math.PI * 2))), sweep).rotateZ(from), color);
  arc(0, Math.PI * 2, RIM, 0.0148, C.suede);
  arc(0, Math.PI * 2, RIM - 0.0142, 0.0022, C.red, 5);
  arc(Math.PI / 2 - 0.075, 0.15, RIM, 0.0157, C.red);
  for (const s of SIDES) arc(s > 0 ? 0.3 : Math.PI - 0.8, 0.5, RIM - 0.001, 0.0182, C.face);

  // Drilled plates, dished from the rim down to the hub.
  const arm = (angle: number, wide: number, narrow: number): void => {
    const from = 0.034, to = RIM - 0.006, plate = new THREE.Shape([
      new THREE.Vector2(from, -wide), new THREE.Vector2(to, -narrow), new THREE.Vector2(to, narrow), new THREE.Vector2(from, wide),
    ]);
    for (const [at, r] of [[0.083, 0.42], [0.114, 0.42], [0.143, 0.4]]) {
      const radius = THREE.MathUtils.lerp(wide, narrow, (at - from) / (to - from)) * r * 1.25;
      plate.holes.push(new THREE.Path().absarc(at, 0, radius, 0, Math.PI * 2, true));
    }
    const geo = new THREE.ExtrudeGeometry(plate, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0014, bevelSize: 0.0014, bevelSegments: 1, curveSegments: 8 });
    bin.add(creased(openBack(geo).translate(0, 0, -0.002).rotateY(-0.17).translate(0, 0, -0.03).rotateZ(angle)), C.silver);
  };
  arm(0.06, 0.02, 0.0165);
  arm(Math.PI - 0.06, 0.02, 0.0165);
  arm(-Math.PI / 2, 0.021, 0.0165);
  bin.add(knob(0.058, 0.014, 28).translate(0, 0, -0.018), C.foam);
  for (let i = 0; i < 6; i++) bin.add(knob(0.0052, 0.005, 8).translate(0.047 * Math.cos(i * Math.PI / 3 + 0.5), 0.047 * Math.sin(i * Math.PI / 3 + 0.5), -0.009), C.silver);
  bin.add(knob(0.039, 0.016, 28).translate(0, 0, -0.006), C.deep);
  bin.paint(sheet(1, 1, (u, v) => [(u - 0.5) * 0.066, (0.5 - v) * 0.066, 0.0026]), ART.hub);
  for (const s of SIDES) bin.add(pad(0.05, 0.062, 0.005, 0.014, 0.0015).rotateY(s * 0.2).translate(s * 0.116, 0.026, -0.04), C.foam);
  bin.add(new THREE.CylinderGeometry(0.03, 0.045, 0.18, 14).rotateX(Math.PI / 2).translate(0, 0, -0.12), C.deep);
  return solid(bin, material);
}

function addColumn(bin: CabinBin): void {
  bin.add(pad(0.105, 0.09, 0.17, 0.03, 0.01).applyMatrix4(facing([SEAT_X, 0.832, 0.345], 0, 0.42)), C.foam);
}

export function buildBavarianCabin(): Cabin {
  const root = new THREE.Group();
  root.name = 'cabin';
  const art = bavarianArt();
  const material = cabinMaterial([1.4, 0.13, -1.38, 0.55], art.sheet);
  const bin = new CabinBin(), tail = new CabinBin();
  // Nearest parts first, so they hide the shading of the ones behind.
  addCage(bin);
  addColumn(bin);
  addStack(bin);
  addPod(bin);
  addDash(bin);
  addPillarsAndRoof(bin, tail);
  for (const s of SIDES) {
    addDoor(bin, s);
    addSeat(bin, s * SEAT_X);
  }
  addFloor(bin, tail);
  const mirrors = [addMirror(bin), ...SIDES.map(s => addDoorMirror(bin, s))];
  const place = facing([SEAT_X, 0.918, 0.478], 0, 0.27);
  const front = new THREE.Group();
  front.add(solid(bin, material));
  root.add(front, solid(tail, material));

  const wheel = new THREE.Group();
  wheel.name = 'wheel';
  wheel.add(buildWheel(material));
  const column = new THREE.Group();
  column.applyMatrix4(facing([SEAT_X, 0.893, 0.2], 0, 0.42));
  column.add(wheel);

  const panel = cluster();
  panel.root.applyMatrix4(place);
  const charm = new THREE.Group();
  charm.position.set(0, 1.236, 0.118);
  charm.add(ribbons(material));
  const screen = windscreen(), gauge = pod();
  gauge.root.applyMatrix4(POD);
  front.add(...mirrors.flatMap(({ glass, camera }) => [glass, camera]), column, panel.root, gauge.root, charm, ...screen.meshes);
  // Meshes only: the order of a Group outranks the order of every mesh outside it.
  root.traverse(part => { if (part instanceof THREE.Mesh && part.renderOrder === 0) part.renderOrder = CABIN_ORDER; });

  const swing = new THREE.Vector2();
  return {
    root, front, eye: new THREE.Vector3(SEAT_X, 1.175, -0.27), mirrors, dress: art.dress,
    update: frame => {
      const { dt, steer, side, push } = frame;
      wheel.rotation.z += (steer * 4.2 - wheel.rotation.z) * (1 - Math.exp(-14 * dt));
      panel.show(frame);
      gauge.show(frame);
      screen.show(frame);
      const step = Math.min(dt, 0.05), hang = charm.rotation;
      swing.x += (3 * side - 60 * hang.z - 3.4 * swing.x) * step;
      swing.y += (-3 * push - 60 * hang.x - 3.4 * swing.y) * step;
      hang.z = THREE.MathUtils.clamp(hang.z + swing.x * step, -0.8, 0.8);
      hang.x = THREE.MathUtils.clamp(hang.x + swing.y * step, -0.6, 0.6);
    },
  };
}
