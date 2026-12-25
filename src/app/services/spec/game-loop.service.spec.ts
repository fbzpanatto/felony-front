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
  it('ignores camera shortcuts in menus but accepts them during a run or a challenge', () => {
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(), provideHttpClient(),
      { provide: VehicleFactoryService, useValue: {} },
    ] });
    spyOn(KeyBindings.prototype, 'install');
    const loop = TestBed.inject(GameLoopService);
    const key = new KeyboardEvent('keydown', { code: 'Digit4' });
    expect(loop['handleMenuKeys'](key)).toBeTrue();
    loop['challenges'].screen.set('list');
    expect(loop['handleMenuKeys'](key)).toBeTrue();
    loop['challenges'].screen.set('drive');
    expect(loop['handleMenuKeys'](key)).toBeFalse();
    loop['challenges'].screen.set('closed');
    loop['state'] = 'PLAYING';
    expect(loop['handleMenuKeys'](key)).toBeFalse();
  });

  it('uses the remapped keys inside the home', () => {
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(), provideHttpClient(),
      { provide: VehicleFactoryService, useValue: {} },
    ] });
    spyOn(KeyBindings.prototype, 'install');
    const loop = TestBed.inject(GameLoopService);
    spyOn(loop.homeVisit, 'inside').and.returnValue(true);
    const key = new KeyboardEvent('keydown', { code: 'KeyI' });
    expect(loop['handleMenuKeys'](key, 'KeyW')).toBeFalse();
    expect(loop['handleMenuKeys'](key, 'KeyH')).toBeTrue();
  });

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

describe('GameLoopService dev pursuit', () => {
  it('pauses once for a recorded pursuit and ignores old frames on an empty run', () => {
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(), provideHttpClient(),
      { provide: VehicleFactoryService, useValue: {} },
    ] });
    spyOn(KeyBindings.prototype, 'install');
    const loop = TestBed.inject(GameLoopService);
    const police = loop['police'];
    const recorder = police.telemetry!;
    police.startTelemetry();
    recorder.latest = { pursuit: 1 } as NonNullable<typeof recorder.latest>;
    loop['finishDevPursuit']();
    expect(recorder.enabled).toBeFalse();
    expect(loop.telemetryPromptOpen).toBeTrue();
    expect(loop['clock'].paused).toBeTrue();
    expect(loop['gameState'].isPaused()).toBeTrue();
    loop.closeTelemetryPrompt();
    expect(loop['clock'].paused).toBeFalse();
    expect(loop['gameState'].isPaused()).toBeFalse();
    police.startTelemetry();
    loop['finishDevPursuit']();
    expect(loop.telemetryPromptOpen).toBeFalse();
  });

  it('records only the selected five-star start and explicit five-star clicks', () => {
    const startTelemetry = jasmine.createSpy();
    const host = { devTools: true, devPoliceMode: 'solo-air', state: 'MENU', police: { setEnabled: jasmine.createSpy(), startTelemetry, telemetry: { solo:true, mode:'solo-air' } },
      waves: { devSetWanted: jasmine.createSpy() }, foot: { actorX: () => 0, actorZ: () => 0 } };
    const set = GameLoopService.prototype.devSetWanted.bind(host as unknown as GameLoopService);
    set(5);
    expect(startTelemetry).not.toHaveBeenCalled();
    host.state = 'PLAYING';
    set(5, true);
    set(5, true);
    expect(host.police.telemetry.solo).toBeTrue();
    set(4);
    expect(host.police.telemetry.mode).toBe('team');
    expect(startTelemetry).toHaveBeenCalledOnceWith('solo-air');
    host.devPoliceMode = 'team';
    set(5);
    host.devPoliceMode = 'solo';
    set(5);
    expect(startTelemetry.calls.allArgs()).toEqual([['solo-air'], ['team'], ['solo']]);
  });

  it('guards production and applies a live level at the actor without overwriting the starting level', () => {
    const setEnabled = jasmine.createSpy(), devSetWanted = jasmine.createSpy();
    const host = { devTools: false, devInitialWanted: 0, state: 'MENU', police: { setEnabled },
      waves: { devSetWanted }, foot: { actorX: () => 17, actorZ: () => 24 } };
    const set = GameLoopService.prototype.devSetWanted.bind(host as unknown as GameLoopService);
    set(5);
    expect(host.devInitialWanted).toBe(0);
    host.devTools = true;
    set(4);
    expect(host.devInitialWanted).toBe(4);
    expect(devSetWanted).not.toHaveBeenCalled();
    host.state = 'PLAYING';
    for (const invalid of [-1, 6, 2.5, NaN]) set(invalid);
    set(2);
    expect(setEnabled).toHaveBeenCalledOnceWith(true);
    expect(devSetWanted).toHaveBeenCalledOnceWith(2, 17, 24);
    expect(host.devInitialWanted).toBe(4);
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
