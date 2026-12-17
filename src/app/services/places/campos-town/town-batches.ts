import * as T from 'three';
import { afterChunkViews } from '../../graphics/chunk-view-cull';

type Batch = { sources: T.InstancedMesh[]; combined?: T.InstancedMesh };
const scenes = new WeakMap<T.Scene, Map<T.BufferGeometry,Batch>>();
const color = new T.Color();

function finish(scene: T.Scene, batch: Batch) {
  const { sources } = batch;
  let mesh = batch.combined;
  if (mesh) mesh.visible = false;
  if (sources.length < 2) {
    sources.length = 0;
    return;
  }
  const first = sources[0];
  let count = 0;
  for (const source of sources) count += source.count;
  if (!mesh || mesh.instanceMatrix.count < count) {
    mesh?.removeFromParent();
    mesh?.dispose();
    mesh = new T.InstancedMesh(first.geometry,first.material,T.MathUtils.ceilPowerOfTwo(count));
    mesh.name = first.name;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (first.instanceColor) {
      mesh.setColorAt(0,color);
      mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    }
    scene.add(mesh);
    batch.combined = mesh;
  }
  mesh.position.copy(first.parent!.position);
  mesh.visible = true;
  mesh.count = 0;
  for (const source of sources) {
    source.visible = false;
    mesh.instanceMatrix.array.set(source.instanceMatrix.array.subarray(0,source.count*16),mesh.count*16);
    if (source.instanceColor) mesh.instanceColor!.array.set(source.instanceColor.array.subarray(0,source.count*3),mesh.count*3);
    mesh.count += source.count;
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  sources.length = 0;
}

// Only combine already culled instances in the same Campos coordinate system.
export function batchTown(scene: T.Scene, mesh: T.InstancedMesh) {
  if (!mesh.visible || !mesh.count || mesh.parent?.parent !== scene) return;
  let batches = scenes.get(scene);
  if (!batches) {
    const frame = new Map<T.BufferGeometry,Batch>();
    afterChunkViews(scene, () => frame.forEach(batch => finish(scene,batch)));
    scenes.set(scene,frame);
    batches = frame;
  }
  let batch = batches.get(mesh.geometry);
  if (!batch) {
    batch = { sources: [] };
    batches.set(mesh.geometry,batch);
  }
  const first = batch.sources[0] ?? batch.combined;
  if (first && (first.material !== mesh.material || !!first.instanceColor !== !!mesh.instanceColor)) return;
  if (batch.sources.length && !batch.sources[0].parent!.matrix.equals(mesh.parent.matrix)) return;
  batch.sources.push(mesh);
}
