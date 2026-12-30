import * as T from 'three';
import { paintBlades } from './serra-tussocks';
import { bladeInk } from './serra-blades';
import type { SlopePatch } from './serra-clumps';

const capacity = 2048;
const range = 148;
const attribute = () => new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);

export class SerraHillside {
  private readonly mesh = new T.Mesh(paintBlades(new T.InstancedBufferGeometry(), 'slope'), bladeInk('hill'));
  private readonly tuft = attribute();
  private readonly spread = attribute();
  private readonly grade = attribute();
  private readonly box = new T.Box3();
  private readonly sphere = new T.Sphere();
  private count = 0;

  constructor(private readonly scene: T.Scene) {
    this.mesh.name = 'SP-123 · Capim em camadas';
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.geometry.setAttribute('tuft', this.tuft);
    this.mesh.geometry.setAttribute('spread', this.spread);
    this.mesh.geometry.setAttribute('grade', this.grade);
    this.scene.add(this.mesh);
  }

  collect(patches: SlopePatch[], eye: T.Vector3, frustum: T.Frustum, offset: T.Vector3) {
    const origin = this.scene.position;
    for (const patch of patches) {
      if (this.count === capacity) return;
      if (patch.bounds.distanceToPoint(eye) >= range) continue;
      if (!frustum.intersectsBox(this.box.copy(patch.bounds).translate(offset))) continue;
      const a = patch.crowns;
      const ox = patch.origin?.x ?? 0, oz = patch.origin?.z ?? 0;
      for (let i = 0; i < a.length; i += 10) {
        const point = this.sphere.center.fromArray(a, i);
        const d2 = point.distanceToSquared(eye);
        if (d2 >= range * range) continue;
        const height = a[i+6];
        const far = 49 + height * 125;
        if (d2 >= far * far) continue;
        point.add(offset);
        this.sphere.radius = a[i+3] * 1.9;
        if (!frustum.intersectsSphere(this.sphere)) continue;
        const weight = 1 - T.MathUtils.smoothstep(d2, far * far * .38, far * far);
        const size = height * weight * (.4 + .71 * T.MathUtils.smoothstep(d2, 144, 1444));
        if (size < .055) continue;
        this.tuft.setXYZW(this.count, point.x-origin.x, point.y-origin.y, point.z-origin.z, a[i+3] * Math.sqrt(weight));
        this.spread.setXYZW(this.count, a[i+4], a[i+5], size, a[i+7]);
        this.grade.setXYZW(this.count, a[i+8], a[i+9], a[i] - ox, a[i+2] - oz);
        if (++this.count === capacity) return;
      }
    }
  }

  finish() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (!this.count) return;
    for (const attr of [this.tuft, this.spread, this.grade]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * 4);
      attr.needsUpdate = true;
    }
    this.count = 0;
  }
}
