import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import * as THREE from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { DriftApiService, type BoardTrack, type DriftEntry } from '../api/drift-api.service';
import { wheelSlotsFor } from '../vehicles/factory/wheels';
import { getStylizedRigModule } from '../vehicles/stylized/registry';
import { rallyCars } from './drift-build';
import { circuitVehicles } from './circuit/circuit-vehicles';
import { GhostTrack } from './ghost-track';

export function eligibleGhost(row: DriftEntry<BoardTrack>): boolean {
  return row.track !== 'fafe' || (row.direction === 'down' && rallyCars.some(car => car.id === row.carId));
}

async function createGhost(row: DriftEntry<BoardTrack>, track: GhostTrack) {
  const car = circuitVehicles.find(c => c.id === row.carId);
  if (!car) throw Error('Unknown ghost car');
  const module = getStylizedRigModule(car.id);
  if (!module) throw Error('Missing ghost rig');
  const spec = VEHICLE_SPECS[car.id];
  const material = new THREE.MeshPhongMaterial({
    color: 0x63dcff, emissive: 0x10455e, transparent: true, depthWrite: false,
  });
  const rig = module.build({
    spec, slots: wheelSlotsFor(car.id, spec), bodyColor: car.livery ?? 0xeeeeee,
    lamps: { head: material, tail: material, blinker: material },
    sirens: { sirenR: material, sirenB: material },
  });
  await module.ready?.();
  const root = new THREE.Group();
  root.add(rig.root);
  rig.root.traverse(node => {
    node.castShadow = false;
    if (node instanceof THREE.Mesh) node.material = material;
    if (node instanceof THREE.Light || node instanceof THREE.Sprite) node.visible = false;
  });
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 7;
  ctx.strokeText(row.username, 256, 46, 492);
  ctx.fillStyle = '#99edff';
  ctx.fillText(row.username, 256, 46, 492);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false }));
  label.position.y = spec.hgt + .65;
  label.center.set(.5, -.25);
  const view = new THREE.Vector3();
  label.onBeforeRender = (renderer, _scene, camera) => {
    const depth = camera instanceof THREE.PerspectiveCamera
      ? -view.setFromMatrixPosition(label.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z : 1;
    const height = 56 * depth / (camera.projectionMatrix.elements[5] * Math.max(1, renderer.domElement.clientHeight));
    label.scale.set(8 * height, height, 1);
    label.updateWorldMatrix(false, false);
  };
  root.add(label);
  const pose = new Float32Array(6);
  return {
    root,
    draw(ticks: number, player: Vehicle) {
      if (ticks > track.ticks) {
        root.visible = false;
        return;
      }
      track.sample(ticks, pose);
      const fade = THREE.MathUtils.smoothstep(Math.hypot(pose[0] - player.pos.x, pose[2] - player.pos.y), .7, 4);
      root.visible = fade > 0;
      if (!root.visible) return;
      material.opacity = fade * .34;
      label.material.opacity = fade;
      root.position.set(pose[0], pose[1], pose[2]);
      root.rotation.set(-pose[5], pose[3], 0, 'YXZ');
      for (const pivot of rig.refs.frontWheelPivots) pivot.rotation.y = pose[4];
    },
    dispose() {
      root.removeFromParent();
      material.dispose();
      map.dispose();
      label.material.dispose();
    },
  };
}

@Injectable({ providedIn: 'root' })
export class DriftGhost {
  private readonly api = inject(DriftApiService);
  readonly active = signal<DriftEntry<BoardTrack> | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  track?: GhostTrack;
  private generation = 0;
  private model?: Awaited<ReturnType<typeof createGhost>>;

  async select(row: DriftEntry<BoardTrack>): Promise<void> {
    if (!row.ghostId || !eligibleGhost(row)) return;
    this.clear();
    const request = this.generation;
    this.loading.set(true);
    try {
      const data = await firstValueFrom(this.api.ghost(row.ghostId));
      if (request !== this.generation) return;
      const track = new GhostTrack(data, row.timeMs);
      const model = await createGhost(row, track);
      if (request !== this.generation) return model.dispose();
      this.model = model;
      this.track = track;
      this.active.set(row);
    } catch {
      if (request === this.generation) this.error.set('Ghost indisponível. Atualize o ranking e tente novamente.');
    } finally {
      if (request === this.generation) this.loading.set(false);
    }
  }

  attach(scene: THREE.Scene): void {
    if (!this.model) return;
    this.model.root.visible = false;
    scene.add(this.model.root);
  }

  draw(ticks: number, player: Vehicle): void { this.model?.draw(ticks, player); }
  detach(): void { this.model?.root.removeFromParent(); }

  clear(): void {
    this.generation++;
    this.model?.dispose();
    this.model = undefined;
    this.track = undefined;
    this.active.set(null);
    this.loading.set(false);
    this.error.set('');
  }
}
