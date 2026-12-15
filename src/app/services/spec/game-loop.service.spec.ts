import { provideHttpClient } from '@angular/common/http';
import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameLoopService } from '../game-loop.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { KeyBindings } from '../game/key-bindings';
import { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { setPlaceRoad } from '../game/place-support';
import { updateVehicleSupport } from '../game/vehicle-support';

describe('GameLoopService session', () => {
  it('shares the clock and renderer across startup and shutdown', () => {
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      provideHttpClient(),
      { provide: VehicleFactoryService, useValue: {} },
    ] });
    const install = spyOn(KeyBindings.prototype, 'install');
    const render = spyOn(TestBed.inject(GraphicsService), 'setAnimationLoop');
    const loop = TestBed.inject(GameLoopService);
    loop.setHour(14);
    loop.stop();

    expect(install).toHaveBeenCalledTimes(1);
    expect(loop.hour).toBe(14);
    expect(render).toHaveBeenCalledOnceWith(null);
  });
});

describe('GameLoopService dev teleport', () => {
  const host = { devTools: false } as unknown as GameLoopService;

  afterEach(() => setPlaceRoad(null));

  it('keeps the summit under the player before the first city update', () => {
    const player = new Vehicle('player', 'sedan', 0);
    player.roadSegS = 20;
    const road = {
      covers: () => true,
      support: (v: Vehicle) => { v.roadY = CAMPOS_TOP.y; },
    };
    const loop = {
      devTools: true, player, city: { roadAt: () => road },
      traffic: { reset: () => {} }, graphics: { updateCamera: () => {} },
    } as unknown as GameLoopService;

    expect(GameLoopService.prototype.devTeleport.call(loop, CAMPOS_TOP.x, CAMPOS_TOP.z)).toBeTrue();
    expect(player.roadSegS).toBe(-1);
    updateVehicleSupport(player);
    expect(player.roadY).toBe(CAMPOS_TOP.y);
  });

  it('refuses outside dev tools', async () => {
    expect(GameLoopService.prototype.devTeleport.call(host, 0, 0)).toBeFalse();
    expect(await GameLoopService.prototype.devTeleportSp070.call(host, 'exit')).toBeFalse();
  });
});
