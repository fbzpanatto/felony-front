import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';

type Plan = { x: number; y: number };
const tileOf = (x: number, z: number): { i: number; j: number } => ({ i: Math.round(x / TILE_WIDTH_M), j: Math.round(z / TILE_DEPTH_M) });

export function pushOutOfClosedTiles(pos: Plan, radius: number): { readonly nx: number; readonly nz: number } | null {
  const here = tileOf(pos.x, pos.y);
  const onOpenLand = tileKind(here.i, here.j) === 'open';
  if (!onOpenLand) return null;
  let nx = 0, nz = 0;
  const probe = (x: number, z: number, axis: 'x' | 'z', sign: 1 | -1): void => {
    const at = tileOf(x, z);
    if (tileKind(at.i, at.j) === 'open') return;
    if (axis === 'x') { pos.x = (here.i + sign * 0.5) * TILE_WIDTH_M - sign * radius; nx -= sign; }
    else { pos.y = (here.j + sign * 0.5) * TILE_DEPTH_M - sign * radius; nz -= sign; }
  };
  if (tileOf(pos.x - radius, pos.y).i !== here.i) probe(pos.x - radius, pos.y, 'x', -1);
  if (tileOf(pos.x + radius, pos.y).i !== here.i) probe(pos.x + radius, pos.y, 'x', 1);
  if (tileOf(pos.x, pos.y - radius).j !== here.j) probe(pos.x, pos.y - radius, 'z', -1);
  if (tileOf(pos.x, pos.y + radius).j !== here.j) probe(pos.x, pos.y + radius, 'z', 1);
  if (nx || nz) return { nx, nz };
  const sx = tileOf(pos.x - radius, pos.y).i !== here.i ? -1 : tileOf(pos.x + radius, pos.y).i !== here.i ? 1 : 0;
  const sz = tileOf(pos.x, pos.y - radius).j !== here.j ? -1 : tileOf(pos.x, pos.y + radius).j !== here.j ? 1 : 0;
  if (!sx || !sz) return null;
  const corner = tileOf(pos.x + sx * radius, pos.y + sz * radius);
  if (tileKind(corner.i, corner.j) === 'open') return null;
  const ex = (here.i + sx * 0.5) * TILE_WIDTH_M - sx * radius, ez = (here.j + sz * 0.5) * TILE_DEPTH_M - sz * radius;
  if (Math.abs(pos.x - ex) <= Math.abs(pos.y - ez)) {
    pos.x = ex;
    return { nx: -sx, nz: 0 };
  }
  pos.y = ez;
  return { nx: 0, nz: -sz };
}
