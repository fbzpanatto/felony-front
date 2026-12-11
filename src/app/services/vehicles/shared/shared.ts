import { Pt } from "../stylized/types";

export function positionPoints (from: Pt, to: Pt) {
  const dz = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dz, dy);
  const uz = dz / len;
  const uy = dy / len;
  const nz = uy;
  const ny = -uz;
  const theta = Math.atan2(nz, ny);
  const midZ = from[0] + (uz * len) / 2;
  const midY = from[1] + (uy * len) / 2;

  return { midZ, midY, theta, len, ny, nz };
}