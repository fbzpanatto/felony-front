import { GUTTER, type GutterHit, type GutterProbe } from '../../models/gutter';

const hit: GutterHit = { offset: -Infinity, nx: 0, nz: 0 };

export function gutterHeight(y: number, x: number, z: number, probe?: GutterProbe): number {
  if (!probe) return y;
  hit.offset = -Infinity;
  probe(x, z, hit);
  const inset = Math.min(hit.offset, GUTTER.width - hit.offset);
  return inset > 0 ? y - GUTTER.depth * Math.min(1, inset / GUTTER.ramp) : y;
}
