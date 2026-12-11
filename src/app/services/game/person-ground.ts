import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { pilotViaduct } from '../../models/viaduct';
import { PERSON_HIP, PERSON_SHIN, PERSON_THIGH, personFootTarget, personHipDrop, personStride } from './person-rig';

export interface PersonGroundWorld {
  isOnRoad(x: number, z: number, margin?: number): boolean;
}

export interface PersonGroundPose {
  y: number;
  left: number;
  right: number;
}

const foot = new THREE.Vector2();
const stride = { hip: 0, knee: 0 };
const sides = [-1, 1] as const;
const soleX = [-0.0575, 0.0575] as const;
const soleY = [0, -0.07] as const;
const soleZ = [-0.065, 0.155] as const;

function smooth(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function personSurfaceHeight(world: PersonGroundWorld, x: number, z: number, sidewalkY = CONFIG.SIDEWALK_H): number {
  if (pilotViaduct().onLeadIn(x, z, 0.02)) return pilotViaduct().apronAt(x, z);
  if (world.isOnRoad(x, z, 0.02)) return 0;
  return world.isOnRoad(x, z, -0.28) ? Math.max(sidewalkY, CONFIG.SIDEWALK_H + 0.03) : sidewalkY;
}

export function supportHeight(world: PersonGroundWorld, x: number, z: number, sidewalkY: number): number {
  if (pilotViaduct().onLeadIn(x, z, 0.02)) return pilotViaduct().apronAt(x, z);
  if (world.isOnRoad(x, z, 0.6)) return 0;
  if (!world.isOnRoad(x, z, -0.7)) return sidewalkY;
  let low = -0.7, high = 0.6;
  for (let i = 0; i < 8; i++) {
    const margin = (low + high) / 2;
    if (world.isOnRoad(x, z, margin)) low = margin;
    else high = margin;
  }
  const distance = (low + high) / 2;
  // Lift before the toe meets the curb; its cap sits 3 cm above the paving.
  return sidewalkY * smooth((0.6 - distance) / 0.35)
    + 0.06 * smooth((0.6 - distance) / 0.35) * smooth((distance + 0.7) / 0.25);
}

function contactHeight(world: PersonGroundWorld, x: number, z: number, sin: number, cos: number,
  phase: number, speed: number, scale: number, width: number, breadth: number, sidewalkY: number, pose: PersonGroundPose): number {
  let height = -Infinity;
  for (const side of sides) {
    personStride(phase + (side > 0 ? Math.PI : 0), speed, stride, side < 0 ? pose.left : pose.right);
    const angle = stride.hip + stride.knee;
    const ankleY = PERSON_HIP - personHipDrop(phase, speed) - PERSON_THIGH * Math.cos(stride.hip) - PERSON_SHIN * Math.cos(angle);
    const ankleZ = -PERSON_THIGH * Math.sin(stride.hip) - PERSON_SHIN * Math.sin(angle);
    for (const sx of soleX) for (const sy of soleY) for (const sz of soleZ) {
      const localX = side * width + sx * breadth;
      const localZ = (ankleZ + sy * Math.sin(angle)) * scale + sz * Math.cos(angle) * breadth;
      const wx = x + cos * localX + sin * localZ, wz = z - sin * localX + cos * localZ;
      const floor = personSurfaceHeight(world, wx, wz, sidewalkY);
      height = Math.max(height, floor - (ankleY + sy * Math.cos(angle)) * scale + sz * Math.sin(angle) * breadth);
    }
  }
  return height;
}

export function personGroundPose(world: PersonGroundWorld, x: number, z: number, yaw: number,
  phase: number, speed: number, baseY: number, scale: number, width: number, out: PersonGroundPose, breadth = scale): void {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const sidewalkY = Math.max(CONFIG.SIDEWALK_H, baseY);
  personFootTarget(phase, speed, foot);
  const left = supportHeight(world, x - cos * width + sin * foot.x * scale,
    z + sin * width + cos * foot.x * scale, sidewalkY);
  personFootTarget(phase + Math.PI, speed, foot);
  const right = supportHeight(world, x + cos * width + sin * foot.x * scale,
    z - sin * width + cos * foot.x * scale, sidewalkY);
  out.y = Math.max((left + right) / 2, supportHeight(world, x, z, sidewalkY));
  out.left = (left - out.y) / scale;
  out.right = (right - out.y) / scale;
  if (speed < 0.8) {
    const moving = smooth(speed / 0.8);
    out.left *= moving;
    out.right *= moving;
    const contact = contactHeight(world, x, z, sin, cos, phase, speed, scale, width, breadth, sidewalkY, out);
    out.y = Math.max(contact, contact + (out.y - contact) * moving);
  }
}
