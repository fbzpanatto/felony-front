import { Component, input, provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { VEHICLE_SPECS } from '../../models/constants';
import type { VehicleType } from '../../models/types';
import { SUPERBIKE_RACE_PAINTS } from '../../models/vehicle-paints';
import { DriftApiService } from '../../services/api/drift-api.service';
import { AudioService } from '../../services/audio.service';
import { AuthService } from '../../services/auth.service';
import { CarIconService } from '../../services/car-icon.service';
import { CatalogService } from '../../services/catalog.service';
import { loadCircuit } from '../../services/challenges/circuit/circuit-pack';
import type { RoomView } from '../../services/challenges/circuit/race-room.service';
import { DriftSetup } from '../../services/challenges/drift-setup';
import { GameStateService } from '../../services/game-state.service';
import { GraphicsService } from '../../services/graphics.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { CircuitComponent } from './circuit.component';

@Component({ selector: 'app-dev-menu', standalone: true, template: '' })
class DevMenuStub { readonly drivingOnly = input(false); }

describe('Circuit menu', () => {
  beforeAll(async () => { await loadCircuit(); });

  function menu(loggedIn = false) {
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([
      { username: 'Pilot', carId: 'superbike', timeMs: 140167 },
    ]));
    const rooms = jasmine.createSpy('rooms').and.returnValue(of({ mine: 'QWERT', rooms: [
      { code: 'ASDFG', track: 'interlagos', direction: 'down', host: 'Caio', laps: 10, players: 4, racing: true },
    ] }));
    const getIcon = jasmine.createSpy('getIcon').and.returnValue('data:,');
    TestBed.overrideComponent(CircuitComponent, { remove: { imports: [DevMenuComponent] }, add: { imports: [DevMenuStub] } });
    TestBed.configureTestingModule({ imports: [CircuitComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { autenticado: signal(loggedIn) } },
      { provide: DriftApiService, useValue: { leaders, rooms } },
      { provide: CatalogService, useValue: { specDe: (id: VehicleType) => VEHICLE_SPECS[id] } },
      { provide: CarIconService, useValue: { iconRendered: signal(0), getIcon } },
      { provide: GraphicsService, useValue: { mountainCameraExperiment: signal(false) } },
      ...[AudioService, GameStateService, VehicleFactoryService].map(provide => ({ provide, useValue: {} })),
    ] });
    const fixture = TestBed.createComponent(CircuitComponent);
    const game = fixture.componentInstance.game;
    game.screen.set('list');
    game.ready.set(true);
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.selector');
    const select = panel.querySelector('select')!;
    const choose = (id: string) => {
      select.value = id;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    return { fixture, game, panel, choose, leaders, rooms, getIcon };
  }

  it('exposes the measured course, altitude and the same PF limits as Drift', () => {
    const { fixture, panel, game, choose } = menu();
    expect(panel.querySelector('svg.map')).not.toBeNull();
    expect(panel.querySelector('figure')!.textContent).toContain('4,30 km');
    panel.querySelector<HTMLButtonElement>('.route button:last-child')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('figure')!.textContent).toContain('Máxima 783 m');
    choose('superbike');
    const stock = game.vehicleSpec().accel;
    const sliders = panel.querySelectorAll<HTMLInputElement>('input[type=range]');
    expect(sliders.length).toBe(6);
    for (const i of [1, 0]) {
      sliders[i].value = '80';
      sliders[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    expect(sliders[0].valueAsNumber).toBe(20);
    expect(game.setup.remaining()).toBe(0);
    expect(game.vehicleSpec().accel).toBeGreaterThan(stock);
    panel.querySelector<HTMLButtonElement>('.reset')!.click();
    expect(game.vehicleSpec().accel).toBe(stock);
  });

  it('offers the driving trials alone and never in an online race', () => {
    const { fixture, game } = menu();
    const trials = () => fixture.nativeElement.querySelector('app-dev-menu');
    expect(trials()).not.toBeNull();
    game.racing.set(true);
    fixture.detectChanges();
    expect(trials()).toBeNull();
  });

  it('uses each racing livery for the preview and start, and filters the Interlagos board', async () => {
    const { fixture, panel, game, choose, leaders, getIcon } = menu();
    expect(panel.querySelector('.paints')).toBeNull();
    expect(panel.querySelector('option[value=moto]')).toBeNull();
    choose('superbike');
    await fixture.whenStable();
    expect(panel.querySelector('app-circuit-leaders li')!.textContent).toContain('Superbike');
    const paints = panel.querySelectorAll<HTMLButtonElement>('.paints button');
    expect(paints.length).toBe(SUPERBIKE_RACE_PAINTS.length);
    SUPERBIKE_RACE_PAINTS.forEach((color, i) => {
      paints[i].click();
      fixture.detectChanges();
      expect(game.vehicleEntry().livery).toBe(color);
      expect(getIcon).toHaveBeenCalledWith('superbike', color, 'bike');
      expect(paints[i].getAttribute('aria-pressed')).toBe('true');
    });
    panel.querySelector<HTMLButtonElement>('app-circuit-leaders [role=group] button:last-child')!.click();
    await fixture.whenStable();
    expect(leaders).toHaveBeenCalledWith({ track: 'interlagos', direction: 'down', carId: 'superbike' });
    choose('bavarian');
    expect(panel.querySelector('.paints')).toBeNull();
    expect(game.vehicleEntry().id).toBe('bavarian');
  });

  it('blocks the handbrake of cars on any bound key and keeps the motorcycle rear brake', () => {
    const { game } = menu();
    game.screen.set('drive');
    const press = (usesDriftBrake: boolean, physical: string) => {
      game['run'] = { car: { usesDriftBrake } } as never;
      const event = new KeyboardEvent('keydown', { code: physical, cancelable: true });
      game.key(event, true, 'Space');
      expect(event.defaultPrevented).toBeTrue();
      return !!game['keys']['Space'];
    };
    expect(press(true, 'Space')).toBeFalse();
    expect(press(true, 'KeyB')).toBeFalse();
    expect(press(false, 'Space')).toBeTrue();
    game['run'] = undefined;
  });

  it('shows the room to the host and to a guest, and the table after the race', () => {
    const { fixture, game, panel } = menu();
    game.mode.set('online');
    fixture.detectChanges();
    expect(panel.querySelector('app-circuit-room')!.textContent).toContain('Entre na sua conta para correr online.');
    expect(panel.querySelector('.primary')).toBeNull();
    const players = ['Ana', 'Bia'].map((name, seat) => ({ seat, name, carId: 'bavarian', ready: false, away: false }));
    const room: RoomView = { you: 0, host: 0, code: 'ABCDE', track: 'interlagos', direction: 'down', laps: 5, listed: true, players, race: null };
    const show = (patch: Partial<RoomView>) => {
      game.online.room.set({ ...room, ...patch });
      fixture.detectChanges();
      return panel.querySelector<HTMLButtonElement>('.primary')!;
    };
    expect(show({}).disabled).toBeTrue();
    expect(panel.querySelector('.laps [aria-pressed=true]')!.textContent).toBe('5');
    expect(show({ players: players.map(player => ({ ...player, ready: true })) }).textContent).toContain('Largar');
    expect(show({ you: 1 }).textContent).toContain('Pronto');
    expect(panel.querySelector<HTMLButtonElement>('.laps button')!.disabled).toBeTrue();

    const racers = players.map(({ seat, name, carId }) => (
      { seat, name, carId, slot: seat, laps: 5 - seat, time: 700_000 + seat, best: 140_000, invalid: seat, done: true, out: false }));
    game.racing.set(true);
    game.screen.set('result');
    show({ you: 1, race: { greenAt: 1, total: 5, over: true, racers } });
    const table: HTMLElement = fixture.nativeElement.querySelector('app-race-result');
    expect(table.querySelector('h1')!.textContent).toBe('2º lugar');
    expect(table.querySelector('tbody')!.textContent).toContain('11:40,000');
    expect(table.querySelector('.me')!.textContent).toContain('+1 volta');
  });

  it('lists the open rooms until the player is in one, where the host may kick', async () => {
    const { fixture, game, panel, rooms } = menu(true);
    const join = spyOn(game.online, 'join'), kick = spyOn(game.online, 'kick');
    game.mode.set('online');
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 20));
    fixture.detectChanges();
    expect(panel.querySelector('.rooms')!.textContent).toMatch(/Caio.*4\/8 · 10 voltas · em corrida/);
    panel.querySelector<HTMLButtonElement>('.rooms button')!.click();
    panel.querySelector<HTMLButtonElement>('.kept button')!.click();
    expect(join.calls.allArgs().map(([code]) => code)).toEqual(['ASDFG', 'QWERT']);
    const players = ['Ana', 'Bia'].map((name, seat) => ({ seat, name, carId: 'bavarian', ready: false, away: seat === 1 }));
    const room: RoomView = { you: 0, host: 0, code: 'ABCDE', track: 'interlagos', direction: 'down', laps: 5, listed: true, players, race: null };
    game.online.room.set(room);
    fixture.detectChanges();
    expect(panel.querySelector('.rooms')).toBeNull();
    const list = panel.querySelector('app-circuit-room ul')!;
    expect(list.textContent).toContain('Sem conexão');
    expect(list.querySelectorAll('button').length).toBe(1);
    list.querySelector('button')!.click();
    expect(kick).toHaveBeenCalledOnceWith(1);
    game.online.room.set({ ...room, you: 1 });
    fixture.detectChanges();
    expect(panel.querySelectorAll('app-circuit-room li button, .listed').length).toBe(0);
    expect(rooms).toHaveBeenCalledOnceWith('circuit');
    game.online.room.set(null);
  });

  it('keeps Superbike out of drift and rally', () => {
    const setup = new DriftSetup(() => 100);
    setup.select('superbike');
    expect(setup.car()).toBe('bavarian');
  });
});
