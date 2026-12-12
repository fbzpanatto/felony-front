import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { truckStickerBrand, type ArtworkKind } from '../../models/collectibles';
import { artworkAtUv, type ArtworkChunk } from '../game/pick-city-artwork';

const MAX_HIGHLIGHTS = CONFIG.MAX_TRAFFIC + 2;
const ARTWORK_FRAME = new THREE.Matrix4().makeScale(1.08, 1.08, 1).setPosition(0, 0, 0.06);
const GROUND_FRAME = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
type ArtworkTarget = { batch: THREE.BatchedMesh; instance: number; kind: ArtworkKind; id: string };

export class StickerTargetHighlights {
  private mesh: THREE.InstancedMesh | null = null;
  private artworkMesh: THREE.InstancedMesh | null = null;
  private readonly artworkByChunk = new WeakMap<ArtworkChunk, ArtworkTarget[]>();
  private readonly visibleArtwork: ArtworkTarget[] = [];
  private readonly sceneInverse = new THREE.Matrix4();
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  update(scene: THREE.Scene, traffic: readonly Vehicle[], player: Vehicle, collected: ReadonlySet<string>): void {
    let count = this.addTarget(player, collected, 0);
    for (const vehicle of traffic) {
      if (count === MAX_HIGHLIGHTS) break;
      if (vehicle !== player) count = this.addTarget(vehicle, collected, count);
    }

    const mesh = this.mesh;
    if (!mesh) return;
    if (mesh.parent !== scene) scene.add(mesh);
    mesh.count = count;
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
  }

  updateArtwork(
    scene: THREE.Scene,
    chunks: Iterable<ArtworkChunk>,
    cinema: THREE.Material,
    mural: THREE.Material,
    collected: Readonly<Record<ArtworkKind, ReadonlySet<string>>>,
  ): void {
    const targets = this.visibleArtwork;
    for (const chunk of chunks) {
      if (!chunk.group.visible) continue;
      let artwork = this.artworkByChunk.get(chunk);
      if (!artwork) {
        artwork = artworkTargets(chunk, cinema, mural);
        this.artworkByChunk.set(chunk, artwork);
      }
      for (const target of artwork) {
        const { batch, instance, kind, id } = target;
        if (!collected[kind].has(id) && batch.visible && batch.material.visible && batch.getVisibleAt(instance)) targets.push(target);
      }
    }

    const count = targets.length;
    if (!count) {
      if (this.artworkMesh) this.artworkMesh.visible = false;
      return;
    }

    let artworkMesh = this.artworkMesh;
    if (!artworkMesh || count > artworkMesh.instanceMatrix.count) {
      const capacity = Math.max(count, artworkMesh ? artworkMesh.instanceMatrix.count * 2 : 16);
      artworkMesh?.removeFromParent();
      artworkMesh?.dispose();
      artworkMesh = makeHighlightMesh(capacity, 'Artwork target highlights');
      this.artworkMesh = artworkMesh;
    }
    if (artworkMesh.parent !== scene) scene.add(artworkMesh);
    this.sceneInverse.copy(scene.matrixWorld).invert();
    for (let i = 0; i < count; i++) {
      const { batch, instance } = targets[i];
      batch.getMatrixAt(instance, this.matrix).premultiply(batch.matrixWorld).premultiply(this.sceneInverse).multiply(ARTWORK_FRAME);
      artworkMesh.setMatrixAt(i, this.matrix);
    }
    targets.length = 0;
    artworkMesh.count = count;
    artworkMesh.visible = true;
    artworkMesh.instanceMatrix.needsUpdate = true;
  }

  hide(): void {
    if (this.mesh) this.mesh.visible = false;
    if (this.artworkMesh) this.artworkMesh.visible = false;
  }

  private addTarget(vehicle: Vehicle, collected: ReadonlySet<string>, index: number): number {
    const brand = this.visibleBrand(vehicle);
    if (!brand || collected.has(brand) || this.visibleBrand(vehicle.trailer) === brand) return index;

    const { mesh, spec } = vehicle;
    this.position.set(0, 0.12, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
    this.scale.set(spec.wid + 1.1, 1, spec.len + 1.3);
    this.matrix.compose(this.position, mesh.quaternion, this.scale).multiply(GROUND_FRAME);
    this.mesh ??= makeHighlightMesh(MAX_HIGHLIGHTS, 'Sticker target highlights');
    this.mesh.setMatrixAt(index, this.matrix);
    return index + 1;
  }

  private visibleBrand(vehicle: Vehicle | null): string | undefined {
    if (!vehicle?.alive || !vehicle.mesh?.visible || !vehicle.mesh.parent) return undefined;
    return truckStickerBrand(vehicle.type, vehicle.geoOpt.liveryId ?? -1)?.id;
  }
}

function artworkTargets(chunk: ArtworkChunk, cinema: THREE.Material, mural: THREE.Material): ArtworkTarget[] {
  const targets: ArtworkTarget[] = [];
  const uv = new THREE.Vector2();
  for (const batch of chunk.ownedBatches) {
    const kind = batch.material === cinema ? 'cinema' : batch.material === mural ? 'mural' : null;
    if (!kind) continue;
    const atlas = batch.geometry.getAttribute('uv');
    for (let instance = 0; instance < batch.instanceCount; instance++) {
      const range = batch.getGeometryRangeAt(batch.getGeometryIdAt(instance));
      if (!range) continue;
      uv.set(atlas.getX(range.vertexStart), atlas.getY(range.vertexStart));
      const item = artworkAtUv(kind, uv);
      if (item) targets.push({ batch, instance, kind, id: item.id });
    }
  }
  return targets;
}

const HIGHLIGHT_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffd369, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false,
});
let highlightGeometry: THREE.ShapeGeometry | undefined;

function makeHighlightGeometry(): THREE.ShapeGeometry {
  const corners: THREE.Shape[] = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      const corner = new THREE.Shape();
      corner.moveTo(x * 0.5, y * 0.5);
      corner.lineTo(x * 0.29, y * 0.5);
      corner.lineTo(x * 0.29, y * 0.48);
      corner.lineTo(x * 0.45, y * 0.48);
      corner.lineTo(x * 0.45, y * 0.34);
      corner.lineTo(x * 0.5, y * 0.34);
      corner.closePath();
      corners.push(corner);
    }
  }
  return new THREE.ShapeGeometry(corners);
}

function makeHighlightMesh(capacity: number, name: string): THREE.InstancedMesh {
  highlightGeometry ??= makeHighlightGeometry();
  const mesh = new THREE.InstancedMesh(highlightGeometry, HIGHLIGHT_MATERIAL, capacity);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
