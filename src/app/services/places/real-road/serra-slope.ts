import * as T from 'three';
import { afterChunkViews, onChunkView } from '../../graphics/chunk-view-cull';
import { curvedBlades, bladeInk } from './serra-blades';
import { SerraHillside } from './serra-hillside';
import { DryBankGrass, inDryBank } from './serra-dry-grass';
import { slopePatches, type SlopePatch, type SlopeSite } from './serra-clumps';

const frames = new WeakMap<T.Scene, SlopeFrame>();
const limit = 1536;
const range = 52;

class SlopeFrame {
  private readonly hillside: SerraHillside;
  private dry?: DryBankGrass;
  private used = 0;
  private readonly geometry = curvedBlades();
  private readonly mesh = new T.Mesh(this.geometry, bladeInk());
  private readonly coords = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4);
  private readonly habit = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4);
  private readonly soilPoint = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4);
  private readonly eye = new T.Vector3();
  private readonly box = new T.Box3();
  private readonly sphere = new T.Sphere();
  private count = 0;

  constructor(private readonly scene: T.Scene) {
    this.hillside = new SerraHillside(scene);
    this.mesh.name = 'SP-123 · Capim de encosta';
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.geometry.setAttribute('rootSize', this.coords.setUsage(T.DynamicDrawUsage));
    this.geometry.setAttribute('habit', this.habit.setUsage(T.DynamicDrawUsage));
    this.geometry.setAttribute('soilPoint', this.soilPoint.setUsage(T.DynamicDrawUsage));
    this.scene.add(this.mesh);
    afterChunkViews(scene, () => this.finish());
  }

  collect(patches: SlopePatch[], camera: T.Camera, frustum: T.Frustum, offset: T.Vector3, focus?: T.Vector3) {
    const perspective = camera instanceof T.PerspectiveCamera;
    this.eye.setFromMatrixPosition(camera.matrixWorld).sub(offset);
    if (!perspective && focus) this.eye.copy(focus);
    this.hillside.collect(patches, this.eye, frustum, offset);
    const view = camera.matrixWorldInverse.elements;
    const scale = camera.projectionMatrix.elements[5] * .5;
    const origin = this.scene.position;
    for (const patch of patches) {
      if (this.used >= limit) return;
      if (patch.bounds.distanceToPoint(this.eye) >= range) continue;
      if (!frustum.intersectsBox(this.box.copy(patch.bounds).translate(offset))) continue;
      const a = patch.roots;
      const ox = patch.origin?.x ?? 0, oz = patch.origin?.z ?? 0;
      for (let i = 0; i < a.length; i += 8) {
        const point = this.sphere.center.fromArray(a, i);
        const d2 = point.distanceToSquared(this.eye);
        if (d2 >= range * range) continue;
        point.add(offset);
        this.sphere.radius = a[i + 3] * 2.6;
        if (!frustum.intersectsSphere(this.sphere)) continue;
        const depth = perspective ? -(view[2]*point.x + view[6]*point.y + view[10]*point.z + view[14]) : 1;
        const height = a[i + 3];
        const visible = T.MathUtils.smoothstep(height * scale / Math.max(.1,depth), .008, .018);
        const far = 32 + 20 * Math.min(1, height);
        const size = height * visible * (1 - T.MathUtils.smoothstep(d2, 24 * 24, far * far));
        if (size < .035) continue;
        const dx = patch.slopes[i / 4], dz = patch.slopes[i / 4 + 1];
        this.used++;
        const soilX = a[i] - ox, soilZ = a[i + 2] - oz;
        if (inDryBank(soilX, soilZ)) {
          this.dry ??= new DryBankGrass(this.scene, limit);
          this.dry.add(a, i, size, point, origin, dx, dz, soilX, soilZ);
          if (this.used === limit) return;
          continue;
        }
        this.coords.setXYZW(this.count, point.x - origin.x, point.y - origin.y, point.z - origin.z, size);
        this.habit.setXYZW(this.count, a[i + 4], a[i + 5], a[i + 6], a[i + 7]);
        this.soilPoint.setXYZW(this.count, soilX, soilZ, dx, dz);
        this.count++;
        if (this.used === limit) return;
      }
    }
  }

  private finish() {
    this.hillside.finish();
    this.dry?.finish();
    this.used = 0;
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (!this.count) return;
    for (const attr of [this.coords, this.habit, this.soilPoint]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
    this.count = 0;
  }
}

export function* mountSlopeGrass(root: T.Group, site: SlopeSite) {
  const patches = yield* slopePatches(site);
  if (!patches.length) return;
  onChunkView(root, (camera, frustum, offset, focus, _, scene, view) => {
    if (!view.anime) return;
    let frame = frames.get(scene);
    if (!frame) {
      frame = new SlopeFrame(scene);
      frames.set(scene, frame);
    }
    frame.collect(patches, camera, frustum, offset, focus);
  });
}
