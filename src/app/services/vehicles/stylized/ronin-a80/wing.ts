import * as THREE from 'three';
import { Pt3 } from '../types';
import { PartBin, loftSurface } from '../kit';
import { C } from '../passenger/materials';

function facingIn(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = geo.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  const n = geo.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return geo;
}

/** Wing centre line, right half: leg foot sunk in the deck, swept back up to the blade corner, then across. */
const WING_PATH: readonly Pt3[] = [
  [0.74, 0.95, -1.8], [0.745, 1.08, -1.9], [0.75, 1.22, -2.02], [0.725, 1.31, -2.1], [0.56, 1.33, -2.13], [0, 1.335, -2.14],
];
const WING_SAMPLES = 30;
const WING_SECTION = 10;
const LEG_CHORD_FOOT = 0.3;
const LEG_CHORD_TOP = 0.16;
const BLADE_CHORD = 0.22;
const LEG_THICK = 0.055;
const BLADE_THICK = 0.042;

/** Rear wing: one rounded section swept along an inverted U, so legs and blade are a single smooth part. */
export function addWing(body: PartBin): void {
  const pts = [...WING_PATH, ...WING_PATH.slice(0, -1).reverse().map(([x, y, z]): Pt3 => [-x, y, z])];
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const rows: Pt3[][] = [];
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= WING_SAMPLES; i++) {
    const u = i / WING_SAMPLES;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const chordDir = zAxis.clone().addScaledVector(t, -zAxis.dot(t)).normalize();
    const thickDir = new THREE.Vector3().crossVectors(t, chordDir).normalize();
    const blade = THREE.MathUtils.smoothstep(WING_PATH[3][0] - Math.abs(p.x), 0, 0.12);
    const leg = THREE.MathUtils.lerp(LEG_CHORD_FOOT, LEG_CHORD_TOP, THREE.MathUtils.smoothstep(p.y, WING_PATH[0][1], WING_PATH[3][1]));
    const chord = THREE.MathUtils.lerp(leg, BLADE_CHORD, blade) / 2;
    const thick = THREE.MathUtils.lerp(LEG_THICK, BLADE_THICK, blade) / 2;
    const row: Pt3[] = [];
    for (let k = 0; k < WING_SECTION; k++) {
      const a = (k / WING_SECTION) * Math.PI * 2;
      const c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6 * chord;
      const h = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.6 * thick;
      const q = p.clone().addScaledVector(chordDir, c).addScaledVector(thickDir, h);
      row.push([q.x, q.y, q.z]);
    }
    rows.push([...row, row[0]]);
  }
  const geo = loftSurface(rows);
  const n = geo.getAttribute('normal');
  const outward = new THREE.Vector3(n.getX(0), n.getY(0), n.getZ(0)).dot(new THREE.Vector3(...rows[0][0]).sub(curve.getPointAt(0)));
  body.add(outward >= 0 ? geo : facingIn(geo), C.paint);
}
