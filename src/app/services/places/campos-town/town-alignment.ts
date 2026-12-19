import { MathUtils } from 'three';
import type { TownSpan } from './town-pack';

type Leg = { -readonly [K in keyof TownSpan]: TownSpan[K] };

function direction(s: Leg, node: number) {
  return (s.a === node ? 1 : -1) * Math.sqrt(s.invLengthSq);
}

export function smoothAlignment(connections: ReadonlyMap<number, Leg[]>, split: number) {
  const fixed = new Set<number>();
  for (const [node, arms] of connections) {
    if (arms.some(s => s.road.junction === 'roundabout')) fixed.add(node);
    if (!arms.some(s => s.corridor)) continue;
    fixed.add(node);
    if (arms.length < 3) continue;
    for (const first of arms) {
      let from = node, span = first, distance = 0;
      while (distance < 30) {
        distance += 1 / Math.sqrt(span.invLengthSq);
        from = span.a === from ? span.b : span.a;
        fixed.add(from);
        const links = connections.get(from)!;
        if (links.length !== 2) break;
        span = links[0] === span ? links[1] : links[0];
      }
    }
  }
  const nodes = [];
  for (const [node, arms] of connections) {
    if (arms.length !== 2 || node === split || !node) continue;
    const [a,b] = arms;
    if (a.a === split || a.b === split || b.a === split || b.b === split ||
        !a.a || !a.b || !b.a || !b.b) continue;
    nodes.push({ node, a, b, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 });
  }
  // Move both ends together, including nodes shared by adjacent tiles.
  for (let pass = 0; pass < 6; pass++) {
    for (const n of nodes) {
      const { node, a, b } = n;
      const u = direction(a,node), v = direction(b,node);
      const weight = .48 / (Math.abs(u) + Math.abs(v));
      const x = n.x + weight * (a.dx*u + b.dx*v);
      const z = n.z + weight * (a.dz*u + b.dz*v);
      const scale = fixed.has(node) ? 0 : 1 / Math.max(1, Math.hypot(x,z) / .65);
      const y = Math.max(-.065, Math.min(.065, n.y + weight * (a.dy*u + b.dy*v)));
      n.dx = x*scale - n.x;
      n.dz = z*scale - n.z;
      n.dy = y - n.y;
      n.x += n.dx;
      n.y = y;
      n.z += n.dz;
    }
    for (const { node, a, b, dx, dy, dz } of nodes) {
      for (const s of [a,b]) {
        const sign = s.a === node ? -1 : 1;
        if (sign < 0) {
          s.x += dx;
          s.y += dy;
          s.z += dz;
        }
        s.dx += sign * dx;
        s.dy += sign * dy;
        s.dz += sign * dz;
        s.invLengthSq = 1 / (s.dx*s.dx + s.dz*s.dz);
      }
    }
  }
}

const SPLIT_RUN = 32;

// A dual carriageway mapped onto a wider avenue's centre leaves each kerb a lane short; ease each half out to the avenue edge.
export function alignSplits(connections: ReadonlyMap<number, Leg[]>, anchors: Map<number, { x: number; y: number; z: number }>, split: number) {
  const move = (s: Leg, node: number, x: number, z: number) => {
    if (s.a === node) {
      s.x += x;
      s.z += z;
      s.dx -= x;
      s.dz -= z;
    } else {
      s.dx += x;
      s.dz += z;
    }
    s.invLengthSq = 1 / (s.dx*s.dx + s.dz*s.dz);
  };
  const out = (s: Leg, node: number) => {
    const sign = s.a === node ? 1 : -1, length = Math.sqrt(s.invLengthSq);
    return [s.dx*sign*length, s.dz*sign*length];
  };
  for (const [node, arms] of connections) {
    if (node === split) continue;
    const halves = arms.filter(s => s.road.oneWay && s.road.junction !== 'roundabout');
    if (halves.length !== 2) continue;
    const [u, v] = halves.map(s => out(s,node));
    if (u[0]*v[0] + u[1]*v[1] < .5) continue;
    const mx = u[0] + v[0], mz = u[1] + v[1], ml = Math.hypot(mx,mz);
    const wide = arms.find(s => {
      if (s.road.oneWay || halves.includes(s)) return false;
      const [wx,wz] = out(s,node);
      return (wx*mx + wz*mz) / ml < -.85;
    });
    if (!wide) continue;
    const reach = wide.a === node ? wide.radius : wide.endRadius;
    for (const first of halves) {
      const own = first.a === node ? first.radius : first.endRadius;
      const shift = reach - own;
      if (shift < 1) continue;
      const [fx,fz] = out(first,node);
      const side = Math.sign(fx*mz - fz*mx) || 1;
      const nx = mz / ml * side, nz = -mx / ml * side;
      if (!anchors.has(node)) anchors.set(node, first.a === node ? { x: first.x, y: first.y, z: first.z }
        : { x: first.x + first.dx, y: first.y + first.dy, z: first.z + first.dz });
      const chain: [Leg, Leg, number, number][] = [];
      let from = node, span = first, distance = 0, run = SPLIT_RUN;
      while (distance < SPLIT_RUN) {
        distance += 1 / Math.sqrt(span.invLengthSq);
        from = span.a === from ? span.b : span.a;
        const links = connections.get(from)!;
        if (links.length !== 2) {
          run = Math.min(run, distance);
          break;
        }
        const next = links[0] === span ? links[1] : links[0];
        chain.push([span, next, from, distance]);
        span = next;
      }
      const amount = (d: number) => shift * (1 - MathUtils.smoothstep(d, 0, run));
      move(first, node, nx * amount(0), nz * amount(0));
      for (const [a, b, at, d] of chain) {
        const k = amount(d);
        move(a, at, nx * k, nz * k);
        move(b, at, nx * k, nz * k);
      }
    }
  }
}
