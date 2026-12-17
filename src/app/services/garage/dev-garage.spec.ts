import { Injector, signal } from '@angular/core';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { CatalogService } from '../catalog.service';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { PartsService } from '../parts.service';
import { PART_CATALOG } from './parts-catalog';
import { emptyUpgradeLevels } from './stored-vehicle';
import { WorkshopComponent } from '../../components/workshop/workshop.component';

describe('Development garage previews', () => {
  function setup() {
    const authenticated = signal(false);
    const injector = Injector.create({ providers: [
      GarageService, PartsService, WorkshopComponent,
      { provide: CatalogService, useValue: { partsCatalog: null } },
      { provide: AuthService, useValue: { autenticado: authenticated } },
      { provide: PlayerApiService, useValue: {} },
      { provide: GameStateService, useValue: { toast: () => undefined } },
    ] });
    const garage = injector.get(GarageService);
    const parts = injector.get(PartsService);
    return { garage, parts, workshop: injector.get(WorkshopComponent), authenticated };
  }

  it('counts each unlocked album entry once even when the garage includes other vehicles', () => {
    const { garage } = setup();
    const total = garage.CATALOG.length;
    expect(garage.cardexProgress()).toEqual({ registered: total, total });
    const model = garage.CATALOG[0].id;
    garage.unlockedVehicles.set([model, model]);
    expect(garage.cardexProgress()).toEqual({ registered: 1, total });
  });

  it('lets guests install every tier without mileage or money', async () => {
    const { garage, parts, workshop, authenticated } = setup();
    const car = garage.storedCars()[0];
    expect(garage.fronteiraMaxKm()).toBe(0);
    for (const part of parts.catalogParts()) {
      expect(parts.ownedCount(part.id)).toBeGreaterThan(0);
      expect(workshop.bloqueadaPorGate(part)).toBeFalse();
      expect(part.price).toBe(0);
    }
    expect(await parts.buyAndEquip('engine-race', car.id)).toBeTrue();
    expect(parts.partInSlot(car.id, 'engine')?.def.id).toBe('engine-race');
    authenticated.set(true);
    const tier4 = PART_CATALOG.find(part => part.tier === 4)!;
    expect(parts.def(tier4.id)?.price).toBe(tier4.price);
    expect(workshop.bloqueadaPorGate(tier4)).toBeTrue();
  });

  it('allows a full allocation and redistribution without exceeding the cap', async () => {
    const { garage } = setup();
    const id = garage.storedCars()[0].id;
    const cap = garage.maxPfPerVehicle;
    expect(garage.storedCars().every(car => car.upgrades.frontierPoints === cap)).toBeTrue();
    expect(await garage.upgradeStat(id, 'accel')).toBeTrue();
    expect(garage.getStoredCar(id)?.upgrades.frontierPoints).toBe(cap - 1);
    expect(await garage.remapBuild(id, 1, { ...emptyUpgradeLevels(), grip: cap })).toBeTrue();
    expect(await garage.upgradeStat(id, 'hp')).toBeFalse();
    expect(await garage.remapBuild(id, 1, { ...emptyUpgradeLevels(), hp: cap + 1 })).toBeFalse();
    expect(garage.getStoredCar(id)?.upgrades.upgrades.grip).toBe(cap);
  });
});
