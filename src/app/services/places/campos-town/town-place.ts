import type * as THREE from 'three';
import { CAMPOS_TOP as TOP, SAO_PAULO_ORIGIN as SP } from '../../../models/world-descriptor';
import type { SaoPauloStream } from '../sao-paulo/sao-paulo-stream';
import type { TownStream } from './town-stream';

// Pack extent around the Marginal Tietê portal, plus the distance at which it starts loading.
const SP_BOX = { minX: SP.x - 6000, maxX: SP.x + 300, minZ: SP.z - 2000, maxZ: SP.z + 8800 };
const SP_LOAD_M = 1500;

function nearSaoPaulo(x: number, z: number, margin: number) {
  return x > SP_BOX.minX - margin && x < SP_BOX.maxX + margin && z > SP_BOX.minZ - margin && z < SP_BOX.maxZ + margin;
}

export class TownPlace {
  private stream?: TownStream;
  private pending?: Promise<TownStream>;
  private failed = false;
  private saoPaulo?: SaoPauloStream;
  private saoPauloPending?: Promise<SaoPauloStream>;
  private saoPauloFailed = false;

  constructor(private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>) {}

  private load() {
    return this.pending ??= import('./town-stream')
      .then(({ TownStream }) => TownStream.create(this.scene, this.materials))
      .then(stream => this.stream = stream)
      .catch((error: unknown) => {
        this.failed = true;
        this.pending = undefined;
        console.warn('Campos load failed', error);
        throw error;
      });
  }

  private loadSaoPaulo() {
    return this.saoPauloPending ??= import('../sao-paulo/sao-paulo-stream')
      .then(({ SaoPauloStream }) => SaoPauloStream.create(this.scene, this.materials))
      .then(stream => this.saoPaulo = stream)
      .catch((error: unknown) => {
        this.saoPauloFailed = true;
        this.saoPauloPending = undefined;
        console.warn('São Paulo load failed', error);
        throw error;
      });
  }

  async prepare(x: number, z: number) {
    if (nearSaoPaulo(x,z,0)) return (await this.loadSaoPaulo()).prepare(x,z);
    const stream = await this.load();
    return stream.prepare(x,z);
  }

  get passengers() { return this.stream?.passengers; }

  sidewalksAt(x: number, z: number) {
    if (this.stream?.world.covers(x, z)) return this.stream.sidewalks;
    return this.saoPaulo?.world.covers(x, z) ? this.saoPaulo.sidewalks : undefined;
  }

  at(x: number, z: number) {
    const world = this.stream?.world;
    if (world?.covers(x,z)) return world;
    const city = this.saoPaulo?.world;
    return city?.covers(x,z) ? city : null;
  }

  get pursuit() { return this.stream?.pursuit; }

  get saoPauloLanes() { return this.saoPaulo?.lanes; }

  streetAt(x: number, y: number, z: number) { return this.at(x,z)?.streetAt(x,y,z) ?? null; }

  inTunnel(x: number, y: number, z: number) { return !!this.at(x,z)?.inTunnel(x,y,z); }

  pursuitAt(x: number, z: number) {
    // Hand over within the shared stretch of SP-123, away from the interchange.
    if (z > TOP.z + 12000 || !this.stream?.world.covers(x,z)) return;
    return this.stream.pursuit;
  }

  covered(i: number, j: number) { return !!this.stream?.covered(i,j) || !!this.saoPaulo?.covered(i,j); }
  holds(x: number, z: number) { return !!this.stream?.holds(x,z) || !!this.saoPaulo?.holds(x,z); }

  update(x: number, z: number) {
    const city = this.updateSaoPaulo(x,z);
    return this.updateCampos(x,z) || city;
  }

  private updateSaoPaulo(x: number, z: number) {
    if (this.saoPaulo) return this.saoPaulo.update(x,z);
    if (!this.saoPauloPending && !this.saoPauloFailed && nearSaoPaulo(x,z,SP_LOAD_M)) void this.loadSaoPaulo().catch(() => undefined);
    return false;
  }

  private updateCampos(x: number, z: number) {
    if (this.stream) return this.stream.update(x,z);
    if (!this.pending && !this.failed && Math.abs(x-TOP.x) < 7500 && z-TOP.z > -6500 && z-TOP.z < 14500) {
      void this.load().catch(() => undefined);
    }
    return false;
  }
}
