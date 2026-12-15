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
