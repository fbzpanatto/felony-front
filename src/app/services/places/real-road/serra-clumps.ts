import { Box3, MathUtils, Vector3 } from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import type { RoadRect } from './road-landscape';
import type { SerraOrigin } from './serra-spot';

export type SlopePatch = { bounds: Box3; roots: Float32Array; crowns: Float32Array; slopes: Float32Array; origin?: SerraOrigin };
export type SlopeSite = {
  origin?: SerraOrigin;
  road: Pick<RealRoad, 'sample'>;
  rect: RoadRect;
  floor: (x: number, z: number) => number;
  allowed?: (x: number, z: number, gap: number) => boolean;
};

const spacing = 4;
const block = 16;
const setback = RAIL_OFFSET + 1.4;

export function* slopePatches({ road, rect, floor, allowed, origin }: SlopeSite): Generator<void, SlopePatch[]> {
  const patches: SlopePatch[] = [];
  const ox = origin?.x ?? 0, oz = origin?.z ?? 0;
  const minX = rect.ix * rect.sizeX, minZ = rect.iz * rect.sizeZ;
  const endX = minX + rect.sizeX, endZ = minZ + rect.sizeZ;
  const point = new Vector3();
  let work = 0;
  for (let j = minZ; j < endZ; j += block) for (let i = minX; i < endX; i += block) {
    const bounds = new Box3(), roots: number[] = [], crowns: number[] = [], slopes: number[] = [];
    for (let z = j; z < Math.min(j + block, endZ); z += spacing) {
      for (let x = i; x < Math.min(i + block, endX); x += spacing) {
        const cx = x + 2, cz = z + 2;
        const dx = (floor(x + spacing, cz) - floor(x, cz)) / spacing;
        const dz = (floor(cx, z + spacing) - floor(cx, z)) / spacing;
        const steepness = dx * dx + dz * dz;
        if (steepness < .023 || steepness > 1.24) continue;
        const site = road.sample(cx, cz);
        const gap = site.offset - site.radius;
        if (!Number.isFinite(gap) || gap > 32 || gap < setback - 2.9 || site.structure !== 'road') continue;
        if (site.cut > .72 && gap < 17) continue;

        const random = mulberry32(hash3(x - ox, z - oz, 5217) * 4294967296);
        const contour = Math.atan2(dx, -dz);
        const cover = 1 - MathUtils.smoothstep(steepness, .45, 1.24);
        const groups = Math.floor((2 + 5 * random()) * cover);
        for (let n = 0; n < groups; n++) {
          const px = x + random() * spacing, pz = z + random() * spacing;
          const angle = contour + (random() - .5) * .85;
          const tx = Math.cos(angle), tz = Math.sin(angle);
          const height = .35 + random() * .44;
          const warmth = random();
          const count = 3 + Math.floor(random() * 5);
          const first = roots.length;
          for (let k = 0; k < count; k++) {
            const u = (k - (count - 1) * .5 + random() * .7) * height * .69;
            const v = (random() - .5) * .55;
            const rx = px + tx * u - tz * v, rz = pz + tz * u + tx * v;
            const size = height * (.68 + random() * .53) * (1 - .23 * Math.abs(u));
            const yaw = angle + (random() - .5) * 1.65;
            if (rx < minX || rz < minZ || rx >= endX || rz >= endZ) continue;
            if (gap < setback + 5) {
              const near = road.sample(rx, rz);
              if (near.structure !== 'road' || near.offset - near.radius < setback) continue;
            }
            if (allowed && !allowed(rx, rz, gap)) continue;
            const y = floor(rx, rz);
            if (!Number.isFinite(y)) continue;
            bounds.expandByPoint(point.set(rx, y, rz));
            roots.push(rx, y, rz, size, Math.cos(yaw), Math.sin(yaw), warmth, Math.sqrt(steepness));
            slopes.push(dx, dz);
          }
          const accepted = (roots.length - first) / 8;
          if (accepted < 2) continue;
          const mid = first + 8 * Math.floor(accepted / 2);
          const width = height * (.9 + .31 * accepted);
          const tangent = contour + (angle - contour) * .35;
          crowns.push(roots[mid], roots[mid+1], roots[mid+2], width,
            Math.cos(tangent), Math.sin(tangent), height, warmth, dx, dz);
        }
      }
    }
    if (roots.length) patches.push({
      bounds: bounds.expandByScalar(2.5), roots: new Float32Array(roots), crowns: new Float32Array(crowns),
      slopes: new Float32Array(slopes), origin,
    });
    work += 16 + roots.length / 8;
    if (work >= 640) {
      work = 0;
      yield;
    }
  }
  return patches;
}
