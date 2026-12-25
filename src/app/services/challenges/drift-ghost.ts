import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { DriftApiService, type BoardTrack, type DriftEntry } from '../api/drift-api.service';
import { rallyCars } from './drift-build';
import { createGhostCar, type GhostCar, type GhostLook } from './ghost-car';
import { GhostTrack } from './ghost-track';

export function eligibleGhost(row: DriftEntry<BoardTrack>): boolean {
  return row.track !== 'fafe' || (row.direction === 'down' && rallyCars.some(car => car.id === row.carId));
}

const LOOK: GhostLook = { color: 0x63dcff, emissive: 0x10455e, label: '#99edff', opacity: .34 };

@Injectable({ providedIn: 'root' })
export class DriftGhost {
  private readonly api = inject(DriftApiService);
  readonly active = signal<DriftEntry<BoardTrack> | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  track?: GhostTrack;
  private generation = 0;
  private model?: GhostCar;
  private readonly pose = new Float32Array(6);

  async select(row: DriftEntry<BoardTrack>): Promise<void> {
    if (!row.ghostId || !eligibleGhost(row)) return;
    this.clear();
    const request = this.generation;
    this.loading.set(true);
    try {
      const data = await firstValueFrom(this.api.ghost(row.ghostId));
      if (request !== this.generation) return;
      const track = new GhostTrack(data, row.timeMs);
      const model = await createGhostCar(row.carId, row.username, LOOK);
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

  draw(ticks: number, player: Vehicle): void {
    const { model, track, pose } = this;
    if (!model || !track) return;
    if (ticks > track.ticks) {
      model.root.visible = false;
      return;
    }
    track.sample(ticks, pose);
    const [x, y, z, angle, steer, grade] = pose;
    model.place({ x, y, z, angle, steer, grade }, player.pos);
  }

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
