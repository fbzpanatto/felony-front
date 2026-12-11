import { Euler, Matrix4, Vector3 } from 'three';
import { OBB } from 'three/examples/jsm/math/OBB.js';
import { Vehicle } from '../../models/vehicle';
import { checkOBBCollision } from '../../models/utils';
import { SEMI_CAB_BOX, SEMI_SUPPORTS, SEMI_TRAILER_BOGIE_BOX, SEMI_TRAILER_CLEARANCE, SEMI_TRAILER_LEN, TrailerPart } from '../vehicles/stylized/semi/rig';
import { CONFIG } from '../../models/constants';

const { wid, hgt } = CONFIG.VEHICLES.semi;
const bogie = SEMI_TRAILER_BOGIE_BOX;
const parts: readonly TrailerPart[] = [
  { center: [0, (hgt + SEMI_TRAILER_CLEARANCE) / 2, 0], size: [wid, hgt - SEMI_TRAILER_CLEARANCE, SEMI_TRAILER_LEN] },
  { center: [0, SEMI_TRAILER_CLEARANCE / 2, bogie.z], size: [wid, SEMI_TRAILER_CLEARANCE, 2 * bogie.halfLen] },
  ...SEMI_SUPPORTS,
];

const pose = new Euler(0, 0, 0, 'YXZ');
const matrix = new Matrix4();
const carBox = new OBB();
const partBox = new OBB();
const origin = new Vector3();
const first = { x: 0, y: 0 };
const second = { x: 0, y: 0 };

function orient(box: OBB, v: Vehicle): void {
  matrix.makeRotationFromEuler(pose.set(-Math.atan(v.roadGrade), v.angle, 0));
  box.rotation.setFromMatrix4(matrix);
}

// Project the pitched box onto the road for the existing horizontal impulse solver.
function halfLength(box: OBB): number {
  return Math.hypot(box.rotation.elements[6], box.rotation.elements[8]) * box.halfSize.z
    + Math.hypot(box.rotation.elements[3], box.rotation.elements[5]) * box.halfSize.y;
}

export function vehicleContact(a: Vehicle, b: Vehicle): ReturnType<typeof checkOBBCollision> | null {
  if (a.isTrailer === b.isTrailer) {
    return checkOBBCollision(a.pos, a.halfLen, a.spec.wid / 2, a.angle, b.pos, b.halfLen, b.spec.wid / 2, b.angle);
  }
  const tr = a.isTrailer ? a : b;
  const car = a.isTrailer ? b : a;
  const reach = tr.halfLen + car.halfLen + (tr.spec.wid + car.spec.wid) / 2
    + tr.spec.hgt * Math.abs(tr.roadGrade) + car.spec.hgt * Math.abs(car.roadGrade);
  if (Math.abs(tr.pos.x - car.pos.x) > reach || Math.abs(tr.pos.y - car.pos.y) > reach) return null;
  const cab = car.type === 'semi' && car.trailer !== tr;
  orient(carBox, car);
  carBox.halfSize.set(car.spec.wid / 2, car.spec.hgt / 2, cab ? SEMI_CAB_BOX.halfLen : car.halfLen);
  carBox.center.set(0, carBox.halfSize.y, cab ? SEMI_CAB_BOX.z : 0).applyMatrix3(carBox.rotation)
    .add(origin.set(car.pos.x, car.roadY, car.pos.y));
  first.x = carBox.center.x;
  first.y = carBox.center.z;
  const carLen = halfLength(carBox);
  orient(partBox, tr);
  origin.set(tr.pos.x, tr.roadY, tr.pos.y);
  for (const part of parts) {
    partBox.center.fromArray(part.center).applyMatrix3(partBox.rotation).add(origin);
    partBox.halfSize.fromArray(part.size).multiplyScalar(0.5);
    if (!carBox.intersectsOBB(partBox)) continue;
    second.x = partBox.center.x;
    second.y = partBox.center.z;
    const contact = checkOBBCollision(first, carLen, carBox.halfSize.x, car.angle,
      second, halfLength(partBox), partBox.halfSize.x, tr.angle);
    if (!contact.collide) continue;
    if (a === tr) {
      contact.nx = -contact.nx;
      contact.nz = -contact.nz;
    }
    return contact;
  }
  return null;
}
