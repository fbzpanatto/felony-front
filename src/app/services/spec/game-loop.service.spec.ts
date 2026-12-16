import { provideHttpClient } from '@angular/common/http';
import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameLoopService } from '../game-loop.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { KeyBindings } from '../game/key-bindings';
import { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { TrafficService } from '../traffic.service';
import { attachTrailer, trailerCenter } from '../traffic/trailer';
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
    expect(player.onPlaceRoad).toBeTrue();
  });

  it('keeps an attached trailer in traffic at the new pose on teleport', () => {
    const player = new Vehicle('player', 'semi', 0);
    const trailer = attachTrailer(player);
    const dispose = spyOn(trailer, 'dispose');
    const traffic = new TrafficService({} as GraphicsService, {} as VehicleFactoryService, {} as never, {} as never);
    traffic.list().push(trailer);
    const road = {
      covers: () => true, groundY: () => 12,
      support: (v: Vehicle) => { v.roadY = 12; },
    };
    const loop = {
      devTools: true, player, city: { roadAt: () => road }, traffic, graphics: { updateCamera: () => {} },
    } as unknown as GameLoopService;
    expect(GameLoopService.prototype.devTeleport.call(loop, 200, 300, 1)).toBeTrue();
    const at = trailerCenter(200, 300, 1);
    expect(traffic.list()).toEqual([trailer]);
    expect(dispose).not.toHaveBeenCalled();
    expect(trailer.pos.x).toBeCloseTo(at.x, 8);
    expect(trailer.pos.y).toBeCloseTo(at.z, 8);
    expect(trailer.roadY).toBeCloseTo(12, 8);
  });

  it('refuses outside dev tools', async () => {
    expect(GameLoopService.prototype.devTeleport.call(host, 0, 0)).toBeFalse();
    expect(await GameLoopService.prototype.devTeleportSp070.call(host, 'exit')).toBeFalse();
  });
});
