import { Injector, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { ApiBodyKitResult } from '../api/api.types';
import { PlayerApiService } from '../api/player-api.service';
import { AuthService } from '../auth.service';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { CatalogService } from '../catalog.service';
import { BodyKitService } from './body-kit.service';
import { newStoredVehicle } from './stored-vehicle';

describe('Vehicle-specific body kit purchase', () => {
  function setup() {
    const cars = signal([newStoredVehicle('a','gol'), newStoredVehicle('b','gol'), newStoredVehicle('c','van')]);
    const response = new Subject<ApiBodyKitResult>();
    const api = jasmine.createSpy('updateVehicleBodyKit').and.returnValue(response);
    const state = {cash:signal(20000),banked:signal(0)};
    const auth = {autenticado:signal(true),sessaoAtual:1};
    const garage = {storedCars:cars,getStoredCar:(id:string) => cars().find(c => c.id === id)};
    const injector = Injector.create({providers:[
      BodyKitService,
      {provide:GarageService,useValue:garage},
      {provide:AuthService,useValue:auth},
      {provide:GameStateService,useValue:state},
      {provide:CatalogService,useValue:{rules:{prices:{bodyKits:{Sport:12000}}}}},
      {provide:PlayerApiService,useValue:{updateVehicleBodyKit:api}},
    ]});
    const result: ApiBodyKitResult = {
      vehicleId:'a', bodyKit:'Sport', ownedBodyKits:['Sport'], paid:12000, cash:8000, banked:0,
    };
    return {service:injector.get(BodyKitService),cars,response,api,state,result,auth};
  }

  it('only updates the confirmed instance and uses the server balance', async () => {
    const {service,cars,response,api,state,result} = setup();
    expect(await service.apply('c','Sport')).toBeFalse();
    const pending = service.apply('a','Sport');
    expect(await service.apply('a','Sport')).toBeFalse();
    expect(api).toHaveBeenCalledOnceWith('a','Sport',12000);
    expect(cars()[0].bodyKit).toBeUndefined();
    expect(state.cash()).toBe(20000);
    response.next(result);
    expect(await pending).toBeTrue();
    expect(state.cash()).toBe(8000);
    expect(cars()[0].bodyKit).toBe('Sport');
    expect(service.price(cars()[0],'Sport')).toBe(0);
    expect(service.price(cars()[0],'Original')).toBe(0);
    expect(service.price(cars()[1],'Sport')).toBe(12000);
    expect(cars()[1].bodyKit).toBeUndefined();
  });

  for (const failure of ['wrong car','session change','insufficient funds']) {
    it('leaves all cars and balances intact on ' + failure, async () => {
      const {service,cars,response,state,result,auth} = setup();
      const pending = service.apply('a','Sport');
      if (failure === 'session change') auth.sessaoAtual++;
      if (failure === 'wrong car') result.vehicleId = 'b';
      if (failure === 'insufficient funds') response.error(new Error('SALDO_INSUFICIENTE'));
      else response.next(result);
      expect(await pending).toBeFalse();
      expect(service.saving()).toBeFalse();
      expect(cars().every(car => !car.bodyKit)).toBeTrue();
      expect(state.cash()).toBe(20000);
    });
  }
});
