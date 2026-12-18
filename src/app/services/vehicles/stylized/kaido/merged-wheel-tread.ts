import * as THREE from 'three';
import { PartBin } from '../kit';
import { mapNeutralMetal, mapTireProfile, TIRE_TEXTURE } from './tire-texture';

const near = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
const original = new WeakMap<THREE.Material, THREE.Material>();

export function smoothWheelMaterial(material: THREE.Material): THREE.Material | undefined {
  return original.get(material);
}

export function treadMaterial(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const cached = near.get(source);
  if (cached) return cached;
  const material = source.clone();
  material.map = TIRE_TEXTURE;
  near.set(source, material);
  original.set(material, source);
  source.addEventListener('dispose', () => {
    near.delete(source);
    material.dispose();
  });
  return material;
}

export class TreadWheelBin extends PartBin {
  private tread?: Float32Array;

  override add(source: THREE.BufferGeometry, color: number | 'vertex' = 0xffffff): void {
    // The tire is the first lathe. PartBin strips UVs when merging the unindexed parts.
    if (!this.tread && source instanceof THREE.LatheGeometry) {
      const tire = mapTireProfile(source, [0, 24, 44, 64, 192, 212, 232, 256, 256]).toNonIndexed();
      this.tread = tire.getAttribute('uv').array as Float32Array;
      super.add(tire, color);
      source.dispose();
      return;
    }
    super.add(source, color);
  }

  override build(): THREE.BufferGeometry {
    const geometry = super.build();
    if (!this.tread) throw new Error('Missing wheel tread');
    const uv = new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2);
    geometry.setAttribute('uv', uv);
    mapNeutralMetal(geometry);
    uv.array.set(this.tread);
    return geometry;
  }
}
