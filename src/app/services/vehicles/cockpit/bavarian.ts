import * as THREE from 'three';
import { PartBin, loftSurface } from '../stylized/kit';
import { Pt, Pt3, SIDES } from '../stylized/types';
import { CABIN_ORDER, Cabin, cabinMaterial, creased, facing, knob, openDeck, pad, pipe, sheet, solid, trimBar } from './cabin-kit';
import { DialFace, dialTexture, facePlane, needle } from './dials';

const C = {
  soft: 0x3a4150, face: 0x4a5364, deep: 0x191e29, lining: 0x9aa3b2, carpet: 0x2a303d,
  silver: 0xb4bcc9, steel: 0x7f8999, blue: 0x4669a6, sky: 0x62aee6, red: 0xd63a31,
  cage: 0xc6ccd7, amber: 0xffab3d,
} as const;

const SEAT_X = 0.37;
const BAVARIAN_SPEED: DialFace = { max: 300, step: 10, label: 5, red: 260, unit: 'km/h' };
const BAVARIAN_REVS: DialFace = { max: 9, step: 0.5, label: 2, red: 7.8, unit: 'x1000' };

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

function addDash(bin: PartBin): void {
  const columns = Array.from({ length: 25 }, (_, i) => (i / 12 - 1) * 0.72);
  for (const s of SIDES) columns.push(SEAT_X + s * WELL, SEAT_X + s * (WELL - 0.001));
  columns.sort((a, b) => a - b);
  bin.add(creased(loftSurface(Array.from({ length: 31 }, (_, j) => columns.map(x => dash(x, j / 30)))), 0.9), C.soft);
  const strip = (from: number, to: number, v0: number, v1: number, lift: number, color: number): void =>
    bin.add(sheet(12, 2, (u, v) => dash(from + (to - from) * u, v0 + (v1 - v0) * v, lift + 0.004 * Math.sin(Math.PI * v))), color);
  for (const [from, to] of [[-0.715, -0.17], [0.17, 0.715]]) {
    strip(from, to, 0.595, 0.655, 0.004, C.silver);
    strip(from, to, 0.662, 0.676, 0.004, C.blue);
  }
  strip(-0.64, -0.2, 0.71, 0.9, 0.008, C.face);
  bin.add(pad(0.075, 0.016, 0.014, 0.006).applyMatrix4(facing([-0.42, 0.775, 0.435], 0, 0.1)), C.deep);

  // The binnacle: over the cluster, round the lip and back in to the dial plane.
  const rings: readonly (readonly [number, number, number])[] = [
    [0.66, 0.17, 0.07], [0.57, 0.194, 0.092], [0.47, 0.206, 0.108], [0.385, 0.21, 0.118], [0.367, 0.207, 0.114],
    [0.367, 0.197, 0.103], [0.385, 0.193, 0.099], [0.5, 0.19, 0.095],
  ];
  bin.add(creased(sheet(20, rings.length - 1, (u, v) => {
    const [z, rx, ry] = rings[Math.round(v * (rings.length - 1))];
    const a = -0.12 + u * (Math.PI + 0.24), c = Math.cos(a), s = Math.sin(a);
    return [SEAT_X + rx * Math.sign(c) * Math.abs(c) ** 0.75, 0.886 + ry * Math.sign(s) * Math.abs(s) ** 0.7, z];
  }), 0.8), C.soft);
  bin.add(sheet(1, 1, (u, v) => [SEAT_X + 0.196 * (u * 2 - 1), 0.872, 0.37 + 0.14 * v]), C.deep);

  for (const s of SIDES) addVent(bin, facing([s * 0.625, 0.9, 0.452], s * -0.1, 0.16), 0.115, 0.058);
}

function addVent(bin: PartBin, place: THREE.Matrix4, w: number, h: number): void {
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number): void =>
    bin.add(geo.translate(x, y, z).applyMatrix4(place), color);
  at(pad(w, h, 0.02, 0.014), 0, 0, 0, C.steel);
  at(pad(w - 0.012, h - 0.012, 0.02, 0.01), 0, 0, 0.0015, C.deep);
  for (let i = 0; i < 4; i++) at(pad(w - 0.018, 0.006, 0.012, 0.002, 0.002), 0, (i - 1.5) * (h - 0.018) / 4, 0.01, C.face);
  at(pad(0.012, 0.018, 0.014, 0.004), 0, 0, 0.014, C.silver);
}

/** The centre stack leans to the driver, as in the car it comes from. */
const STACK = facing([0.005, 0.795, 0.4], 0.17, 0.2);

function addStack(bin: PartBin): void {
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number): void =>
    bin.add(geo.translate(x, y, z).applyMatrix4(STACK), color);
  at(pad(0.302, 0.33, 0.1, 0.03, 0.012), 0, -0.02, -0.04, C.face);
  at(pad(0.272, 0.3, 0.012, 0.018), 0, -0.02, 0.01, C.deep);
  for (const s of SIDES) addVent(bin, STACK.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.066, 0.092, 0.018)), 0.118, 0.062);
  at(pad(0.022, 0.016, 0.014, 0.004), 0, 0.045, 0.02, C.red);
  at(pad(0.248, 0.078, 0.014, 0.008), 0, -0.006, 0.016, C.face);
  for (const s of SIDES) at(knob(0.011, 0.016, 12), s * 0.108, -0.006, 0.03, C.silver);
  for (const x of [-0.082, 0, 0.082]) {
    at(knob(0.027, 0.012, 20), x, -0.082, 0.02, C.steel);
    at(knob(0.021, 0.026, 20), x, -0.082, 0.03, C.soft);
    at(pad(0.004, 0.016, 0.004, 0.001, 0.001), x, -0.074, 0.044, C.amber);
  }
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.05, start = i === 0;
    at(pad(0.036, 0.034, 0.012, 0.006), x, -0.142, 0.016, start ? C.red : C.face);
    if (!start) at(pipe([[0, 0, 0], [0, 0.012, 0.018]], 0.0042, 1, 6), x, -0.146, 0.022, C.silver);
  }
}

function addPillarsAndRoof(bin: PartBin): void {
  const roof = (x: number, z: number, drop: number): number => {
    const back = Math.max(0, -0.55 - z), front = Math.max(0, z + 0.4), a = Math.abs(x) / 0.5;
    return 1.45 - drop - 0.2 * front ** 2 - 0.02 * front - 0.13 * back ** 2 - 0.032 * a ** 2 - 0.062 * a ** 6;
  };
  bin.add(sheet(16, 12, (u, v) => {
    const x = (u * 2 - 1) * 0.52, z = 0.1 - 1.4 * v;
    return [x, roof(x, z, 0.03), z];
  }), C.lining);
  bin.add(trimBar([[-0.568, 1.268, 0.16], [-0.545, 1.302, 0.115], [-0.42, 1.342, 0.108], [0, 1.366, 0.135], [0.42, 1.342, 0.108], [0.545, 1.302, 0.115], [0.568, 1.268, 0.16]], 0.075, 0.03, [0, 1, 0.4], 30), C.lining);
  for (const s of SIDES) {
    bin.add(trimBar([[s * 0.72, 0.96, 0.6], [s * 0.682, 1.052, 0.482], [s * 0.636, 1.142, 0.362], [s * 0.584, 1.232, 0.232], [s * 0.53, 1.325, 0.07], [s * 0.505, 1.342, 0.0]], 0.135, 0.034, [s, 0.35, 0.35], 14), C.lining);
    bin.add(trimBar([[s * 0.515, 1.335, 0.05], [s * 0.515, 1.34, -0.35], [s * 0.505, 1.335, -0.8], [s * 0.49, 1.3, -1.25]], 0.06, 0.034, [s, 0.5, 0], 10), C.lining);
    bin.add(trimBar([[s * 0.715, 0.95, -0.66], [s * 0.665, 1.08, -0.66], [s * 0.61, 1.2, -0.655], [s * 0.525, 1.335, -0.64]], 0.11, 0.03, [s, 0.3, 0]), C.lining);
    bin.add(trimBar([[s * 0.7, 0.95, -1.47], [s * 0.64, 1.12, -1.42], [s * 0.54, 1.29, -1.28]], 0.24, 0.03, [s, 0.4, 0]), C.lining);
    const visor = pad(0.34, 0.12, 0.018, 0.03).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.2)).translate(s * 0.27, 1.362, 0.02);
    bin.add(visor, C.steel);
    addCage(bin, s);
  }
  bin.add(pipe([[-0.45, 1.33, -0.8], [-0.2, 1.372, -0.8], [0.2, 1.372, -0.8], [0.45, 1.33, -0.8]], 0.019, 10), C.cage);
  bin.add(pipe([[-0.6, 0.93, -0.8], [0.6, 0.93, -0.8]], 0.019, 1), C.cage);
  bin.add(pipe([[-0.6, 0.93, -0.8], [0.45, 1.33, -0.8]], 0.016, 1), C.cage);
}

function addCage(bin: PartBin, s: number): void {
  bin.add(pipe([[s * 0.62, 0.35, -0.8], [s * 0.62, 0.95, -0.8], [s * 0.565, 1.17, -0.8], [s * 0.45, 1.33, -0.8]], 0.019, 10), C.cage);
  bin.add(pipe([[s * 0.45, 1.33, -0.8], [s * 0.475, 1.318, -0.35], [s * 0.5, 1.305, -0.02], [s * 0.573, 1.21, 0.17], [s * 0.668, 1.04, 0.4], [s * 0.69, 0.9, 0.47]], 0.013, 20), C.cage);
}

/** Door card section from the window sill down, as [half width, height]. */
const DOOR: readonly Pt[] = [
  [0.735, 0.965], [0.712, 0.976], [0.688, 0.966], [0.678, 0.93], [0.682, 0.87], [0.684, 0.81],
  [0.655, 0.772], [0.622, 0.76], [0.612, 0.735], [0.626, 0.705], [0.664, 0.68], [0.676, 0.6], [0.684, 0.42], [0.69, 0.24],
];
const doorCurve = new THREE.SplineCurve(DOOR.map(([x, y]) => new THREE.Vector2(x, y)));

function addDoor(bin: PartBin, s: number): void {
  const door = (z: number, v: number, lift = 0): Pt3 => {
    const { x, y } = doorCurve.getPoint(v);
    const arm = THREE.MathUtils.smoothstep(z, 0.12, 0.38);
    return [s * (x + (0.672 - x) * arm * THREE.MathUtils.smoothstep(v, 0.38, 0.5) - lift), y, z];
  };
  bin.add(creased(sheet(18, 26, (u, v) => door(0.62 - 1.75 * u, v)), 0.9), C.soft);
  const patch = (z0: number, z1: number, v0: number, v1: number, lift: number, color: number): void =>
    bin.add(sheet(6, 6, (u, v) => door(z0 + (z1 - z0) * u, v0 + (v1 - v0) * v, lift)), color);
  patch(0.3, -0.72, 0.21, 0.4, 0.004, C.blue);
  patch(0.34, -0.72, 0.185, 0.2, 0.006, C.silver);
  bin.add(pipe([[s * 0.672, 0.862, 0.18], [s * 0.645, 0.868, 0.15], [s * 0.645, 0.868, 0.05], [s * 0.672, 0.862, 0.02]], 0.009, 8), C.silver);
  for (const z of [-0.05, -0.12]) bin.add(pad(0.024, 0.05, 0.01, 0.005).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).translate(s * 0.638, 0.77, z), C.steel);
  // Kick panel between the door, the dash and the foot well.
  bin.add(sheet(2, 1, (u, v) => [s * (0.69 - 0.06 * u), 0.24 + 0.5 * v, 0.6 + 0.3 * u]), C.deep);
  const ring = new THREE.TorusGeometry(0.075, 0.007, 6, 24).rotateY(Math.PI / 2).translate(s * 0.672, 0.55, 0.22);
  bin.add(ring, C.steel);
  bin.add(new THREE.CircleGeometry(0.073, 24).rotateY(-s * Math.PI / 2).translate(s * 0.67, 0.55, 0.22), C.deep);
  // Sail panel in the corner between the pillar, the sill and the mirror.
  bin.add(creased(sheet(3, 3, (u, v) => [s * (0.722 - 0.05 * v * u), 0.968 + 0.1 * v * u, 0.52 - 0.2 * u])), C.soft);
}

/** Seat spine from the front of the cushion to the head rest: [height, z, half width, bolster]. */
const SPINE: readonly (readonly [number, number, number, number])[] = [
  [0.4, 0.13, 0.23, 0.02], [0.45, 0.1, 0.25, 0.05], [0.445, -0.05, 0.255, 0.075], [0.43, -0.25, 0.255, 0.08], [0.47, -0.39, 0.24, 0.07],
  [0.62, -0.46, 0.235, 0.085], [0.8, -0.52, 0.25, 0.11], [0.95, -0.57, 0.265, 0.11], [1.03, -0.595, 0.2, 0.07], [1.08, -0.61, 0.15, 0.055], [1.2, -0.63, 0.13, 0.045], [1.235, -0.645, 0.1, 0.02],
];

function addSeat(bin: PartBin, x: number): void {
  const path = new THREE.CatmullRomCurve3(SPINE.map(([y, z]) => new THREE.Vector3(0, y, z)));
  const sizes = new THREE.SplineCurve(SPINE.map(([, , half, bolster]) => new THREE.Vector2(half, bolster)));
  const at = (u: number, v: number, lift: number): Pt3 => {
    const p = path.getPoint(v), run = path.getTangent(v), { x: half, y: bolster } = sizes.getPoint(v);
    const side = u * 2 - 1, rise = lift + bolster * Math.abs(side) ** 3.2 - 0.05 * Math.max(0, Math.abs(side) - 0.9) / 0.1;
    return [x + side * half, p.y - run.z * rise, p.z + run.y * rise];
  };
  bin.add(sheet(14, 30, (u, v) => at(u, v, 0)), C.soft);
  bin.add(sheet(14, 30, (u, v) => at(u, v, -0.05)), C.deep);
  bin.add(sheet(14, 1, (u, v) => at(u, 1, -0.05 * v)), C.soft);
  bin.add(sheet(6, 26, (u, v) => at(0.26 + 0.48 * u, 0.04 + 0.9 * v, 0.005)), C.blue);
  for (const s of SIDES) {
    bin.add(sheet(1, 30, (u, v) => at(0.5 + s * 0.5, v, -0.05 * u)), C.soft);
    bin.add(sheet(1, 26, (u, v) => at(0.5 + s * (0.245 + 0.018 * u), 0.04 + 0.9 * v, 0.008)), C.silver);
    bin.add(sheet(1, 14, (u, v) => at(0.5 + s * (0.13 + 0.09 * u), 0.36 + 0.36 * v, 0.016)), C.red);
  }
  bin.add(pad(0.42, 0.44, 0.12, 0.04).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).translate(x, 0.33, -0.12), C.deep);
}

function addFloor(bin: PartBin): void {
  bin.add(sheet(8, 10, (u, v) => [(u * 2 - 1) * 0.7, 0.27 + 0.36 * Math.max(0, 1 - v * 6) ** 2, 0.86 - 2 * v]), C.carpet);
  bin.add(creased(sheet(12, 8, (u, v) => {
    const a = u * Math.PI, z = 0.52 - 1.6 * v;
    return [0.125 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5, 0.27 + 0.24 * Math.sin(a) ** 0.5 + 0.1 * Math.max(0, 1 - v * 4), z];
  }), 0.6), C.face);
  // Shifter: boot, lever and a silver-ringed ball; hand brake behind it.
  bin.add(creased(new THREE.ConeGeometry(0.062, 0.1, 10, 1, true).translate(0, 0.565, 0.16)), C.deep);
  bin.add(pipe([[0, 0.56, 0.16], [0.006, 0.7, 0.15]], 0.008, 2), C.silver);
  bin.add(new THREE.SphereGeometry(0.029, 16, 12).translate(0.007, 0.722, 0.149), C.deep);
  bin.add(new THREE.TorusGeometry(0.02, 0.005, 6, 16).rotateX(Math.PI / 2).translate(0.007, 0.697, 0.149), C.sky);
  bin.add(pipe([[-0.05, 0.53, -0.34], [-0.05, 0.6, -0.12]], 0.014, 2), C.soft);
  bin.add(new THREE.SphereGeometry(0.013, 10, 8).translate(-0.05, 0.606, -0.105), C.red);
  for (const [x, w] of [[0.27, 0.055], [0.37, 0.06], [0.465, 0.045]]) {
    bin.add(pad(w, 0.085, 0.014, 0.008).applyMatrix4(facing([x, 0.42, 0.62], 0, 0.7)), C.silver);
  }
  // Rear seats are gone: a bulkhead and the parcel shelf close the cabin.
  bin.add(sheet(6, 1, (u, v) => [(u * 2 - 1) * 0.7, 0.25 + 0.71 * v, -1.12]), C.carpet);
  bin.add(sheet(8, 6, (u, v) => [(u * 2 - 1) * (0.72 - 0.05 * v), 0.96 + 0.02 * Math.sin(Math.PI * v), -1.12 - 0.78 * v]), C.soft);
}

function addMirror(bin: PartBin): void {
  bin.add(pad(0.235, 0.066, 0.026, 0.026, 0.008).applyMatrix4(MIRROR), C.soft);
  bin.add(pipe([[0, 1.29, 0.135], [0, 1.355, 0.15]], 0.011, 2), C.soft);
}

const MIRROR = facing([0, 1.283, 0.125], 0.33, -0.06);
const MIRROR_BANDS = [0x4c566c, 0x4c566c, 0x4c566c, 0x4f8290, 0x4f8290, 0xe9e6da, 0x93c0e6, 0x93c0e6, 0x7fb2e0];

/** shortcut: a painted road and sky, not a real reflection; render the rear view here if the player must see cops in it. */
function mirrorView(): THREE.BufferGeometry {
  const glass = sheet(8, 8, (u, v) => {
    const y = v * 2 - 1;
    return [(u * 2 - 1) * 0.106 * (1 - 0.12 * y ** 4), y * 0.0255, 0.0135];
  });
  const colors = MIRROR_BANDS.flatMap(hex => Array.from({ length: 9 }, () => new THREE.Color(hex).toArray()).flat());
  glass.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return glass.applyMatrix4(MIRROR);
}

const RIM = 0.178;

function buildWheel(material: THREE.Material): THREE.Mesh {
  const bin = new PartBin();
  const arc = (from: number, sweep: number, r: number, tube: number, color: number): void =>
    bin.add(new THREE.TorusGeometry(r, tube, 10, Math.max(4, Math.round(44 * sweep / (Math.PI * 2))), sweep).rotateZ(from), color);
  arc(0, Math.PI * 2, RIM, 0.0148, C.soft);
  for (const s of SIDES) {
    const thumb = s > 0 ? 0.42 : Math.PI - 0.42 - 0.5;
    arc(thumb, 0.5, RIM - 0.001, 0.0178, C.face);
    const stitch = s > 0 ? -0.12 : Math.PI - 0.38;
    for (const [i, color] of [C.sky, C.blue, C.red].entries()) arc(stitch + 0.17 * i, 0.07, RIM - 0.0005, 0.0156, color);
  }
  arc(Math.PI / 2 - 0.07, 0.14, RIM, 0.0156, C.red);

  const spoke = (points: readonly Pt3[], width: number, color: number, depth = 0.014): void =>
    bin.add(trimBar(points, width, depth, [0, 0, 1], 8, 8), color);
  for (const s of SIDES) {
    spoke([[s * 0.045, 0.0, 0.006], [s * 0.1, 0.004, -0.006], [s * (RIM - 0.006), 0.012, -0.002]], 0.05, C.soft);
    spoke([[s * 0.062, 0.001, 0.0145], [s * 0.1, 0.004, 0.003], [s * 0.15, 0.009, 0.006]], 0.024, C.silver, 0.006);
    spoke([[s * 0.02, -0.04, 0.006], [s * 0.032, -0.1, -0.006], [s * 0.044, -RIM + 0.012, -0.002]], 0.026, C.soft);
    bin.add(pad(0.02, 0.013, 0.008, 0.004, 0.002).translate(s * 0.088, 0.004, 0.012), C.deep);
  }
  const boss = new THREE.CylinderGeometry(0.056, 0.066, 0.034, 28, 1, true).rotateX(Math.PI / 2);
  bin.add(creased(boss.scale(1.06, 0.95, 1)), C.soft);
  bin.add(new THREE.SphereGeometry(0.0565, 28, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1.06, 0.95, 0.22).translate(0, 0, 0.0168), C.face);
  bin.add(new THREE.TorusGeometry(0.021, 0.0022, 6, 24).translate(0, 0, 0.0285), C.silver);
  bin.add(new THREE.CylinderGeometry(0.03, 0.045, 0.2, 14).rotateX(Math.PI / 2).translate(0, 0, -0.115), C.deep);
  return solid(bin, material);
}

function addColumn(bin: PartBin): void {
  bin.add(pad(0.105, 0.09, 0.17, 0.03, 0.01).applyMatrix4(facing([SEAT_X, 0.845, 0.33], 0, 0.42)), C.soft);
  for (const s of SIDES) bin.add(pipe([[SEAT_X + s * 0.04, 0.855, 0.3], [SEAT_X + s * 0.12, 0.872, 0.285], [SEAT_X + s * 0.165, 0.88, 0.28]], 0.008, 6), C.deep);
}

export function buildBavarianCabin(): Cabin {
  const root = new THREE.Group();
  root.name = 'cabin';
  const material = cabinMaterial([1.4, 0.13, -1.38, 0.55]);
  const bin = new PartBin();
  addDash(bin);
  addStack(bin);
  addColumn(bin);
  addPillarsAndRoof(bin);
  for (const s of SIDES) {
    addDoor(bin, s);
    addSeat(bin, s * SEAT_X);
  }
  addFloor(bin);
  addMirror(bin);
  root.add(solid(bin, material));

  const wheel = new THREE.Group();
  wheel.add(buildWheel(material));
  const column = new THREE.Group();
  column.applyMatrix4(facing([SEAT_X, 0.893, 0.195], 0, 0.42));
  column.add(wheel);

  const dials = new THREE.MeshBasicMaterial({ map: dialTexture(BAVARIAN_SPEED, BAVARIAN_REVS) });
  const cluster = new THREE.Group();
  cluster.applyMatrix4(facing([SEAT_X, 0.918, 0.478], 0, 0.27));
  cluster.add(new THREE.Mesh(facePlane(0.336, 0.105, [0, 0, 1024, 320]), dials));
  const display = new THREE.Mesh(facePlane(0.172, 0.057, [16, 336, 480, 160]).translate(0, -0.006, 0.0238).applyMatrix4(STACK), dials);
  const hand = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
  const [speedNeedle, revNeedle] = [340, 684].map(px => {
    const pivot = needle(0.039, hand);
    pivot.position.set((px / 1024 - 0.5) * 0.336, 0, 0.002);
    cluster.add(pivot);
    return pivot;
  });
  const mirror = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  root.add(new THREE.Mesh(mirrorView(), mirror), openDeck(0.755, 0.72, 0.9, -1.2), column, cluster, display);
  // Meshes only: the order of a Group outranks the order of every mesh outside it.
  root.traverse(part => { if (part instanceof THREE.Mesh && part.renderOrder === 0) part.renderOrder = CABIN_ORDER; });
  return {
    root, eye: new THREE.Vector3(SEAT_X, 1.175, -0.34), wheel, speedNeedle, revNeedle, dials, mirror,
    speedMax: BAVARIAN_SPEED.max, revMax: BAVARIAN_REVS.max * 1000,
  };
}
