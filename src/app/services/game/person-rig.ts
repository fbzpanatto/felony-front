import * as THREE from 'three';
import { MergeEntry, mergeGeos } from '../../models/utils';
import { setPersonAppearance } from './person-appearance';

export const PERSON_HIP = 0.66;
export const PERSON_THIGH = 0.29;
export const PERSON_SHIN = 0.30;
export const PERSON_UPPER_ARM = 0.21;

export interface PersonStride { hip: number; knee: number; }

function runAmount(speed: number): number {
  return THREE.MathUtils.clamp((speed - 1.8) / 2.8, 0, 1);
}

function stepSpan(speed: number): number {
  return (0.26 + 0.06 * runAmount(speed)) * THREE.MathUtils.clamp(speed / 0.8, 0, 1);
}

export function personHeightScale(index: number): number {
  return 0.93 + ((Math.imul(index + 1, 2654435761) & 255) / 255) * 0.14;
}

export function personCycleDistance(speed: number, scale = 1): number {
  const stance = 0.5 - 0.2 * runAmount(speed);
  return 2 * stepSpan(speed) * scale / stance;
}

export function advancePersonPhase(phase: number, distance: number, speed: number, scale = 1): number {
  if (distance <= 0 || speed <= 0 || scale <= 0) return phase;
  return (phase + distance * Math.PI * 2 / personCycleDistance(speed, scale)) % (Math.PI * 2);
}

const leftFoot = new THREE.Vector2();
const rightFoot = new THREE.Vector2();
const strideFoot = new THREE.Vector2();

export function personFootTarget(phase: number, speed: number, out: THREE.Vector2): void {
  const run = runAmount(speed);
  const span = stepSpan(speed);
  const swing = 0.5 + 0.2 * run;
  const cycle = THREE.MathUtils.euclideanModulo(phase / (Math.PI * 2), 1);
  const airborne = cycle < swing;
  const t = airborne ? cycle / swing : (cycle - swing) / (1 - swing);
  // Constant stance velocity cancels travel; a sine here makes planted feet slide.
  const z = airborne ? -span * Math.cos(Math.PI * t) : span * (1 - 2 * t);
  const lift = airborne ? Math.sin(Math.PI * t) ** 2 * (0.055 + 0.045 * run) * Math.min(1, Math.max(0, speed) / 0.8) : 0;
  out.set(z, lift);
}

export function personHipDrop(phase: number, speed: number): number {
  if (speed <= 0) return 0;
  personFootTarget(phase, speed, leftFoot);
  personFootTarget(phase + Math.PI, speed, rightFoot);
  const reachSq = (PERSON_THIGH + PERSON_SHIN - 0.001) ** 2;
  const leftHeight = 0.07 + leftFoot.y + Math.sqrt(reachSq - leftFoot.x ** 2);
  const rightHeight = 0.07 + rightFoot.y + Math.sqrt(reachSq - rightFoot.x ** 2);
  return PERSON_HIP - Math.min(PERSON_HIP, leftHeight, rightHeight);
}

export function personStride(phase: number, speed: number, out: PersonStride, groundOffset?: number): void {
  personFootTarget(phase, speed, strideFoot);
  const z = strideFoot.x;
  const height = PERSON_HIP - personHipDrop(phase, speed) - strideFoot.y - (groundOffset ?? 0);
  const grounded = groundOffset === undefined ? 0
    : Math.min(1, Math.max(0, speed) / 0.8) * Math.min(1, Math.abs(groundOffset) / 0.04);
  let sole = 0.07 + 0.015 * grounded;
  for (let i = 0; i < (grounded > 0 ? 5 : 1); i++) {
    const down = Math.max(0.08, height - sole);
    const distance = Math.min(PERSON_THIGH + PERSON_SHIN - 0.001, Math.hypot(down, z));
    const alpha = Math.acos(THREE.MathUtils.clamp((PERSON_THIGH ** 2 + distance ** 2 - PERSON_SHIN ** 2) / (2 * PERSON_THIGH * distance), -1, 1));
    out.hip = -Math.atan2(z, down) - alpha;
    out.knee = Math.PI - Math.acos(THREE.MathUtils.clamp((PERSON_THIGH ** 2 + PERSON_SHIN ** 2 - distance ** 2) / (2 * PERSON_THIGH * PERSON_SHIN), -1, 1));
    const angle = out.hip + out.knee;
    const clearance = Math.max(0, 0.07 * Math.cos(angle)) + Math.max(0.155 * Math.sin(angle), -0.065 * Math.sin(angle));
    sole = Math.max(sole, 0.07 + (clearance + 0.015 - 0.07) * grounded);
  }
}

export type PersonJointPart = 'thigh' | 'shin' | 'upperArm' | 'forearm';
const cache = new Map<PersonJointPart, THREE.BufferGeometry>();

export function personJointGeometry(part: PersonJointPart): THREE.BufferGeometry {
  const hit = cache.get(part);
  if (hit) return hit;
  const leg = part === 'thigh' || part === 'shin';
  const length = part === 'thigh' ? PERSON_THIGH : part === 'shin' ? PERSON_SHIN : part === 'upperArm' ? PERSON_UPPER_ARM : 0.17;
  const radius = part === 'thigh' ? 0.075 : part === 'shin' ? 0.062 : part === 'upperArm' ? 0.061 : 0.051;
  const cylinder = new THREE.CylinderGeometry(radius, radius * 0.85, length + 0.025, 8).translate(0, -length / 2, 0);
  const parts: MergeEntry[] = [{ geo: cylinder, matrix: new THREE.Matrix4(), color: 0xffffff }];
  if (part === 'shin' || part === 'forearm') {
    const geo = leg ? new THREE.BoxGeometry(0.115, 0.07, 0.22).translate(0, -length - 0.035, 0.045)
      : new THREE.BoxGeometry(0.065, 0.08, 0.07).translate(0, -length - 0.035, 0);
    parts.push({ geo, matrix: new THREE.Matrix4(), color: leg ? 0x343942 : 0xdba47d });
  }
  const geometry = mergeGeos(parts);
  setPersonAppearance(geometry, 1, 0, 0xdba47d);
  for (const { geo } of parts) geo.dispose();
  cache.set(part, geometry);
  return geometry;
}
