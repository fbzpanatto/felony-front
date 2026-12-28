import * as THREE from 'three';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { loadFafeLand } from '../../places/real-road/fafe-land';
import { HORIZON_RING, mountainStage } from './campos-scene';
import { loadTrack } from './mountain-tracks';
import { loadWind } from './fafe-wind';

function fixture(track: 'haruna' | 'rastro' | 'fafe') {
  const materials = { pilotGrass: new THREE.MeshStandardMaterial() };
  const stage = mountainStage(track, 'down', materials);
  const { mesh, route, update } = stage;
  const { start, gates } = route.course;
  update(...start);
  const ridge = mesh.getObjectByName(HORIZON_RING) as THREE.Mesh;
  const sample = route.horizonAt;
  let samples = 0;
  route.horizonAt = (x, z) => {
    samples++;
    return sample(x, z);
  };
  const region = ([x, z]: readonly number[]) => Math.floor(x / 160) + ',' + Math.floor(z / 160);
  const crossings = gates.filter((point, i) => region(point) !== region(gates[i - 1] ?? start));
  return { mesh, ridge, update, start, crossings, samples: () => samples };
}

describe('Mountain stage preparation', () => {
  beforeAll(async () => {
    await Promise.all([loadTrack('haruna'), loadTrack('rastro'), loadTrack('fafe'), loadFafeLand(), loadWind()]);
  });

  it('resumes a sliced horizon without exposing unfinished geometry or replacing GPU attributes', () => {
    const { mesh, ridge, update, start, crossings, samples } = fixture('haruna');
    const parts = mesh.children.slice();
    const position = ridge.geometry.getAttribute('position'), normal = ridge.geometry.getAttribute('normal');
    const heights = position.array.slice();
    let time = 0;
    spyOn(performance, 'now').and.callFake(() => time += 3);
    for (let i = 0; i < 4; i++) update(...start, 0);
    expect(samples()).toBeGreaterThan(0);
    expect(samples()).toBeLessThan(position.count);
    expect(parts.every((p, i) => mesh.children[i] === p)).toBeTrue();
    expect(position.array.every((v, i) => v === heights[i])).toBeTrue();
    update(...crossings[0]);
    expect(ridge.geometry.getAttribute('position')).toBe(position);
    expect(ridge.geometry.getAttribute('normal')).toBe(normal);
    const reference = fixture('haruna');
    reference.update(...crossings[0]);
    for (const key of ['position', 'normal']) {
      const expected = reference.ridge.geometry.getAttribute(key).array;
      expect(ridge.geometry.getAttribute(key).array.every((v, i) => Object.is(v, expected[i]))).toBeTrue();
    }
    expect(ridge.geometry.boundingSphere!.equals(reference.ridge.geometry.boundingSphere!)).toBeTrue();
  });

  it('hides the open world while the mountain stands and gives back only what it hid', () => {
    const scene = new THREE.Scene(), { mesh } = fixture('rastro');
    const [town, sleeping, car] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    town.userData[STATIC_SHADOW] = sleeping.userData[STATIC_SHADOW] = true;
    sleeping.visible = false;
    scene.add(town, sleeping, car);
    for (let run = 0; run < 2; run++) {
      scene.add(mesh);
      expect([mesh, town, sleeping, car].map(root => root.visible)).toEqual([true, false, false, true]);
      scene.remove(mesh);
      expect([town, sleeping, car].map(root => root.visible)).toEqual([true, false, true]);
    }
  });

  it('prepares consecutive Fafe crossings once and keeps the wind farm attached', () => {
    const { mesh, update, start, crossings, samples } = fixture('fafe');
    const farm = mesh.getObjectByName('Fafe · Parque eólico');
    const total = mesh.children.length;
    spyOn(performance, 'now').and.returnValue(0);
    update(...start, 0);
    const first = samples();
    expect(first).toBeGreaterThan(0);
    update(...start, 0);
    const both = samples();
    expect(both).toBeGreaterThan(first);
    update(...start, 0);
    for (const point of crossings.slice(0, 2)) {
      update(...point);
      expect(samples()).toBe(both);
      expect(mesh.children.length).toBe(total);
      expect(mesh.getObjectByName('Fafe · Parque eólico')).toBe(farm);
    }
  });

  it('uses the Rastro countdown to prepare both opening crossings', () => {
    const { update, start, crossings, samples } = fixture('rastro');
    spyOn(performance, 'now').and.returnValue(0);
    update(...start, 0);
    const first = samples();
    update(...start, 0);
    const prepared = samples();
    expect(prepared).toBeGreaterThan(first);
    for (const point of crossings.slice(0, 2)) update(...point);
    expect(samples()).toBe(prepared);
  });

  it('cancels on exit and handles an unpredicted jump and return without stale tiles', () => {
    const { mesh, ridge, update, start, crossings, samples } = fixture('rastro');
    const scene = new THREE.Scene();
    scene.add(mesh);
    const total = mesh.children.length;
    const origin = ridge.position.clone();
    const active = mesh.children[1];
    const dispose = spyOn(ridge.geometry, 'dispose');
    spyOn(performance, 'now').and.returnValue(0);
    update(...start, 0);
    const before = samples();
    expect(before).toBeGreaterThan(0);
    scene.remove(mesh);
    scene.add(mesh);
    update(...start, 0);
    expect(samples()).toBeGreaterThan(before);
    expect(mesh.children[1]).toBe(active);
    const jump = crossings.at(-1)!;
    update(...jump);
    expect(ridge.position.x).toBe((Math.floor(jump[0] / 160) + .5) * 160);
    expect(ridge.position.z).toBe((Math.floor(jump[1] / 160) + .5) * 160);
    expect(mesh.children.length).toBe(total);
    update(...start);
    expect(ridge.position.equals(origin)).toBeTrue();
    expect(mesh.children[1]).toBe(active);
    expect(dispose).not.toHaveBeenCalled();
  });
});
