import * as THREE from 'three';
import { MEDIAN_MARGIN, MEDIAN_WALL_WIDTH, MedianFaces, medianJoint } from './median-wall';

describe('median walls', () => {
  it('covers the inset ring once with outward sides and no buried ends', () => {
    const ring = [{ x: 10, z: 20 }, { x: 22, z: 20 }, { x: 22, z: 24 }, { x: 10, z: 24 }];
    const joints = ring.map((point, i) => medianJoint(ring[(i + 3) % 4], point, ring[(i + 1) % 4], 1));
    const faces = new MedianFaces(ring[0]);
    joints.forEach((start, i) => faces.add(start, joints[(i + 1) % 4], false, false));
    const [[, stone], [, cap]] = faces.build();
    expect(stone.getIndex()!.count).toBe(4 * 4 * 3);
    expect(stone.getAttribute('normal').getZ(0)).toBe(-1);
    expect(stone.getAttribute('normal').getZ(4)).toBe(1);
    const index = cap.getIndex()!;
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(cap.getAttribute('position'), index.getX(i));
    let area = 0;
    for (let i = 0; i < index.count; i += 3) {
      const tri = new THREE.Triangle(point(i), point(i + 1), point(i + 2));
      const normal = tri.getNormal(new THREE.Vector3());
      expect(tri.getArea()).toBeGreaterThan(0);
      expect(normal.y).toBeGreaterThanOrEqual(0);
      area += normal.y * tri.getArea();
    }
    const insetArea = (d: number) => (12 - 2 * d) * (4 - 2 * d);
    expect(area).toBeCloseTo(insetArea(MEDIAN_MARGIN) - insetArea(MEDIAN_MARGIN + MEDIAN_WALL_WIDTH), 4);
  });

  it('limits the joint at a short tile edge and closes exposed ends', () => {
    const a = { x: 0, z: 0 }, b = { x: 0.17, z: 0 };
    const start = medianJoint({ x: 0, z: -2 }, a, b, -1);
    const end = medianJoint(a, b, { x: 2, z: 0 }, -1);
    expect(start.inner.x).toBeLessThan(end.inner.x);
    expect(start.inner.z).toBeLessThan(start.outer.z);
    const faces = new MedianFaces(a);
    faces.add(end, start, true, true);
    const [[, stone], [, cap]] = faces.build();
    expect(stone.getIndex()!.count).toBe(8 * 3);
    expect(cap.getIndex()!.count).toBe(10 * 3);
  });
});
