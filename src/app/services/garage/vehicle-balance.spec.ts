import { Injector, signal } from '@angular/core';
import { of } from 'rxjs';
import { CONFIG } from '../../models/constants';
import { ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import type { VehicleSpec } from '../../models/types';
import type { Vehicle } from '../../models/vehicle';
import type { ApiCatalog, ApiGarage, ApiStoredVehicle, ApiVehicleSpec } from '../api/api.types';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { CatalogService, espelharSpecsNoConfig } from '../catalog.service';
import { createPlayerVehicle } from '../game/player-spawn';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { PartsService } from '../parts.service';
import { PART_BY_ID } from './parts-catalog';
import { computeTrueStats } from './dyno';
import { emptyUpgradeLevels, ganhoPf } from './stored-vehicle';

const TYPES = ['ronin', 'muscle', 'charger69', 'kaido', 'kanjo'] as const;
const FALLBACKS = { ...CONFIG.VEHICLES };
const PART = { id: 'test-engine', slot: 'engine', tier: 1, price_cents: 500, mods: { accel: 20, mass: -4 } };

describe('authenticated parts purchases', () => {
  it('asks the API to buy nitro even with a stale local balance', async () => {
    const buyPart = jasmine.createSpy('buyPart').and.returnValue(of({
      instanceId: 'server-nitro', partId: 'nitro-junk', cash: 17, banked: 10,
    }));
    const cash = signal(0);
    const banked = signal(0);
    const injector = Injector.create({ providers: [
      PartsService,
      { provide: CatalogService, useValue: { partsCatalog: null } },
      { provide: GameStateService, useValue: { cash, banked, toast: () => undefined } },
      { provide: AuthService, useValue: { autenticado: () => true } },
      { provide: PlayerApiService, useValue: { buyPart } },
    ] });
    const parts = injector.get(PartsService);
    expect(await parts.buy('nitro-junk')).toBeTrue();
    expect(buyPart).toHaveBeenCalledOnceWith('nitro-junk');
    expect(parts.instance('server-nitro')?.partId).toBe('nitro-junk');
    expect(cash()).toBe(17);
    expect(banked()).toBe(10);
  });
});

function catalogRow(type: typeof TYPES[number], spec: VehicleSpec): ApiVehicleSpec {
  return {
    type, cls_id: 1, cls_code: spec.cls, max_speed: spec.maxSpeed, accel: spec.accel, mass: spec.mass, hp: spec.hp,
    len: spec.len, wid: spec.wid, hgt: spec.hgt, brake: spec.brake, grip: spec.grip, steer_rate: spec.steerRate,
    steer_max: spec.steerMax, drift_grip: spec.driftGrip, offroad_mult: spec.offroadMult,
    max_lateral_g: spec.maxLateralG, drivetrain: spec.drivetrain, power_oversteer: spec.powerOversteer,
  };
}

function timeTo100(car: Vehicle): number {
  for (let frame = 1; frame <= 600; frame++) {
    car.step(CONFIG.FIXED_DT, { throttle: 1, brake: 0, steer: 0, handbrake: false }, true);
    if (car.groundSpeed() >= 100 / 3.6) return frame * CONFIG.FIXED_DT;
  }
  return Infinity;
}

describe('Vehicle balance through the garage', () => {
  afterEach(() => espelharSpecsNoConfig(FALLBACKS));

  for (const type of TYPES) {
    it(`applies the current ${type} catalog to new and previously upgraded cars`, async () => {
      const base = { ...FALLBACKS[type], accel: FALLBACKS[type].accel + 0.5 };
      const id = `${type}-owned`;
      const created: ApiStoredVehicle = {
        id, type, isActive: true,
        upgrades: { maxDistanceIndex: 0, frontierPoints: 0, totalEarnedPF: 0, upgrades: emptyUpgradeLevels() },
        effectiveSpec: { ...FALLBACKS[type], type },
      };
      const response: Pick<ApiCatalog, 'vehicles' | 'parts' | 'cardex'> = {
        vehicles: [catalogRow(type, base)], parts: [PART], cardex: [],
      };
      const injector = Injector.create({ providers: [
        CatalogService,
        GarageService,
        PartsService,
        { provide: GameStateService, useValue: { toast: () => {} } },
        { provide: AuthService, useValue: { autenticado: () => true } },
        { provide: PlayerApiService, useValue: {
          getCatalog: () => of(response),
          storeVehicle: () => of({ vehicle: created }),
          activateVehicle: () => of(null),
        } },
      ] });

      await injector.get(CatalogService).carregar();
      const garage = injector.get(GarageService);
      const spawn = () => createPlayerVehicle(garage, injector.get(GameStateService), type, 0xffffff, id, id);
      expect(garage.getModifiedVehicleSpec(type)).toEqual(garage.getBaseVehicleSpec(type));
      expect(await garage.saveInstance(type, undefined, {
        runId: 'test-run', eventId: 'test-event', arrival: [[0, 0, 0, 0, false]],
      })).toBe(id);
      expect(garage.getBaseVehicleSpec(type).accel).toBeCloseTo(base.accel * 1.15, 8);
      const stock = spawn();
      if (type === 'kaido') {
        expect(stock.spec.maxLateralG).toBeCloseTo(ORGANIC_LATERAL_G.kaido * 1.2, 8);
        const original = spawn();
        original.spec = injector.get(CatalogService).specDe(type);
        const turn = (car: Vehicle): number => {
          car.speed = 80 / 3.6;
          const start = car.angle;
          for (let i = 0; i < 30; i++) {
            car.step(CONFIG.FIXED_DT, { throttle: 0, brake: 0, steer: 1, handbrake: false }, true);
          }
          return Math.abs(car.angle - start);
        };
        expect(turn(spawn())).toBeGreaterThan(turn(original));
      }
      expect(stock.spec.accel).toBeCloseTo(base.accel * 1.15, 8);
      expect(stock.spec.drivetrain).toBe(base.drivetrain);
      expect(stock.spec.powerOversteer).toBe(base.powerOversteer);
      expect(timeTo100(stock)).toBeCloseTo(computeTrueStats(stock.spec).time100, 8);

      const stats = { ...emptyUpgradeLevels(), accel: 12, mass: 6 };
      const saved: ApiStoredVehicle = {
        ...created,
        upgrades: { maxDistanceIndex: 14, frontierPoints: 2, totalEarnedPF: 20, upgrades: stats },
        builds: [{ slot: 1, stats: emptyUpgradeLevels() }, { slot: 2, stats }],
        activeBuildSlot: 2,
        setup: { marcha: 2, curva: 0, suspensao: 0 },
        parts: { engine: 'owned-engine' },
      };
      const state: ApiGarage = {
        slots: { purchased: 1, max: 5 }, slotPrice: null, vehicles: [saved], activeVehicleId: id,
        cardex: [type], partsInventory: [{ id: 'owned-engine', partId: PART.id }], frontierKms: { [type]: [14] },
      };
      garage.hidratar(state);

      const upgraded = spawn();
      expect(upgraded.spec.drivetrain).toBe(base.drivetrain);
      const massFactor = 1 - ganhoPf(stats.mass, 0.06);
      expect(upgraded.mass).toBeCloseTo(base.mass * massFactor * 0.96, 8);
      expect(upgraded.spec.accel).toBeCloseTo(base.accel * 1.15 * (1 + ganhoPf(stats.accel, 0.22)) * 1.16 / (massFactor * 0.96), 8);
      expect(timeTo100(upgraded)).toBeCloseTo(computeTrueStats(upgraded.spec).time100, 8);
      expect(garage.getStoredCar(id)?.activeBuildSlot).toBe(2);
      expect(garage.getStoredCar(id)?.upgrades.frontierPoints).toBe(2);
      expect(garage.getPreviewSpec(id, 'accel')?.accel ?? 0).toBeGreaterThan(upgraded.spec.accel);

      const lighter = garage.getPreviewSpec(id, 'mass')!;
      expect(lighter.accel).toBeGreaterThan(upgraded.spec.accel);
      expect(lighter.brake).toBeGreaterThan(upgraded.spec.brake);

      const replacement = garage.getModifiedVehicleSpec(id, PART_BY_ID.get('engine-forged')!)!;
      expect(replacement.mass).toBeCloseTo(base.mass * massFactor, 8);
      expect(replacement.brake).toBeCloseTo(upgraded.spec.brake * 0.96, 8);
      expect(spawn().spec).toEqual(upgraded.spec);

      garage.hidratar(state);
      expect(spawn().spec).toEqual(upgraded.spec);
    });
  }
});
