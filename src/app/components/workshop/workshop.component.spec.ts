import { Injector, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { newStoredVehicle } from '../../services/garage/stored-vehicle';
import { PlayerApiService } from '../../services/api/player-api.service';
import { AuthService } from '../../services/auth.service';
import { CatalogService } from '../../services/catalog.service';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { PartsService } from '../../services/parts.service';
import { bayFrame } from './bay/stage';
import { WorkshopComponent } from './workshop.component';

describe('Workshop bay', () => {
  function setup() {
    const injector = Injector.create({ providers: [
      GarageService, PartsService, WorkshopComponent,
      { provide: CatalogService, useValue: { partsCatalog: null } },
      { provide: AuthService, useValue: { autenticado: signal(false) } },
      { provide: PlayerApiService, useValue: {} },
      { provide: GameStateService, useValue: { toast: () => undefined } },
    ] });
    return injector.get(WorkshopComponent);
  }

  it('offers the body tab only in development, even for a car with an installed kit', () => {
    const production = environment.production;
    try {
      for (const prod of [true, false]) {
        environment.production = prod;
        const bench = setup();
        bench.garage.storedCars.set([{...newStoredVehicle('a','kanjo'),bodyKit:'Sport'}]);
        bench.garage.activeVehicleId.set('a');
        expect(bench.kitCarId()).toBe(prod ? null : 'a');
      }
    } finally {
      environment.production = production;
    }
  });

  it('keeps a safe margin around the lift on narrow and wide screens', () => {
    for (const [width, height] of [[280, 235], [650, 400], [900, 300]]) {
      const { horizontal, vertical } = bayFrame(width, height, 5.95, 2.2);
      expect(horizontal * 0.7).toBeGreaterThan(5.95);
      expect(vertical * 0.85).toBeGreaterThan(2.2 + 5.95 * 0.35 + 0.67);
      expect(horizontal / vertical).toBeCloseTo(width / height, 8);
    }
  });

  it('keeps the purchased instance selected through installation and removal', async () => {
    const bench = setup();
    bench.chooseSlot('turbo');
    bench.advance(1);
    const part = bench.selected().part.id;
    const count = bench.parts.ownedCount(part);
    await bench.apply(true);
    expect(bench.parts.ownedCount(part)).toBe(count + 1);
    expect(bench.inventory()).toBeTrue();
    expect(bench.selected().part.id).toBe(part);
    const instance = bench.selected().id;
    await bench.apply();
    expect(bench.installed()?.instance.id).toBe(instance);
    await bench.apply();
    expect(bench.installed()).toBeNull();
    expect(bench.selected().id).toBe(instance);
    expect(bench.selected().owner).toBeNull();
  });

  it('prevents duplicate purchases and leaves selection unchanged after rejection', async () => {
    const bench = setup();
    const buy = spyOn(bench.parts, 'buyAndEquip').and.resolveTo(false);
    const first = bench.selected().id;
    await Promise.all([bench.apply(), bench.apply()]);
    expect(buy).toHaveBeenCalledTimes(1);
    expect(bench.pending()).toBeFalse();
    expect(bench.inventory()).toBeFalse();
    expect(bench.selected().id).toBe(first);
  });
});
