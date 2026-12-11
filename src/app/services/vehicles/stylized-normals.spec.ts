import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { wheelSlotsFor } from './factory/wheels';
import { getStylizedRigModule } from './stylized/registry';
import { StylizedRig, StylizedRigContext } from './stylized/types';
import { FACET_POLICE_RIG } from './stylized-facet-police-car';
import { buildStylizedPoliceRig, disposeStylizedPoliceAssets } from './stylized-police-car';

const ZERO_NORMAL = 1e-6;

function badVertices(root: THREE.Object3D): string[] {
  const out: string[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    const nor = mesh.geometry.getAttribute('normal');
    if (!pos || !nor) {
      out.push(`${mesh.name || 'mesh'}: missing position or normal`);
      return;
    }
    let invalid = 0;
    let zero = 0;
    for (let i = 0; i < pos.count; i++) {
      const values = [pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)];
      if (!values.every(Number.isFinite)) invalid++;
      else if (Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) < ZERO_NORMAL) zero++;
    }
    if (invalid + zero > 0) out.push(`${mesh.name || (mesh.material as THREE.Material).name || 'mesh'}: ${invalid} invalid, ${zero} zero of ${pos.count}`);
  });
  return out;
}

function context(type: VehicleType): StylizedRigContext {
  const spec = CONFIG.VEHICLES[type];
  const lamp = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial();
  return {
    spec: { len: spec.len, wid: spec.wid, hgt: spec.hgt },
    slots: wheelSlotsFor(type, spec),
    lamps: { head: lamp(), tail: lamp(), blinker: lamp() },
    sirens: { sirenR: lamp(), sirenB: lamp() },
    bodyColor: 0x8a8f96,
  };
}

describe('stylized rig normals', () => {
  for (const type of Object.keys(CONFIG.VEHICLES) as VehicleType[]) {
    const module = getStylizedRigModule(type);
    if (!module) continue;
    it(`${type} has no NaN and no zero-length normals`, () => {
      const rig: StylizedRig = module.build(context(type));
      expect(badVertices(rig.root).join('\n')).toBe('');
      module.disposeAssets();
    });
  }

  it('facet interceptor has no NaN and no zero-length normals', () => {
    const rig = FACET_POLICE_RIG.build(context('interceptor'));
    expect(badVertices(rig.root).join('\n')).toBe('');
    FACET_POLICE_RIG.disposeAssets();
  });

  it('legacy interceptor has no NaN and no zero-length normals', () => {
    const { lamps, sirens, slots, spec } = context('interceptor');
    const rig = buildStylizedPoliceRig(spec, slots, { head: lamps.head, tail: lamps.tail, sirenR: sirens!.sirenR, sirenB: sirens!.sirenB });
    expect(badVertices(rig.root).join('\n')).toBe('');
    disposeStylizedPoliceAssets();
  });
});
