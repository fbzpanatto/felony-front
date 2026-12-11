import type { DistrictBounds, DistrictPoint } from '../../src/app/models/organic-district-geometry';

export interface DrivePose extends DistrictPoint { readonly angle: number }

const MAX_ESCAPE_TURN = 0.1;
const SEPARATION_EPSILON = 1e-9;

function sweepLinear(from: DrivePose, to: DrivePose, box: DistrictBounds, halfWidth: number, halfLength: number, pad: number) {
  const fx = Math.sin(from.angle), fz = Math.cos(from.angle);
  const rx = fz, rz = -fx;
  const dx = to.x - from.x, dz = to.z - from.z;
  let enter = -Infinity, leave = Infinity;
  let enterAxis = [1, 0], closestAxis = enterAxis, closestGap = -Infinity;
  for (const axis of [[1, 0], [0, 1], [fx, fz], [rx, rz]]) {
    const [x, z] = axis;
    const body = halfLength * Math.abs(x * fx + z * fz) + halfWidth * Math.abs(x * rx + z * rz) + pad;
    const min = Math.min(x * box.minX, x * box.maxX) + Math.min(z * box.minZ, z * box.maxZ) - body;
    const max = Math.max(x * box.minX, x * box.maxX) + Math.max(z * box.minZ, z * box.maxZ) + body;
    const origin = x * from.x + z * from.z;
    const gap = Math.max(min - origin, origin - max);
    if (gap > closestGap) {
      closestGap = gap;
      closestAxis = axis;
    }
    const delta = x * dx + z * dz;
    if (delta === 0) {
      if (gap > 0) return null;
      continue;
    }
    const a = (min - origin) / delta, b = (max - origin) / delta;
    const start = Math.min(a, b);
    if (start > enter) {
      enter = start;
      enterAxis = axis;
    }
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave || enter > 1 || leave < 0) return null;
  }
  const time = Math.max(0, enter);
  const [x, z] = enter > 0 ? enterAxis : closestAxis;
  const centerX = from.x + dx * time - (box.minX + box.maxX) / 2;
  const centerZ = from.z + dz * time - (box.minZ + box.maxZ) / 2;
  const side = Math.sign(x * centerX + z * centerZ) || 1;
  return { time, nx: side * x, nz: side * z };
}

export function sweepBox(from: DrivePose, to: DrivePose, box: DistrictBounds, halfWidth: number, halfLength: number) {
  const cornerRadius = Math.hypot(halfWidth, halfLength);
  const sweep = (a: DrivePose, b: DrivePose, start: number, end: number, depth: number): ReturnType<typeof sweepLinear> => {
    const turn = Math.min(Math.PI, Math.abs(b.angle - a.angle));
    // The chord pads the full interval. Subdivision removes that outset near a clear start.
    const pad = 2 * cornerRadius * Math.sin(turn / 2);
    const candidate = sweepLinear(a, b, box, halfWidth, halfLength, pad);
    if (!candidate) return null;
    if (pad <= 1e-5 || depth === 10) return { ...candidate, time: start + (end - start) * candidate.time };
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, angle: (a.angle + b.angle) / 2 };
    const time = (start + end) / 2;
    return sweep(a, mid, start, time, depth + 1) ?? sweep(mid, b, time, end, depth + 1);
  };
  const hit = sweep(from, to, 0, 1, 0);
  if (!hit || hit.time > 0 || Math.abs(to.angle - from.angle) > MAX_ESCAPE_TURN) return hit;
  // An already-touching pose may leave: only motion into the box blocks.
  const separation = (to.x - from.x) * hit.nx + (to.z - from.z) * hit.nz;
  return separation >= -SEPARATION_EPSILON ? null : hit;
}

export interface DriveObb extends DistrictPoint {
  readonly hw: number;
  readonly hd: number;
  readonly yaw: number;
}

export function sweepObb(from: DrivePose, to: DrivePose, obb: DriveObb, halfWidth: number, halfLength: number) {
  const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
  const local = (pose: DrivePose): DrivePose => {
    const dx = pose.x - obb.x, dz = pose.z - obb.z;
    return { x: c * dx - s * dz, z: s * dx + c * dz, angle: pose.angle - obb.yaw };
  };
  const box = { minX: -obb.hw, maxX: obb.hw, minZ: -obb.hd, maxZ: obb.hd };
  const hit = sweepBox(local(from), local(to), box, halfWidth, halfLength);
  return hit && { time: hit.time, nx: c * hit.nx + s * hit.nz, nz: c * hit.nz - s * hit.nx };
}
