import * as THREE from 'three';
import { MEDIAN_MARGIN, MEDIAN_WALL_WIDTH, MedianFaces, medianJoint } from './median-wall';

describe('median walls', () => {
  it('uses the interior diagonal for a concave cap on a tight bend', () => {
    const faces = new MedianFaces({ x: 0, z: 0 });
    faces.add({ outer: { x: 0.02, z: 0.02 }, inner: { x: 0.0833, z: 0.0833 } },
      { outer: { x: 0.170158, z: 0.02 }, inner: { x: 0.17237, z: 0.3 } }, false, false);
    const [, [, cap]] = faces.build();
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(cap.getAttribute('position'), cap.index!.getX(i));
    let tops = 0;
    for (let i = 0; i < cap.index!.count; i += 3) {
      const normal = THREE.Triangle.getNormal(point(i), point(i + 1), point(i + 2), new THREE.Vector3());
      expect(normal.y).toBeGreaterThanOrEqual(0);
      if (normal.y > 0) tops++;
    }
    expect(tops).toBe(2);
  });

  it('joins straight continuous spans and keeps the exposed ends', () => {
    const faces = new MedianFaces({ x: 0, z: 0 });
    const [a, b, c] = [0, 2, 5].map(x => ({ outer: { x, z: 0 }, inner: { x, z: 0.28 } }));
    faces.add(a, b, true, false);
    faces.add(b, c, false, true);
    const [[, stone], [, cap]] = faces.build();
    expect(stone.index!.count).toBe(24);
    expect(cap.index!.count).toBe(30);
  });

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
