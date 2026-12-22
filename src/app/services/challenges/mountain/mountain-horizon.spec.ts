import * as THREE from 'three';
import { HORIZON_RING, mountainStage } from './campos-scene';
import { loadTrack } from './mountain-tracks';

describe('Drift challenge horizon', () => {
  beforeAll(() => loadTrack('rastro'));

  it('paints real relief out to the horizon ring and meets the detailed terrain without a step', () => {
    const stage = mountainStage('rastro', 'down', { pilotGrass: new THREE.MeshStandardMaterial() });
    const route = stage.route, spot = route.sections[Math.floor(route.sections.length / 2)];
    stage.update(spot.p.x, spot.p.z);
    const ridges = stage.mesh.getObjectByName(HORIZON_RING) as THREE.Mesh;
    ridges.geometry.computeBoundingBox();
    const box = ridges.geometry.boundingBox!;
    expect(box.max.x - box.min.x).toBeGreaterThan(250_000);
    expect(box.max.z - box.min.z).toBeGreaterThan(250_000);
    const position = ridges.geometry.getAttribute('position');
    const outer: number[] = [];
    for (let k = 0; k < position.count; k++) {
      expect(Number.isFinite(position.getY(k))).toBeTrue();
      if (Math.max(Math.abs(position.getX(k)), Math.abs(position.getZ(k))) > 3000) outer.push(position.getY(k));
    }
    const mean = outer.reduce((sum, y) => sum + y, 0) / outer.length;
    const spread = Math.sqrt(outer.reduce((sum, y) => sum + (y - mean) ** 2, 0) / outer.length);
    expect(spread).toBeGreaterThan(100);
    expect(route.horizonAt(spot.p.x, spot.p.z)).toBe(route.heightAt(spot.p.x, spot.p.z));
    let step = 0;
    for (let d = 0; d < 6000; d += 10) {
      const x = spot.p.x + d, a = route.horizonAt(x, spot.p.z), b = route.horizonAt(x + 10, spot.p.z);
      step = Math.max(step, Math.abs(b - a));
    }
    expect(step).toBeLessThan(30);
    let reach = 0;
    for (let d = 6000; d < 38000; d += 100) reach = Math.max(reach, Math.abs(route.horizonAt(spot.p.x + d, spot.p.z) - route.horizonAt(spot.p.x + d + 100, spot.p.z)));
    expect(reach).toBeGreaterThan(5);
    expect(reach).toBeLessThan(80);
  });
});
