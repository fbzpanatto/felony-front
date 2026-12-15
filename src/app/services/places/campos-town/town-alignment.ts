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
