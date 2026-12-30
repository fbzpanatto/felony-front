import * as THREE from 'three';
import { perfBegin, perfEnd } from '../../models/perf-probe';
import type { BatchModels } from './building-lod';
import { LAYER } from './geometry';

const SLOTS = 8;
const BASE_MARGIN = 4;
const SHADOW_SNAP_MARGIN = 4;
const MAX_DRIFT = 8;
const LOW_CASTER_TOP = 0.6;
const PLANE_FLOATS = 24;

const _m = new THREE.Matrix4();
const _vp = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _box = new THREE.Box3();
const _axis = new THREE.Vector3();

interface InstanceInfo {
  active: boolean;
  visible: boolean;
  geometryIndex: number;
}

/** Private fields of the pinned three.js BatchedMesh that the draw list is written through. */
interface BatchInternals {
  _instanceInfo: InstanceInfo[];
  _geometryInfo: { start: number; count: number }[];
  _multiDrawStarts: Int32Array;
  _multiDrawCounts: Int32Array;
  _multiDrawCount: number;
  _indirectTexture: THREE.DataTexture | null;
  _visibilityChanged: boolean;
}

function castsCityShadow(box: THREE.Box3, matrix: THREE.Matrix4, layer?: number): boolean {
  if (layer === LAYER.detalhe || layer === LAYER.mobiliario) return false;
  const width = (box.max.x - box.min.x) * _axis.setFromMatrixColumn(matrix, 0).length();
  const depth = (box.max.z - box.min.z) * _axis.setFromMatrixColumn(matrix, 2).length();
  if (Math.min(width, depth) < 0.45) return false;
  const height = (box.max.y - box.min.y) * _axis.setFromMatrixColumn(matrix, 1).length();
  return height >= 1.6 || (height >= 0.35 && Math.max(width, depth) >= 4);
}

// Batch AABBs are world coordinates (chunks attach before joining the offset scene), so planes move back by the render origin.
function readPlanes(camera: THREE.Camera, out: Float32Array, origin: { readonly x: number; readonly z: number }): void {
  _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_vp, camera.coordinateSystem);
  for (let i = 0; i < 6; i++) {
    const p = _frustum.planes[i];
    out[i * 4] = p.normal.x;
    out[i * 4 + 1] = p.normal.y;
    out[i * 4 + 2] = p.normal.z;
    out[i * 4 + 3] = p.constant - p.normal.x * origin.x - p.normal.z * origin.z;
  }
}

/** AABB (centre, half extents at `o`) against 6 planes, grown by `margin` metres. */
function hits(planes: Float32Array, b: Float32Array, o: number, margin: number): boolean {
  const cx = b[o], cy = b[o + 1], cz = b[o + 2], hx = b[o + 3], hy = b[o + 4], hz = b[o + 5];
  for (let p = 0; p < PLANE_FLOATS; p += 4) {
    const a = planes[p], c = planes[p + 1], d = planes[p + 2];
    if (a * cx + c * cy + d * cz + planes[p + 3] + Math.abs(a) * hx + Math.abs(c) * hy + Math.abs(d) * hz < -margin) return false;
  }
  return true;
}

class CulledBatch {
  stale = true;
  private unsent = false;
  private readonly batch: BatchInternals;
  private readonly aabb: Float32Array;
  private readonly caster: Uint8Array;
  private readonly order: Int32Array;
  private readonly indexBytes: number;
  private readonly distant?: Uint8Array;
  private mainCount = 0;
  private shadowCount = 0;

  constructor(readonly mesh: THREE.BatchedMesh, layers?: Uint8Array, private readonly models?: BatchModels) {
    this.batch = mesh as unknown as BatchInternals;
    const infos = this.batch._instanceInfo;
    const n = infos.length;
    if (models?.distant.size) this.distant = new Uint8Array(n);
    this.aabb = new Float32Array(n * 6);
    this.caster = new Uint8Array(n);
    this.order = new Int32Array(n);
    this.indexBytes = mesh.geometry.getIndex()?.array.BYTES_PER_ELEMENT ?? 1;
    for (let i = 0; i < n; i++) {
      mesh.getBoundingBoxAt(infos[i].geometryIndex, _box);
      mesh.getMatrixAt(i, _m);
      const casts = mesh.castShadow && !models?.covered.has(infos[i].geometryIndex) && castsCityShadow(_box, _m, layers?.[i]);
      _box.applyMatrix4(_m.premultiply(mesh.matrixWorld));
      const o = i * 6;
      this.aabb[o] = (_box.min.x + _box.max.x) / 2;
      this.aabb[o + 1] = (_box.min.y + _box.max.y) / 2;
      this.aabb[o + 2] = (_box.min.z + _box.max.z) / 2;
      this.aabb[o + 3] = (_box.max.x - _box.min.x) / 2;
      this.aabb[o + 4] = (_box.max.y - _box.min.y) / 2;
      this.aabb[o + 5] = (_box.max.z - _box.min.z) / 2;
      this.caster[i] = casts && _box.max.y >= LOW_CASTER_TOP ? 1 : 0;
    }
    if (!this.caster.includes(1)) mesh.castShadow = false;
    const starts = this.batch._multiDrawStarts;
    const counts = this.batch._multiDrawCounts;
    let shadowStarts: Int32Array | undefined;
    let filtered: Int32Array | undefined;
    const main = (): void => {
      this.batch._multiDrawStarts = starts;
      this.batch._multiDrawCounts = counts;
      this.batch._multiDrawCount = this.mainCount;
    };
    mesh.onBeforeRender = main;
    mesh.onAfterShadow = main;
    mesh.onBeforeShadow = (): void => {
      // Preserve gl_DrawID and the main pass order without uploading another indirect texture.
      filtered ??= new Int32Array(n);
      if (models) shadowStarts ??= new Int32Array(n);
      let end = 0;
      for (let i = 0; i < this.shadowCount; i++) {
        const id = this.order[i];
        if (models && shadowStarts && this.caster[id]) {
          const full = infos[id].geometryIndex;
          const geo = this.batch._geometryInfo[models.shadow.get(full) ?? full];
          shadowStarts[i] = geo.start * this.indexBytes;
          filtered[i] = geo.count;
        } else {
          filtered[i] = this.caster[id] ? counts[i] : 0;
        }
        if (filtered[i]) end = i + 1;
      }
      if (shadowStarts) this.batch._multiDrawStarts = shadowStarts;
      this.batch._multiDrawCounts = filtered;
      this.batch._multiDrawCount = end;
    };
  }

  get disposed(): boolean {
    return this.batch._indirectTexture === null;
  }

  get pendingVisibility(): boolean {
    return this.batch._visibilityChanged;
  }

  get inScene(): boolean {
    const group = this.mesh.parent;
    return !!group && !!group.parent && group.visible;
  }

  rebuild(renderer: THREE.WebGLRenderer, view: Float32Array | null, shadow: Float32Array | null,
    margin: number, cameraPlanes: Float32Array, pixelScale: number): void {
    const infos = this.batch._instanceInfo, geos = this.batch._geometryInfo;
    const texture = this.batch._indirectTexture as THREE.DataTexture;
    const data = texture.image.data as unknown as Uint32Array;
    const n = infos.length, order = this.order, aabb = this.aabb, caster = this.caster;
    const shadowMargin = margin + SHADOW_SNAP_MARGIN;
    const shadowFirst = view === null;
    let head = 0, tail = 0;
    for (let i = 0; i < n; i++) {
      if (!infos[i].active || !infos[i].visible) continue;
      const casts = shadow !== null && caster[i] === 1 && hits(shadow, aabb, i * 6, shadowMargin);
      const visible = view === null || hits(view, aabb, i * 6, margin);
      if (shadowFirst ? casts : visible) order[head++] = i;
      else if (shadowFirst ? visible : casts) order[n - 1 - tail++] = i;
    }
    order.copyWithin(head, n - tail, n);
    const total = head + tail;
    const bytes = this.indexBytes;
    let changed = this.stale || this.unsent;
    for (let k = 0; k < total; k++) {
      const i = order[k];
      if (data[k] !== i) {
        data[k] = i;
        changed = true;
      }
      let geometry = infos[i].geometryIndex;
      if (this.distant && this.models) {
        const alternate = this.models.distant.get(geometry);
        if (alternate !== undefined) {
          const offset = i * 6;
          const depth = view ? 1 : Math.max(1, cameraPlanes[20] * aabb[offset] + cameraPlanes[21] * aabb[offset + 1]
            + cameraPlanes[22] * aabb[offset + 2] + cameraPlanes[23] - Math.hypot(aabb[offset + 3], aabb[offset + 4], aabb[offset + 5]));
          this.distant[i] = pixelScale < depth * (this.distant[i] ? 9 : 7) ? 1 : 0;
          if (this.distant[i]) geometry = alternate;
        }
      }
      const g = geos[geometry];
      this.batch._multiDrawStarts[k] = g.start * bytes;
      this.batch._multiDrawCounts[k] = g.count;
    }
    this.mainCount = shadowFirst ? total : head;
    this.shadowCount = shadowFirst ? head : total;
    this.batch._multiDrawCount = this.mainCount;
    this.batch._visibilityChanged = false;
    this.stale = false;
    if (!changed) return;
    // Nothing reads an empty list: batches of the off-screen prefetch ring skip the upload until they draw.
    this.unsent = total === 0;
    if (!this.unsent) {
      texture.needsUpdate = true;
      // Uploading between draws would break the render pass, so it happens before the frame.
      const start = perfBegin();
      renderer.initTexture(texture);
      perfEnd('gfx.batchUpload', start);
    }
  }
}

/** Lists are rebuilt in rolling slots, so the margin must cover the camera travel of one full round. */
export class BatchCuller {
  private readonly batches: CulledBatch[] = [];
  private readonly view = new Float32Array(PLANE_FLOATS);
  private readonly lastPosition = new THREE.Vector3();
  private lastHalfWidth = 0;
  private readonly shadow = new Float32Array(PLANE_FLOATS);
  private frame = 0;
  private readonly lastView = new Float32Array(PLANE_FLOATS);
  private readonly viewBeforeCut = new Float32Array(PLANE_FLOATS);
  private camera?: THREE.Camera;
  private settle = 0;
  private originX?: number;
  private originZ?: number;
  private afterCut = false;
  private lastScale = 0;
  private lastPerspective = false;
  private lastShadows = false;

  attach(mesh: THREE.BatchedMesh, layers?: Uint8Array, models?: BatchModels): void {
    this.batches.push(new CulledBatch(mesh, layers, models));
  }

  /** Traffic runs before the camera, so after a cut the planes are stale until the next tick. */
  releaseView(): void {
    this.view.fill(0);
    this.originX = this.originZ = undefined;
  }

  tick(renderer: THREE.WebGLRenderer, camera: THREE.Camera, shadowCamera: THREE.Camera, origin: { readonly x: number; readonly z: number },
    shadowMoved = false): void {
    this.frame++;
    if (camera !== this.camera) this.viewBeforeCut.set(this.lastView);
    this.camera = camera;
    camera.updateMatrixWorld();
    readPlanes(camera, this.view, origin);
    const halfWidth = (camera as THREE.OrthographicCamera).right ?? 0;
    const drift = camera.position.distanceTo(this.lastPosition) + Math.abs(halfWidth - this.lastHalfWidth);
    this.lastPosition.copy(camera.position);
    this.lastHalfWidth = halfWidth;

    const perspective = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true;
    const shadows = renderer.shadowMap.enabled;
    if (shadows) readPlanes(shadowCamera, this.shadow, origin);
    const pixelScale = (renderer.domElement?.height ?? 1080) * Math.abs(camera.projectionMatrix.elements[5]) * 0.5;
    let moved = pixelScale !== this.lastScale;
    this.lastScale = pixelScale;
    for (let i = 0; i < PLANE_FLOATS && !moved; i++) moved = this.view[i] !== this.lastView[i];
    // A diagonal step at the limit can round up and trigger a cut every frame.
    const cut = Math.fround(drift) > MAX_DRIFT || origin.x !== this.originX || origin.z !== this.originZ;
    this.originX = origin.x;
    this.originZ = origin.z;
    const resume = this.afterCut && drift > 0;
    if (cut || resume) this.afterCut = cut;
    if (cut || moved || drift > 0) {
      this.lastView.set(this.view);
      this.settle = cut ? 0 : SLOTS + 1;
    } else if (this.settle) this.settle--;
    const force = cut || resume || perspective !== this.lastPerspective || shadows !== this.lastShadows;
    this.lastPerspective = perspective;
    this.lastShadows = shadows;

    const margin = BASE_MARGIN + (cut ? 0 : Math.min(drift, MAX_DRIFT)) * SLOTS * 1.5;
    const view = perspective ? null : this.view;
    const shadow = shadows ? this.shadow : null;
    const slot = this.frame % SLOTS;
    let live = 0;
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      if (b.disposed) continue;
      this.batches[live++] = b;
      if (!b.inScene) {
        b.stale = true;
        continue;
      }
      const shadowChanged = shadows && shadowMoved && b.mesh.castShadow;
      if (force || shadowChanged || b.stale || b.pendingVisibility || (this.settle && i % SLOTS === slot)) b.rebuild(renderer, view, shadow, margin, this.view, pixelScale);
    }
    this.batches.length = live;
  }

  inView(x: number, y: number, z: number, margin: number, beforeCut = false): boolean {
    const v = beforeCut ? this.viewBeforeCut : this.view;
    for (let p = 0; p < PLANE_FLOATS; p += 4) {
      if (v[p] * x + v[p + 1] * y + v[p + 2] * z + v[p + 3] < -margin) return false;
    }
    return true;
  }
}
