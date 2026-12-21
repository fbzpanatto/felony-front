import { SERRA_SPOT } from '../real-road/serra-spot';
import { inject, Injectable, signal } from '@angular/core';
import { CAMPOS_TOP, SAO_PAULO_ORIGIN } from '../../../models/world-descriptor';
import { SAO_PAULO_SPOTS, saoPauloSpot, type SaoPauloSpot } from '../sao-paulo/sao-paulo-spots';
import { CityService } from '../../city.service';
import { GameLoopService } from '../../game-loop.service';

const spots = {
  serraPilot: SERRA_SPOT,
  summit: { x: 2.56, z: 30, angle: Math.PI - .0135 },
  capivari: { x: 4061, z: -3626, angle: -1.40 },
  adhemar: { x: 669, z: -1234, angle: -1.8 },
  macedo: { x: 3918.98, z: -3225.51, angle: -1.03 },
};

@Injectable({ providedIn: 'root' })
export class TownTeleportService {
  private readonly city = inject(CityService);
  private readonly loop = inject(GameLoopService);
  readonly busy = signal(false);

  async go(id: keyof typeof spots): Promise<boolean> {
    if (!this.loop.devTools || this.busy()) return false;
    const spot = spots[id], x = CAMPOS_TOP.x + spot.x, z = CAMPOS_TOP.z + spot.z;
    this.busy.set(true);
    try {
      if (!await this.city.town?.prepare(x,z)) return false;
      return this.loop.devTeleport(x,z,spot.angle);
    } catch (error) {
      console.warn('Campos teleport failed', error);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async goSaoPaulo(id: SaoPauloSpot): Promise<boolean> {
    if (!this.loop.devTools || this.busy()) return false;
    const spot = SAO_PAULO_SPOTS[id], x = SAO_PAULO_ORIGIN.x + spot.x, z = SAO_PAULO_ORIGIN.z + spot.z;
    this.busy.set(true);
    try {
      if (!await this.city.town?.prepare(x,z)) return false;
      const world = this.city.town?.at(x,z);
      const lane = world && saoPauloSpot(world, spot.x, spot.z, spot.level);
      if (!lane) return false;
      return this.loop.devTeleport(lane.x, lane.z, lane.angle, lane.y);
    } catch (error) {
      console.warn('São Paulo teleport failed', error);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
