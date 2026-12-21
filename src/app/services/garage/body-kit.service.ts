import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { supportsBodyKits, isBodyKit, type BodyKit } from '../../models/body-kit';
import type { StoredVehicle } from '../../models/types';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { CatalogService } from '../catalog.service';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';

@Injectable({ providedIn: 'root' })
export class BodyKitService {
  private readonly api = inject(PlayerApiService);
  private readonly garage = inject(GarageService);
  private readonly auth = inject(AuthService);
  private readonly state = inject(GameStateService);
  private readonly catalog = inject(CatalogService);
  readonly saving = signal(false);

  demo(id: string): boolean {
    const type = this.garage.getStoredCar(id)?.type;
    return !environment.production && !this.auth.autenticado() && supportsBodyKits(type) && id.startsWith(`dev-${type}-`);
  }

  price(car: StoredVehicle, kit: BodyKit): number | undefined {
    if (kit === 'Original' || car.ownedBodyKits?.includes(kit) || kit === car.bodyKit) return 0;
    return this.catalog.rules?.prices.bodyKits?.[kit];
  }

  async apply(id: string, kit: BodyKit): Promise<boolean> {
    const car = this.garage.getStoredCar(id);
    if (this.saving() || !car || !supportsBodyKits(car.type) || !isBodyKit(kit)) return false;
    const price = this.price(car,kit);
    const session = this.auth.sessaoAtual;
    let ownedBodyKits = car.ownedBodyKits;
    this.saving.set(true);
    try {
      if (!this.demo(id)) {
        if (!this.auth.autenticado() || price === undefined) return false;
        const saved = await firstValueFrom(this.api.updateVehicleBodyKit(id, kit, price));
        if (saved.vehicleId !== id || saved.bodyKit !== kit || session !== this.auth.sessaoAtual) return false;
        this.state.cash.set(saved.cash);
        this.state.banked.set(saved.banked);
        ownedBodyKits = saved.ownedBodyKits;
      }
      this.garage.storedCars.update(cars => cars.map(c => c.id === id ? { ...c, bodyKit: kit, ownedBodyKits } : c));
      return true;
    } catch {
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
