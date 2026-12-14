import * as THREE from 'three';

interface Variant {
  readonly build: () => THREE.BufferGeometry;
  readonly shadow: boolean;
  readonly onlyShadow?: boolean;
  far?: THREE.BufferGeometry;
}

const variants = new WeakMap<THREE.BufferGeometry, Variant>();

export function withDistanceModel(full: THREE.BufferGeometry, build: Variant['build'], shadow = false): THREE.BufferGeometry {
  if (!variants.has(full)) variants.set(full, { build, shadow });
  return full;
}

const covered = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function retainDistanceModel(source: THREE.BufferGeometry, packed: THREE.BufferGeometry): void {
  const variant = variants.get(source);
  if (variant) variants.set(packed, variant);
}

export function shadowEnvelope(parts: ReadonlyMap<string, THREE.BufferGeometry>, wall: string, build: Variant['build']): void {
  const primary = parts.get(wall);
  if (!primary) return;
  variants.set(primary, { build, shadow: true, onlyShadow: true });
  for (const geo of parts.values()) if (geo !== primary) covered.set(geo, primary);
}

export function distanceModel(full: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  const variant = variants.get(full);
  return variant?.onlyShadow ? undefined : batchModel(full);
}

export function batchModel(full: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  const variant = variants.get(full);
  if (!variant) return;
  const model = variant.far ??= variant.build();
  return model.index && model.index.count > 0 && model.index.count < (full.index?.count ?? 0) ? model : undefined;
}

export interface BatchModels {
  readonly distant: Map<number, number>;
  readonly shadow: Map<number, number>;
  readonly covered: Set<number>;
}

export function addDistanceModels(mesh: THREE.BatchedMesh, sources: ReadonlyMap<THREE.BufferGeometry, number>,
  prepare: (model: THREE.BufferGeometry) => THREE.BufferGeometry, models: BatchModels): void {
  for (const [source, id] of sources) {
    const primary = covered.get(source);
    if (primary && sources.has(primary) && batchModel(primary)) models.covered.add(id);
    const variant = variants.get(source);
    if (!variant) continue;
    const far = batchModel(source);
    if (!far) continue;
    const alternate = mesh.addGeometry(prepare(far));
    if (!variant.onlyShadow) models.distant.set(id, alternate);
    if (variant.shadow) models.shadow.set(id, alternate);
  }
}
