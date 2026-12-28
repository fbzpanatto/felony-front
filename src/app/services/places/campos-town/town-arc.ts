import { wrapAngle } from '../../../models/utils';
import type { Draft } from '../../traffic/street/lane-graph';
import { TURN_RADIUS } from './town-junctions';

export function roundTurn(draft: Draft): void {
  const { xs, zs, tx, tz } = draft;
  const x = xs[0], z = zs[0], endX = xs.at(-1)!, endZ = zs.at(-1)!;
  const ax = tx[0], az = tz[0], bx = tx.at(-1)!, bz = tz.at(-1)!;
  const start = Math.atan2(ax,az), delta = wrapAngle(Math.atan2(bx,bz)-start);
  if (Math.abs(delta) < .65 || Math.abs(delta) > Math.PI-.1) return;
  const det = ax*bz-az*bx;
  const approach = ((endX-x)*bz-(endZ-z)*bx)/det;
  const depart = (ax*(endZ-z)-az*(endX-x))/det;
  const half = Math.tan(Math.abs(delta)/2);
  const radius = Math.min(Math.min(approach,depart)/half, TURN_RADIUS*1.1);
  if (radius < 2) return;
  const lead = approach-radius*half;
  const r = Math.sign(delta)*radius;
  const cx = x+lead*ax+az*r, cz = z+lead*az-ax*r;
  const n = Math.ceil(Math.abs(delta)*radius/1.5);
  xs.length = zs.length = tx.length = tz.length = 1;
  for (let i = 0; i <= n; i++) {
    const angle = start+delta*i/n;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    xs.push(cx-r*dz);
    zs.push(cz+r*dx);
    tx.push(dx);
    tz.push(dz);
  }
  xs.push(endX);
  zs.push(endZ);
  tx.push(bx);
  tz.push(bz);
}

export const KERB_LIMIT_M = 1.2;
const KERB_ROOM_M = 1.9, SOFT_PASSES = 80, PASSES = 160, STEP_M = 1.5, LINE_ROOM_M = .5, FINE_M = .25;

/** Whether a line also stays clear of every kerb between its points. Clearance changes by at most a metre per metre, so open road is crossed in long steps. */
export function clearLine({ xs, zs }: { xs: ArrayLike<number>; zs: ArrayLike<number> }, clearance: (x: number, z: number) => number): boolean {
  for (let i = 1; i < xs.length; i++) {
    const dx = xs[i]-xs[i-1], dz = zs[i]-zs[i-1], run = Math.hypot(dx,dz);
    for (let s = 0; s < run;) {
      const spare = -LINE_ROOM_M-clearance(xs[i-1]+dx*s/run,zs[i-1]+dz*s/run);
      if (spare < 0) return false;
      s += Math.max(FINE_M,spare);
    }
  }
  return true;
}

/** A turn that cuts a corner over the kerb bows back onto the pavement. */
export function keepOffKerb(draft: Draft, clearance: (x: number, z: number) => number): void {
  if (draft.xs.every((x, i) => clearance(x, draft.zs[i]) <= -KERB_LIMIT_M) && clearLine(draft, clearance)) return;
  const { xs, zs } = resample(draft);
  const last = xs.length-1;
  const pushX = new Float64Array(last+1), pushZ = new Float64Array(last+1);
  const gaps = new Float64Array(last+1);
  for (let pass = 0; pass < PASSES; pass++) {
    let worst = -Infinity;
    for (let i = 1; i < last; i++) worst = Math.max(worst, gaps[i] = clearance(xs[i]+pushX[i],zs[i]+pushZ[i]));
    // Full smoothing can hold a sharp corner over the kerb. Only a turn still too close to it goes on, with less.
    if (worst < (pass < SOFT_PASSES ? .05-KERB_ROOM_M : -KERB_LIMIT_M)) break;
    for (let i = 1; i < last; i++) {
      const gap = gaps[i], over = gap+KERB_ROOM_M;
      if (over < .05) continue;
      const x = xs[i]+pushX[i], z = zs[i]+pushZ[i];
      let gx = clearance(x+.2,z)-gap, gz = clearance(x,z+.2)-gap, slope = Math.hypot(gx,gz);
      // Halfway between two kerbs only the way back tells which one is near.
      if (slope < 1e-6) {
        gx = gap-clearance(x-.2,z);
        gz = gap-clearance(x,z-.2);
        slope = Math.hypot(gx,gz);
      }
      if (slope < 1e-6) continue;
      pushX[i] -= over*gx/slope;
      pushZ[i] -= over*gz/slope;
    }
    for (const push of pass < SOFT_PASSES ? [pushX,pushZ,pushX,pushZ] : [pushX,pushZ]) {
      const before = push.slice();
      for (let i = 1; i < last; i++) push[i] = (before[i-1]+2*before[i]+before[i+1])/4;
    }
  }
  const tx = [draft.tx[0]], tz = [draft.tz[0]];
  for (let i = 1; i < last; i++) {
    xs[i] += pushX[i];
    zs[i] += pushZ[i];
  }
  for (let i = 1; i < last; i++) {
    const dx = xs[i+1]-xs[i-1], dz = zs[i+1]-zs[i-1], length = Math.hypot(dx,dz) || 1;
    tx.push(dx/length);
    tz.push(dz/length);
  }
  tx.push(draft.tx.at(-1)!);
  tz.push(draft.tz.at(-1)!);
  Object.assign(draft,{ xs, zs, tx, tz });
}

function resample({ xs, zs }: Draft): { xs: number[]; zs: number[] } {
  const reach = [0];
  for (let i = 1; i < xs.length; i++) reach.push(reach[i-1]+Math.hypot(xs[i]-xs[i-1],zs[i]-zs[i-1]));
  const length = reach.at(-1)!, steps = Math.max(4,Math.ceil(length/STEP_M));
  const outX: number[] = [], outZ: number[] = [];
  for (let k = 0, i = 1; k <= steps; k++) {
    const at = length*k/steps;
    while (i < xs.length-1 && reach[i] < at) i++;
    const u = (at-reach[i-1])/(reach[i]-reach[i-1] || 1);
    outX.push(xs[i-1]+(xs[i]-xs[i-1])*u);
    outZ.push(zs[i-1]+(zs[i]-zs[i-1])*u);
  }
  return { xs: outX, zs: outZ };
}
