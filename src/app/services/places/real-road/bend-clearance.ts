interface PointCm { x: number; z: number }

export function bendGeometry(a: PointCm, b: PointCm, c: PointCm) {
  const incoming = Math.hypot(b.x - a.x, b.z - a.z), outgoing = Math.hypot(c.x - b.x, c.z - b.z);
  const ux = (b.x - a.x) / incoming, uz = (b.z - a.z) / incoming;
  const vx = (c.x - b.x) / outgoing, vz = (c.z - b.z) / outgoing;
  const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  // Each tangent arc may use half either straight and cut at most 1.5 m off its corner.
  const trim = Math.min(incoming / 2, outgoing / 2, 150 / Math.tan(Math.abs(turn) / 4));
  return { incoming, outgoing, ux, uz, vx, vz, turn, trim };
}

interface Station extends PointCm { station: number }

function separateSwitchbacks(nodes: Station[], diameter: number): void {
  // The collision grid sees both legs in plan view, even when they are at different heights.
  const shift = nodes.map(() => ({ x: 0, z: 0, length: 0 }));
  for (let i = 1; i < nodes.length - 1; i++) {
    const p = nodes[i];
    for (let j = 1; j < nodes.length; j++) {
      const a = nodes[j-1], b = nodes[j];
      if (p.station > a.station - 2 * diameter && p.station < b.station + 2 * diameter) continue;
      const x = b.x - a.x, z = b.z - a.z;
      const u = Math.max(0, Math.min(1, ((p.x-a.x)*x + (p.z-a.z)*z) / (x*x + z*z)));
      const dx = p.x - a.x - u*x, dz = p.z - a.z - u*z;
      const d = Math.hypot(dx,dz);
      if (!(d > 0 && d < diameter)) continue;
      const length = (diameter - d) / 2;
      for (const k of [i,j-1,j]) {
        if (length <= shift[k].length) continue;
        const scale = (k === i ? length : -length)/d;
        shift[k] = { x: dx*scale, z: dz*scale, length };
      }
    }
  }
  for (let i = 1; i < nodes.length - 1; i++) {
    nodes[i].x += shift[i].x;
    nodes[i].z += shift[i].z;
  }
}

export function clearInnerRail(nodes: Station[], radiusM: number): void {
  const radius = radiusM * 100;
  separateSwitchbacks(nodes, radius * 2);
  const dx = new Float64Array(nodes.length), dz = new Float64Array(nodes.length);
  for (let pass = 0; pass < 24; pass++) {
    let changed = false;
    dx.fill(0);
    dz.fill(0);
    for (let i = 1; i < nodes.length - 1; i++) {
      const a = nodes[i-1], b = nodes[i], c = nodes[i+1];
      const { turn, trim } = bendGeometry(a, b, c);
      const deficit = radius - trim / Math.tan(Math.abs(turn) / 2);
      if (!(deficit > .1)) continue;
      // Spread the approaches along their chord without moving the apex.
      const x = c.x - a.x, z = c.z - a.z;
      const scale = deficit / (2 * Math.hypot(x,z));
      if (!Number.isFinite(scale)) continue;
      dx[i-1] -= x * scale;
      dz[i-1] -= z * scale;
      dx[i+1] += x * scale;
      dz[i+1] += z * scale;
      changed = true;
    }
    if (!changed) return;
    // Apply both approaches together so reversing the survey gives the same road.
    for (let i = 1; i < nodes.length - 1; i++) {
      nodes[i].x += dx[i];
      nodes[i].z += dz[i];
    }
  }
}
