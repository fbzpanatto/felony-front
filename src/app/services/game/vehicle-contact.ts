import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { applyContactImpulse, impactMass, inverseInertia } from '../../models/vehicle-impact';
import { separateAlongRoad } from './place-support';

const SHOVE_RESISTANCE = 1.5;
const FACE_TOLERANCE = 0.02;

class ContactBody {
  min = 0;
  max = 0;
  arm = 0;
  invMass = 0;
  invInertia = 0;

  project(v: Vehicle, nx: number, nz: number, center: number): void {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    const along = fx * nx + fz * nz, side = fz * nx - fx * nz;
    const front = v.halfLen * side, edge = -v.spec.wid * 0.5 * along;
    let radius = 0;
    if (Math.abs(along) < FACE_TOLERANCE) radius += Math.abs(front);
    else center += Math.sign(along) * front;
    if (Math.abs(side) < FACE_TOLERANCE) radius += Math.abs(edge);
    else center += Math.sign(side) * edge;
    this.min = center - radius;
    this.max = center + radius;
  }

  prepare(v: Vehicle, arm: number, mobility: number): void {
    this.arm = arm;
    this.invMass = mobility / impactMass(v);
    this.invInertia = mobility * inverseInertia(v);
  }

  get inverseEffectiveMass(): number {
    return this.invMass + this.arm * this.arm * this.invInertia;
  }
}

function thrust(v: Vehicle, nx: number, nz: number): number {
  const body = v.tractor ?? v;
  return Math.max(0, body.driveForce * (Math.sin(body.angle) * nx + Math.cos(body.angle) * nz));
}

function mobility(target: Vehicle, force: number): number {
  return force > 0 ? Math.max(0, 1 - SHOVE_RESISTANCE * impactMass(target) / force) : 1;
}

function separate(v: Vehicle, x: number, z: number): void {
  const body = v.tractor ?? v;
  separateAlongRoad(body, x, z);
  if (body.trailer) separateAlongRoad(body.trailer, x, z);
}

export class VehicleContact {
  get tangentOffset(): number { return this.a.arm; }

  private readonly a = new ContactBody();
  private readonly b = new ContactBody();

  resolve(v: Vehicle, o: Vehicle, nx: number, nz: number, overlap: number, correctionOnly = false): number {
    const { a, b } = this;
    const offset = (o.pos.y - v.pos.y) * nx - (o.pos.x - v.pos.x) * nz;
    // Midpoint of the overlapping support faces, projected onto the contact tangent.
    a.project(v, nx, nz, 0);
    b.project(o, -nx, -nz, -offset);
    const left = Math.max(a.min, -b.max), right = Math.min(a.max, -b.min);
    const point = left <= right ? (left + right) / 2 : a.min === a.max
      ? Math.max(-b.max, Math.min(-b.min, a.min)) : Math.max(a.min, Math.min(a.max, -b.min));
    const armV = point, armO = point - offset;
    const approach = (v.vel.x - o.vel.x) * nx + (v.vel.y - o.vel.y) * nz
      + armV * (v.tractor ?? v).spinRate - armO * (o.tractor ?? o).spinRate;
    const soft = approach <= CONFIG.IMPACT_SPEED;
    const drive = soft ? thrust(v, nx, nz) - thrust(o, -nx, -nz) : 0;
    const mv = mobility(v, -drive);
    const mo = mobility(o, drive);
    a.prepare(v, armV, mv);
    b.prepare(o, armO, mo);
    const invSum = a.invMass + b.invMass;
    if (invSum <= 0 || !Number.isFinite(invSum)) return 0;

    const corr = Math.max(overlap - 0.01, 0) / invSum;
    if (corr > 0) {
      separate(v, -nx * corr * a.invMass, -nz * corr * a.invMass);
      separate(o, nx * corr * b.invMass, nz * corr * b.invMass);
    }
    if (correctionOnly) return 0;
    if (soft) {
      v.softContact(approach);
      o.softContact(approach);
    }
    if (approach <= 0) return 0;
    const impulse = (soft ? 1 : 1 + CONFIG.VEHICLE_RESTITUTION) * approach / (a.inverseEffectiveMass + b.inverseEffectiveMass);
    const hit = soft ? undefined : approach;
    if (mv > 0) applyContactImpulse(v, nx, nz, -impulse * mv, -impulse * armV * a.invInertia, hit);
    if (mo > 0) applyContactImpulse(o, nx, nz, impulse * mo, impulse * armO * b.invInertia, hit);
    if (soft && mv > 0 && mv < 1) v.receivingShove = true;
    if (soft && mo > 0 && mo < 1) o.receivingShove = true;
    return approach;
  }
}
