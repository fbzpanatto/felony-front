import { STREET_HALF_EXTENT_CM, type StreetPointCm } from './organic-street-network';

const MIN_GAP_CM = 100_000;
const { x, z } = STREET_HALF_EXTENT_CM;
const strideX = 2 * x * 3;
const strideZ = 2 * z * 4;

// Each eligible tile owns one site per artwork kind. Inset windows keep independently streamed tiles apart.
export function artworkSite(owner: StreetPointCm, center: StreetPointCm, radius: number): string | null {
  const cx = Math.round(owner.x / strideX) * strideX;
  const cz = Math.round(owner.z / strideZ) * strideZ;
  if (owner.x < cx - x || owner.x >= cx + x || owner.z < cz - z || owner.z >= cz + z) return null;
  if (Math.abs(center.x - cx) + radius > (strideX - MIN_GAP_CM) / 2 ||
      Math.abs(center.z - cz) + radius > (strideZ - MIN_GAP_CM) / 2) return null;
  return `${cx}/${cz}`;
}
