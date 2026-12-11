import * as THREE from 'three';
import { PartBin, addBox, extrudeProfile, sideShape } from '../kit';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { Dims, underbodyBottomFor } from './dims';
import { C } from './materials';
import { truckWheelHalfWidth, wheelCenterX } from './arches';
import {
  BATTERY_DROP,
  BATTERY_X,
  CHASSIS_DROP,
  CHASSIS_H,
  CHASSIS_MEMBER_H,
  CHASSIS_MEMBER_PITCH,
  CHASSIS_RAIL_W,
  CHASSIS_RAIL_X,
  EXHAUST_BACK,
  EXHAUST_DROP,
  EXHAUST_LEN,
  EXHAUST_R,
  EXHAUST_X,
  FENDER_BEVEL,
  FENDER_FROM_DEG,
  FENDER_GAP,
  FENDER_STEPS,
  FENDER_THICK,
  FENDER_TO_DEG,
  GUARD_FRONT_GAP,
  GUARD_INSET,
  GUARD_LOWER_Y,
  GUARD_POST_PITCH,
  GUARD_POST_W,
  GUARD_RAIL_H,
  GUARD_RAIL_T,
  GUARD_REAR_GAP,
  GUARD_UPPER_Y,
  MUDFLAP_DROP,
  MUDFLAP_HANGER_D,
  MUDFLAP_HANGER_W,
  MUDFLAP_H,
  TANK_DROP,
  TANK_LEN,
  TANK_R,
  TANK_X,
  UNDERBODY_H,
  UNDERBODY_INSET,
  UNDERBODY_TUCK,
  WHEEL_TUCK,
} from './constants';

export function addChassis(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const railTop = d.boxFloor - CHASSIS_DROP;
  const railBottom = railTop - CHASSIS_H;
  const railZ0 = d.boxRear + 0.10;
  const railZ1 = d.cabRear + 0.02;
  for (const side of SIDES) {
    addBox(trim, C.chassis, [side * CHASSIS_RAIL_X, (railTop + railBottom) / 2, (railZ0 + railZ1) / 2], [CHASSIS_RAIL_W, CHASSIS_H, railZ1 - railZ0]);
  }
  for (let z = railZ0 + CHASSIS_MEMBER_PITCH; z < railZ1 - 0.20; z += CHASSIS_MEMBER_PITCH) {
    addBox(trim, C.chassis, [0, (railTop + railBottom) / 2, z], [2 * CHASSIS_RAIL_X, CHASSIS_MEMBER_H, 0.10]);
  }
  const rear = slots.find((slot) => !slot.front);
  if (rear) {
    addBox(trim, C.chassis, [0, rear.y, rear.z], [2 * (CHASSIS_RAIL_X + 0.35), 0.18, 0.18]);
  }
  addBox(trim, C.underbody, [0, d.boxFloor - UNDERBODY_H / 2 - UNDERBODY_TUCK, (d.boxRear + d.boxFront) / 2], [2 * (d.hw - UNDERBODY_INSET), UNDERBODY_H, d.boxFront - d.boxRear - 0.08]);
}

export function addRunningGear(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const tankZ = d.cabRear - 0.55;
  trim.add(new THREE.CylinderGeometry(TANK_R, TANK_R, TANK_LEN, 12, 1, false).rotateX(Math.PI / 2).translate(-TANK_X, d.boxFloor - TANK_DROP, tankZ), C.tank);
  for (const dz of [-0.28, 0.28]) {
    addBox(trim, C.chassis, [-TANK_X, d.boxFloor - TANK_DROP, tankZ + dz], [2 * TANK_R + 0.04, 0.05, 0.05]);
    addBox(trim, C.chassis, [-TANK_X, (d.boxFloor + d.boxFloor - TANK_DROP + TANK_R) / 2, tankZ + dz], [0.05, d.boxFloor - (d.boxFloor - TANK_DROP + TANK_R), 0.05]);
  }
  addBox(trim, C.frame, [BATTERY_X, d.boxFloor - BATTERY_DROP, tankZ], [0.44, 0.34, 0.50]);
  for (const dz of [-0.15, 0.15]) {
    addBox(trim, C.chassis, [BATTERY_X, (d.boxFloor + d.boxFloor - BATTERY_DROP + 0.17) / 2, tankZ + dz], [0.05, d.boxFloor - (d.boxFloor - BATTERY_DROP + 0.17), 0.05]);
  }
  const airZ = d.cabRear - 2.15;
  const airY = d.boxFloor - 0.64;
  trim.add(new THREE.CylinderGeometry(0.105, 0.105, 0.62, 10, 1, false).rotateX(Math.PI / 2).translate(0.78, airY, airZ), C.tank);
  for (const dz of [-0.20, 0.20]) {
    addBox(trim, C.chassis, [0.78, (d.boxFloor + airY + 0.105) / 2, airZ + dz], [0.04, d.boxFloor - (airY + 0.105), 0.04]);
  }
  const exhaustZ = d.cabRear - EXHAUST_BACK;
  const exhaustY = d.boxFloor - EXHAUST_DROP;
  trim.add(new THREE.CylinderGeometry(EXHAUST_R, EXHAUST_R, EXHAUST_LEN, 8, 1, false).rotateX(Math.PI / 2).translate(EXHAUST_X, exhaustY, exhaustZ), C.exhaust);
  trim.add(new THREE.CircleGeometry(EXHAUST_R * 0.7, 8).rotateY(Math.PI).translate(EXHAUST_X, exhaustY, exhaustZ - EXHAUST_LEN / 2 - 0.01), C.pipeMouth);
  trim.add(new THREE.CylinderGeometry(EXHAUST_R * 0.9, EXHAUST_R * 0.9, 0.26, 8, 1, false).rotateZ(Math.PI / 2).translate(EXHAUST_X + 0.14, exhaustY, exhaustZ - EXHAUST_LEN / 2 + 0.03), C.exhaust);
  trim.add(new THREE.CircleGeometry(EXHAUST_R * 0.72, 8).rotateY(Math.PI / 2).translate(EXHAUST_X + 0.27, exhaustY, exhaustZ - EXHAUST_LEN / 2 + 0.03), C.pipeMouth);
  for (const dz of [-0.30, 0.30]) {
    addBox(trim, C.chassis, [EXHAUST_X, (d.boxFloor + exhaustY + EXHAUST_R) / 2, exhaustZ + dz], [0.03, d.boxFloor - (exhaustY + EXHAUST_R), 0.03]);
  }
  const hangerTop = underbodyBottomFor(d) + 0.02;
  const flapTop = MUDFLAP_DROP + MUDFLAP_H / 2;
  for (const pair of rearFenderPairs(slots)) {
    const slot = rearSlotFor(pair.side, slots);
    const z = slot.z - fenderRadius(slot) * Math.cos(FENDER_FROM_DEG * Math.PI / 180) - 0.02;
    addBox(trim, C.mudflap, [pair.side * pair.x, MUDFLAP_DROP, z], [pair.width - 0.06, MUDFLAP_H, 0.02]);
    addBox(trim, C.chassis, [pair.side * pair.x, (flapTop + hangerTop) / 2, z], [MUDFLAP_HANGER_W * 2, hangerTop - flapTop, MUDFLAP_HANGER_D]);
    const fenderTop = slot.y + fenderRadius(slot);
    addBox(trim, C.chassis, [pair.side * pair.x, (fenderTop + d.boxFloor) / 2, slot.z], [0.07, d.boxFloor - fenderTop, 0.07]);
  }
  for (const slot of slots.filter((s) => s.front)) {
    const x = wheelCenterX(slot);
    const z = slot.z - slot.r - 0.10;
    addBox(trim, C.mudflap, [x, 0.42, z], [slot.w * 0.78, 0.44, 0.02]);
    addBox(trim, C.chassis, [x, 0.70, z], [0.04, 0.12, 0.03]);
  }
}

export interface RearFenderPair {
  side: 1 | -1;
  z: number;
  x: number;
  width: number;
}

function rearSlotFor(side: number, slots: readonly StylizedWheelSlot[]): StylizedWheelSlot {
  return slots.find((slot) => !slot.front && Math.sign(slot.x) === side) as StylizedWheelSlot;
}

/** Um para-lama por lado, cobrindo o par de rodas duplas. */
export function rearFenderPairs(slots: readonly StylizedWheelSlot[]): RearFenderPair[] {
  const pairs: RearFenderPair[] = [];
  for (const side of [1, -1] as const) {
    const own = slots.filter((slot) => !slot.front && Math.sign(slot.x) === side);
    if (own.length === 0) continue;
    const xs = own.map((slot) => Math.abs(slot.x));
    const outer = Math.max(...xs);
    const inner = Math.min(...xs);
    pairs.push({
      side,
      z: own[0].z,
      x: (outer + inner) / 2 - WHEEL_TUCK,
      width: outer - inner + 2 * truckWheelHalfWidth(own[0]),
    });
  }
  return pairs;
}

function fenderRadius(slot: StylizedWheelSlot): number {
  return slot.r + FENDER_GAP + FENDER_THICK;
}

export function addRearFenders(body: PartBin, trim: PartBin, slots: readonly StylizedWheelSlot[]): void {
  for (const pair of rearFenderPairs(slots)) {
    const slot = rearSlotFor(pair.side, slots);
    const outer = fenderRadius(slot);
    const inner = outer - FENDER_THICK;
    const arc = (radius: number): Pt[] => Array.from({ length: FENDER_STEPS + 1 }, (_, i): Pt => {
      const a = (FENDER_FROM_DEG + ((FENDER_TO_DEG - FENDER_FROM_DEG) * i) / FENDER_STEPS) * Math.PI / 180;
      return [slot.z + radius * Math.cos(a), slot.y + radius * Math.sin(a)];
    });
    const profile = [...arc(outer), ...arc(inner).reverse()];
    body.add(extrudeProfile(profile, pair.width, FENDER_BEVEL).translate(pair.side * pair.x, 0, 0), C.fender);
    const linerX = pair.side * (pair.x - pair.width / 2 + 0.004);
    trim.add(sideShape(arc(inner), linerX, -pair.side), C.arch);
  }
}

export function addSideGuards(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const rear = slots.find((s) => !s.front);
  const front = slots.find((s) => s.front);
  if (!rear || !front) return;
  const z0 = rear.z + rear.r + GUARD_REAR_GAP;
  const z1 = front.z - front.r - GUARD_FRONT_GAP;
  const x = d.shellX - GUARD_INSET;
  const top = underbodyBottomFor(d) + 0.02;
  const bottom = GUARD_LOWER_Y - GUARD_RAIL_H / 2;
  const posts = Math.max(2, Math.round((z1 - z0) / GUARD_POST_PITCH) + 1);
  for (const side of SIDES) {
    for (const y of [GUARD_UPPER_Y, GUARD_LOWER_Y]) {
      addBox(trim, C.slat, [side * x, y, (z0 + z1) / 2], [GUARD_RAIL_T, GUARD_RAIL_H, z1 - z0]);
    }
    for (let i = 0; i < posts; i++) {
      const z = z0 + ((z1 - z0) * i) / (posts - 1);
      addBox(trim, C.chassis, [side * x, (top + bottom) / 2, z], [GUARD_POST_W, top - bottom, GUARD_POST_W]);
    }
  }
}
