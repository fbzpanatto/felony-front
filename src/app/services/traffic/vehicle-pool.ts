import { clearScuffs } from '../../models/paint-scuffs';
import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { VehicleType } from '../../models/types';
import { CONFIG } from '../../models/constants';
import { detachTrailer } from './trailer';

/**
 * CONTRATO — pool de veículos de trânsito.
 *
 * Para que serve: reciclar os `Vehicle` em vez de reconstruí-los. Indexado por tipo, dá
 * `pop`/`push` em O(1) (antes era um array plano com busca linear O(n/2), ~936 comparações/s
 * no pico de spawn). Guarda no máximo `CONFIG.TRAFFIC_POOL` veículos; acima disso, `recycle`
 * descarta em vez de guardar.
 *
 * O que ele NÃO faz: não decide quando spawnar (isso é do `TrafficService`), não conhece
 * jogador/câmera/personalidade, não cria malha — só guarda e devolve. `push` esconde a malha
 * (`mesh.visible = false`), como o serviço fazia. O estado vive inteiramente aqui.
 */
export class VehiclePool {
  private readonly byType = new Map<VehicleType, Vehicle[]>();
  private count = 0;

  /** Devolve `car` ao pool por tipo — O(1). Não verifica limite (o caller faz via `recycle`). */
  push(car: Vehicle): void {
    let bucket = this.byType.get(car.type);
    if (!bucket) { bucket = []; this.byType.set(car.type, bucket); }
    clearScuffs(car);
    car.mesh.visible = false;
    bucket.push(car);
    this.count++;
  }

  /** Retira do pool um veículo do tipo pedido — O(1). Retorna null se não houver. */
  pop(type: VehicleType, livery?: number): Vehicle | null {
    const bucket = this.byType.get(type);
    if (!bucket || !bucket.length) return null;
    const index = livery === undefined ? bucket.length - 1 : bucket.findIndex(v => v.geoOpt.liveryId === livery);
    if (index < 0) return null;
    const car = bucket[index]!;
    bucket[index] = bucket[bucket.length - 1]!;
    bucket.pop();
    this.count--;
    return car;
  }

  /**
   * Devolve ao pool, ou descarta se o teto foi atingido. Regra que estava repetida em três
   * pontos do serviço (`update`/`remove`/`returnToPool`), com a mesma ordem de antes: checa o
   * limite primeiro, depois `push`.
   */
  recycle(car: Vehicle, scene: THREE.Scene): void {
    if (car.trailer) detachTrailer(car);
    if (car.isTrailer) {
      if (car.tractor) detachTrailer(car.tractor);
      car.dispose(scene);
      return;
    }
    if (car.temporaryPolice || this.count >= CONFIG.TRAFFIC_POOL) car.dispose(scene);
    else {
      car.parked = false;
      this.push(car);
    }
  }

  /** Descarta todos os veículos guardados e esvazia o pool (reset de partida). */
  clear(scene: THREE.Scene): void {
    for (const bucket of this.byType.values()) {
      for (const c of bucket) c.dispose(scene);
    }
    this.byType.clear();
    this.count = 0;
  }
}
