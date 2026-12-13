import type { BufferGeometry } from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import type { DistrictPoint } from '../../models/organic-district-geometry';
import { Faces, type Vec } from './building-kit/geometry';

export const MEDIAN_WALL_WIDTH = 0.28;
export const MEDIAN_MARGIN = 0.02;
const TOP = 0.46;
const SHOULDER = TOP - 0.07;

export interface MedianJoint {
  readonly outer: DistrictPoint;
  readonly inner: DistrictPoint;
}

export function medianJoint(prev: DistrictPoint, at: DistrictPoint, next: DistrictPoint, inward: number): MedianJoint {
  const ax = at.x - prev.x, az = at.z - prev.z, bx = next.x - at.x, bz = next.z - at.z;
  const a = Math.hypot(ax, az), b = Math.hypot(bx, bz);
  const divisor = a * b + ax * bx + az * bz;
  if (divisor <= 1e-12) return { outer: at, inner: at };
  const dx = -inward * (az * b + bz * a) / divisor;
  const dz = inward * (ax * b + bx * a) / divisor;
  // A short edge at a tile boundary can end before its full-width miter.
  const limit = Math.min(a, b) * 0.49 * divisor / Math.abs(ax * bz - az * bx);
  const offset = (distance: number): DistrictPoint => ({ x: at.x + dx * distance, z: at.z + dz * distance });
  return { outer: offset(Math.min(MEDIAN_MARGIN, limit / 2)), inner: offset(Math.min(MEDIAN_MARGIN + MEDIAN_WALL_WIDTH, limit)) };
}

export class MedianFaces {
  private readonly stone = new Faces();
  private readonly cap = new Faces();

  constructor(private readonly origin: DistrictPoint) {}

  add(start: MedianJoint, end: MedianJoint, closeStart: boolean, closeEnd: boolean): void {
    const point = (p: DistrictPoint, y: number): Vec => [p.x - this.origin.x, y, p.z - this.origin.z];
    const side = (a: DistrictPoint, b: DistrictPoint): void => {
      const bottomA = point(a, SIDEWALK_H), bottomB = point(b, SIDEWALK_H);
      const midA = point(a, SHOULDER), midB = point(b, SHOULDER);
      this.stone.poly([bottomA, midA, midB, bottomB], [[0, 0], [0, 1], [1, 1], [1, 0]]);
      this.cap.poly([midA, point(a, TOP), point(b, TOP), midB], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    };
    side(start.outer, end.outer);
    side(end.inner, start.inner);
    if (closeStart) side(start.inner, start.outer);
    if (closeEnd) side(end.outer, end.inner);
    this.cap.poly([point(start.outer, TOP), point(start.inner, TOP), point(end.inner, TOP), point(end.outer, TOP)]);
  }

  build(): readonly (readonly [string, BufferGeometry])[] {
    return [['parkRock', this.stone.build()], ['parkGravel', this.cap.build()]];
  }
}
