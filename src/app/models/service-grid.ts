export type GridService = 'repair' | 'safe';

/** Same-type spacing in chunks (25 × 80 m = 2 km). Workshops sit on the lattice, vaults on the offset lattice. */
export const SERVICE_SPACING_CHUNKS = 25;
const VAULT_OFFSET = 12;

function mod(v: number, m: number): number {
  return ((v % m) + m) % m;
}

/** Service built into chunk (cx, cy) for a run whose origin is (hx, hy): cardinals lead to workshops, diagonals to vaults. */
export function gridServiceAt(cx: number, cy: number, hx: number, hy: number): GridService | null {
  const rx = cx - hx, ry = cy - hy;
  if (rx === 0 && ry === 0) return null;
  if (mod(rx, SERVICE_SPACING_CHUNKS) === 0 && mod(ry, SERVICE_SPACING_CHUNKS) === 0) return 'repair';
  if (mod(rx - VAULT_OFFSET, SERVICE_SPACING_CHUNKS) === 0 && mod(ry - VAULT_OFFSET, SERVICE_SPACING_CHUNKS) === 0) return 'safe';
  return null;
}

/** The `n` nearest `kind` chunks to (wx, wz), nearest first, from the 3×3 lattice window. */
export function nearbyGridServices(kind: GridService, wx: number, wz: number, hx: number, hy: number,
                                   chunk: number, n: number): { cx: number; cy: number }[] {
  const off = kind === 'safe' ? VAULT_OFFSET : 0;
  const S = SERVICE_SPACING_CHUNKS;
  const bx = Math.round((wx / chunk - hx - off) / S);
  const by = Math.round((wz / chunk - hy - off) / S);
  const all: { cx: number; cy: number; d: number }[] = [];
  for (let i = bx - 1; i <= bx + 1; i++) {
    for (let j = by - 1; j <= by + 1; j++) {
      const cx = hx + off + i * S, cy = hy + off + j * S;
      if (cx === hx && cy === hy) continue;
      all.push({ cx, cy, d: (cx * chunk - wx) ** 2 + (cy * chunk - wz) ** 2 });
    }
  }
  return all.sort((a, b) => a.d - b.d).slice(0, n);
}

/** Chunk of the nearest `kind` to the world point (wx, wz), by chunk-centre distance. */
export function nearestGridService(kind: GridService, wx: number, wz: number, hx: number, hy: number,
                                   chunk: number, out: { cx: number; cy: number }): void {
  const off = kind === 'safe' ? VAULT_OFFSET : 0;
  const S = SERVICE_SPACING_CHUNKS;
  const bx = Math.round((wx / chunk - hx - off) / S);
  const by = Math.round((wz / chunk - hy - off) / S);
  let best = Infinity;
  for (let i = bx - 1; i <= bx + 1; i++) {
    for (let j = by - 1; j <= by + 1; j++) {
      const cx = hx + off + i * S, cy = hy + off + j * S;
      if (cx === hx && cy === hy) continue;
      const d = (cx * chunk - wx) ** 2 + (cy * chunk - wz) ** 2;
      if (d < best) { best = d; out.cx = cx; out.cy = cy; }
    }
  }
}
