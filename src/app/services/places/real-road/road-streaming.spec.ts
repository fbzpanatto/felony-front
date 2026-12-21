import * as T from 'three';
import { drain } from '../../city/street-pacer';
import { roadTerrain, TERRAIN_STEP } from './road-mesh';
import { surfaceNormals } from './surface-normals';

describe('Streamed road geometry', () => {
  function advanceClock() {
    let clock = 0;
    spyOn(performance, 'now').and.callFake(() => clock += 3);
  }

  it('reuses surveyed heights across rows without changing slopes or edge samples', () => {
    const samples = new Set<string>();
    const height = (x: number, z: number) => .013*x*x - .041*x*z + .053*z*z;
    const road = {
      heightAt(x: number, z: number) {
        const key = x + ',' + z;
        expect(samples.has(key)).toBeFalse();
        samples.add(key);
        return height(x,z);
      },
      sample: () => ({ cut: 0, along: 0, grade: 0, gate: 0, height: 0, offset: 20, radius: 0, structure: 'road' }),
      terrainHeight: height,
    };
    const material = new T.MeshStandardMaterial();
    const rect = { ix: -.5, iz: -1, sizeX: 32, sizeZ: 24 };
    const d = TERRAIN_STEP;
    let count = 0;
    advanceClock();
    const job = roadTerrain(road, rect, material, (_,x,z,_gap,slope) => {
      const expected = Math.hypot(height(x+d,z)-height(x-d,z),height(x,z+d)-height(x,z-d)) / (2*d);
      expect(slope).toBe(expected);
      count++;
    });
    expect(job.next().done).toBeFalse();
    expect(count).toBeLessThan(63);
    const { mesh } = drain(job);
    expect(count).toBe(63);
    expect(samples.size).toBe(11 * 9);
    expect(mesh.geometry.getAttribute('position').count).toBe(count);
    mesh.geometry.dispose();
    material.dispose();
  });

  it('resumes indexed normals with byte-identical Three.js output across shared and degenerate faces', () => {
    const geom = new T.BufferGeometry();
    const points = new Float32Array(17000 * 3);
    const index: number[] = [];
    for (let i = 0; i < points.length; i++) points[i] = (i % 73) * .031 + (i % 41) ** 2 * .017;
    for (let i = 2; i < 17000; i++) index.push(i-2, i-1, i, i, i, 0);
    geom.setAttribute('position', new T.BufferAttribute(points, 3));
    geom.setIndex(index);
    const reference = geom.clone();
    reference.computeVertexNormals();
    advanceClock();
    const job = surfaceNormals(geom);
    expect(job.next().done).toBeFalse();
    expect(geom.hasAttribute('normal')).toBeFalse();
    drain(job);
    const expected = new Uint8Array(reference.getAttribute('normal').array.buffer);
    const actual = new Uint8Array(geom.getAttribute('normal').array.buffer);
    expect(actual.length).toBe(expected.length);
    expect(actual.findIndex((byte, i) => byte !== expected[i])).toBe(-1);
    geom.dispose();
    reference.dispose();
  });
});
