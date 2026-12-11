import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { wheelSlotsFor } from './factory/wheels';
import { FACET_POLICE_RIG } from './stylized-facet-police-car';

const TRIANGLE_CAP = 12000;

function triangleCount(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    total += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  });
  return total;
}

describe('facet police rig', () => {
  const spec = CONFIG.VEHICLES.interceptor;
  const lamp = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial();
  const build = () => FACET_POLICE_RIG.build({
    spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt },
    slots: wheelSlotsFor('interceptor', spec),
    lamps: { head: lamp(), tail: lamp(), blinker: lamp() },
    sirens: { sirenR: lamp(), sirenB: lamp() },
    bodyColor: 0x161b2e,
  });

  afterAll(() => FACET_POLICE_RIG.disposeAssets());

  it('integrates its blinkers', () => {
    expect(FACET_POLICE_RIG.hideOriginalBlinkers).toBeTrue();
  });

  it('builds wheels, pivots and hidden sirens and blinkers', () => {
    const { refs } = build();
    expect(refs.wheels.length).toBe(4);
    expect(refs.frontWheelPivots.length).toBe(2);
    expect(refs.sirenR?.visible).toBeFalse();
    expect(refs.sirenB?.visible).toBeFalse();
    expect(refs.blinkerL?.visible).toBeFalse();
    expect(refs.blinkerR?.visible).toBeFalse();
    expect(refs.reverseLamp.visible).toBeFalse();
  });

  it('shades the body flat and stays inside the car length', () => {
    const { root, bodyMesh } = build();
    expect((bodyMesh.material as THREE.MeshStandardMaterial).flatShading).toBeTrue();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.max.z).toBeLessThanOrEqual(spec.len / 2 + 1e-3);
    expect(box.min.z).toBeGreaterThanOrEqual(-spec.len / 2 - 1e-3);
  });

  it('shares cached geometry between spawns and stays low-poly', () => {
    const a = build();
    const b = build();
    expect(a.bodyMesh.geometry).toBe(b.bodyMesh.geometry);
    expect(triangleCount(a.root)).toBeLessThan(TRIANGLE_CAP);
  });
});
