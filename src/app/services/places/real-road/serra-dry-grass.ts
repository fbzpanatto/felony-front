import * as T from 'three';
import { bladeInk } from './serra-blades';
import { paintBlades } from './serra-tussocks';

// Local SP-123 coordinates of the grass study, separate from the forest pilot.
export function inDryBank(x: number, z: number): boolean {
  const dx = x + 1986.302, dz = z - 7641.822;
  const along = .34 * dx + .94 * dz;
  const side = .94 * dx - .34 * dz;
  return along >= -12 && along < 96 && side >= 5 && side < 48;
}

export class DryBankGrass {
  private readonly mesh: T.InstancedMesh;
  private readonly soil: T.InstancedBufferAttribute;
  private readonly slope: T.InstancedBufferAttribute;
  private readonly matrix = new T.Matrix4();
  private count = 0;

  constructor(scene: T.Scene, capacity: number) {
    this.soil = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
    const geometry = paintBlades(new T.BufferGeometry(), 'fine');
    geometry.setAttribute('drySoil', this.soil);
    this.slope = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('drySlope', this.slope);
    this.mesh = new T.InstancedMesh(geometry, bladeInk(), capacity);
    this.mesh.name = 'SP-123 · Dry Thin Grass';
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  add(roots: Float32Array, i: number, size: number, point: T.Vector3, origin: T.Vector3, dx: number, dz: number,
      soilX: number, soilZ: number) {
    const c = roots[i + 4] * size, s = roots[i + 5] * size;
    this.matrix.set(
      c, 0, -s, point.x - origin.x,
      0, size, 0, point.y - origin.y,
      s, 0, c, point.z - origin.z,
      0, 0, 0, 1,
    );
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.soil.setXYZW(this.count, soilX, soilZ, roots[i + 6], roots[i + 7]);
    this.slope.setXY(this.count, dx, dz);
    this.count++;
  }

  finish() {
    this.mesh.visible = this.count > 0;
    this.mesh.count = this.count;
    if (!this.count) return;
    for (const attr of [this.mesh.instanceMatrix, this.soil, this.slope]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
    this.count = 0;
  }
}
