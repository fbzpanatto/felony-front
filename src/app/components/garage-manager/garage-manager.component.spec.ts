import { Injector, runInInjectionContext, signal } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { GarageManagerComponent } from './garage-manager.component';

describe('garage registration', () => {
  it('keeps the driver in the same vehicle after the server confirms registration', async () => {
    const car = { type: 'hatch' };
    const receipt = { runId: 'run', eventId: 'theft', arrival: [[0, 0, 0, 10, false]] };
    const open = signal(true);
    let registered!: (id: string) => void;
    const saveInstance = jasmine.createSpy().and.returnValue(new Promise<string>(resolve => { registered = resolve; }));
    const loop = {
      currentVehicle: car, getPlayerType: () => car.type, getPlayerTheftReceipt: () => receipt,
      isTemporaryPoliceCar: () => false, getPlayerInstanceId: () => undefined,
      finishVehicleRegistration: jasmine.createSpy(), despawnPlayerCar: jasmine.createSpy(), forceExitCar: jasmine.createSpy(),
    };
    const injector = Injector.create({ providers: [
      { provide: GarageService, useValue: { saveInstance, isGarageFull: () => false, isGarageManagerModalOpen: open } },
      { provide: GameLoopService, useValue: loop }, { provide: GameStateService, useValue: {} },
      { provide: AuthService, useValue: { autenticado: () => true } },
    ] });
    const modal = runInInjectionContext(injector, () => new GarageManagerComponent());
    modal.saveCar();
    modal.saveCar();
    expect(saveInstance).toHaveBeenCalledOnceWith('hatch', undefined, receipt);
    expect(open()).toBeTrue();
    registered('stored-id');
    await Promise.resolve();
    expect(loop.finishVehicleRegistration).toHaveBeenCalledOnceWith(car, 'stored-id');
    expect(loop.despawnPlayerCar).not.toHaveBeenCalled();
    expect(loop.forceExitCar).not.toHaveBeenCalled();
    expect(open()).toBeFalse();
  });
});
