import * as THREE from 'three';
import { spawnOccluder } from './spawn-occluder';
import { LAYER } from './geometry';

describe('Spawn occluder extraction', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const entry = (yaw = 0) => ({
    geo: geometry, layer: LAYER.construcao,
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(5, 10, 5),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(10, 20, 10)),
  });

  it('keeps actual solid bounds, shrunk and translated into world coordinates', () => {
    const result = spawnOccluder(entry(), new THREE.MeshBasicMaterial(), 80, -80)!;
    expect(result.min.toArray()).toEqual([80.25, 0.25, -79.75]);
    expect(result.max.toArray()).toEqual([89.75, 19.75, -70.25]);
  });

  it('does not invent a solid from a diagonal wall, foliage or a geometry with openings', () => {
    const material = new THREE.MeshBasicMaterial();
    expect(spawnOccluder(entry(Math.PI / 4), material, 0, 0)).toBeNull();
    expect(spawnOccluder({ ...entry(), layer: LAYER.arvore }, material, 0, 0)).toBeNull();
    expect(spawnOccluder({ ...entry(), geo: new THREE.TorusGeometry() }, material, 0, 0)).toBeNull();
  });

  it('ignores transparent and cutout materials', () => {
    expect(spawnOccluder(entry(), new THREE.MeshBasicMaterial({ transparent: true }), 0, 0)).toBeNull();
    expect(spawnOccluder(entry(), new THREE.MeshBasicMaterial({ alphaTest: 0.5 }), 0, 0)).toBeNull();
  });
});
