import { Mesh, Scene } from 'three';
import { Vehicle } from '../../models/vehicle';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DriftApiService } from '../../services/api/drift-api.service';
import '../../services/challenges/mountain/campos-fixture';
import { Component, input, provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VEHICLE_SPECS } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { AudioService } from '../../services/audio.service';
import { CarIconService } from '../../services/car-icon.service';
import { CatalogService } from '../../services/catalog.service';
import { GameStateService } from '../../services/game-state.service';
import { GraphicsService } from '../../services/graphics.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import type { RoomView } from '../../services/challenges/circuit/race-room.service';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { ChallengesComponent } from './challenges.component';

@Component({ selector: 'app-dev-menu', standalone: true, template: '' })
class DevMenuStub { readonly drivingOnly = input(false); }

describe('Drift menu', () => {
  function menu(leaders: jasmine.Spy, ghost: jasmine.Spy) {
    TestBed.overrideComponent(ChallengesComponent, { remove: { imports: [DevMenuComponent] }, add: { imports: [DevMenuStub] } });
    TestBed.configureTestingModule({ imports: [ChallengesComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { autenticado: signal(false) } },
      { provide: DriftApiService, useValue: { leaders, ghost, rooms: () => of({ mine: null, rooms: [] }) } },
      { provide: CatalogService, useValue: { specDe: (type: VehicleType) => VEHICLE_SPECS[type] } },
      { provide: CarIconService, useValue: { iconRendered: signal(0), getIcon: () => 'data:,' } },
      { provide: GraphicsService, useValue: { mountainCameraExperiment: signal(false), mountainCameraFollow: signal(false) } },
      { provide: AudioService, useValue: { aplicarPausa: () => undefined } },
      ...[GameStateService, VehicleFactoryService].map(provide => ({ provide, useValue: {} })),
    ] });
    return TestBed.createComponent(ChallengesComponent);
  }

  it('keeps the two rally cars separate from drift selections and ghosts', async () => {
    const row = { username: 'Legacy', ghostId: 1, direction: 'down', track: 'fafe', score: 0, carId: 'bavarian', timeMs: 67 } as const;
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([row, { ...row, username: 'Rally', carId: 'escort' }]));
    const ghost = jasmine.createSpy('ghost');
    const fixture = menu(leaders, ghost);
    const game = fixture.componentInstance.game;
    game.setup.select('kanjo');
    game.open('rally');
    fixture.detectChanges();
    await fixture.whenStable();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.selector');
    const cars = panel.querySelector('select')!;
    expect(Array.from(cars.options, o => o.value)).toEqual(['delta', 'escort']);
    expect(game.vehicleEntry().id).toBe('delta');
    expect(panel.textContent).toContain('Rally');
    expect(panel.textContent).not.toContain('Legacy');
    cars.value = 'escort';
    cars.dispatchEvent(new Event('change'));
    game.setup.select('bavarian');
    game.chooseTrack('sp123');
    game.chooseDirection('up');
    expect(game.track()).toBe('fafe');
    expect(game.direction()).toBe('down');
    expect(game.vehicleEntry().id).toBe('escort');
    await game.ghost.select(row);
    expect(ghost).not.toHaveBeenCalled();
    const trials = () => fixture.nativeElement.querySelector('app-dev-menu');
    expect(trials()).not.toBeNull();
    game.open('drift');
    fixture.detectChanges();
    expect(game.vehicleEntry().id).toBe('kanjo');
    expect(trials()).not.toBeNull();
  });

  it('filters the board and loads only the selected ghost', async () => {
    const data = new ArrayBuffer(46);
    new DataView(data).setUint32(0, 4, true);
    const ghost = jasmine.createSpy('ghost').and.returnValue(of(data));
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([
      { username: 'Pilot', ghostId: 42, direction: 'down', track: 'haruna', score: 42, carId: 'bavarian', timeMs: 67 },
      { username: 'Legacy', ghostId: null, direction: 'down', track: 'sp123', score: 21, carId: 'kanjo', timeMs: 80 },
    ]));
    const fixture = menu(leaders, ghost);
    const game = fixture.componentInstance.game;
    game.screen.set('list');
    game.mountainReady.set(true);
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.selector');
    expect(panel.querySelector('select')).not.toBeNull();
    const click = (selector: string) => {
      panel.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    click('[aria-label="Sentido"] button:last-child');
    expect(game.direction()).toBe('up');
    expect(game.routeInfo().length).toBeGreaterThan(20000);
    const car = panel.querySelector('select')!;
    car.value = 'kanjo';
    car.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(game.vehicleEntry().id).toBe('kanjo');
    const stock = game.vehicleSpec();
    const accel = panel.querySelectorAll<HTMLInputElement>('.level input')[1];
    accel.value = '50';
    accel.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(panel.querySelector('input[type=checkbox]')).toBeNull();
    expect(game.setup.remaining()).toBe(50);
    expect(game.vehicleSpec().accel).toBeGreaterThan(stock.accel);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    click('.reset');
    expect(game.vehicleSpec()).toEqual(stock);
    expect(leaders).toHaveBeenCalledWith({ track: 'sp123', direction: 'up' });
    click('app-drift-leaders div button:nth-child(2)');
    expect(leaders).toHaveBeenCalledWith({ track: 'sp123', direction: 'up', carId: 'kanjo' });
    click('.tracks button:nth-child(2)');
    expect(game.track()).toBe('haruna');
    expect(leaders).toHaveBeenCalledWith({ track: 'haruna', direction: 'up', carId: 'kanjo' });
    click('.tracks button:last-child');
    expect(game.track()).toBe('rastro');
    expect(leaders).toHaveBeenCalledWith({ track: 'rastro', direction: 'up', carId: 'kanjo' });
    click('.tracks button:first-child');
    expect(game.track()).toBe('sp123');
    click('app-drift-leaders button:last-child');
    expect(leaders).toHaveBeenCalledWith(undefined);
    click('app-drift-leaders li:last-child .time');
    expect(panel.querySelector('li:last-child [role=status]')?.textContent).toContain('Ghost não disponível');
    click('app-drift-leaders .time');
    expect(ghost).not.toHaveBeenCalled();
    const select = spyOn(game.ghost, 'select').and.callThrough();
    click('app-drift-leaders .option');
    expect(ghost).toHaveBeenCalledOnceWith(42);
    expect(game.direction()).toBe('down');
    expect(game.track()).toBe('haruna');
    expect(game.setup.car()).toBe('kanjo');
    await select.calls.mostRecent().returnValue;
    fixture.detectChanges();
    expect(game.ghost.active()?.username).toBe('Pilot');
    const scene = new Scene();
    const player = new Vehicle('player', 'kanjo', 0xffffff);
    game.ghost.attach(scene);
    player.pos.set(0, 0);
    game.ghost.draw(0, player);
    expect(scene.children[0].visible).toBeFalse();
    player.pos.set(10, 0);
    game.ghost.draw(3, player);
    expect(scene.children[0].visible).toBeTrue();
    let parts = 0;
    scene.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      parts++;
      expect(node.castShadow).toBeFalse();
      expect(node.material.transparent).toBeTrue();
    });
    expect(parts).toBeGreaterThan(0);
    game.ghost.draw(5, player);
    expect(scene.children[0].visible).toBeFalse();
    click('app-drift-leaders .active');
    expect(scene.children.length).toBe(0);
    expect(game.ghost.active()).toBeNull();
  });

  it('follows the course of the room, which only the host picks', () => {
    const fixture = menu(jasmine.createSpy('leaders').and.returnValue(of([])), jasmine.createSpy('ghost'));
    const { game } = fixture.componentInstance, choose = spyOn(game.online, 'choose');
    game.screen.set('list');
    game.mountainReady.set(true);
    game.multiplayer.set(true);
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.selector');
    expect(panel.querySelector('app-circuit-room')!.textContent).toContain('Vence quem chegar primeiro');
    expect(panel.querySelector('.laps, .primary')).toBeNull();
    const players = ['Ana', 'Bia'].map((name, seat) => ({ seat, name, carId: 'bavarian', ready: true, away: false }));
    const room: RoomView = { you: 0, host: 0, code: 'ABCDE', track: 'rastro', direction: 'up', laps: 3, listed: true, players, race: null };
    const show = (patch: Partial<RoomView>) => {
      game.online.room.set({ ...room, ...patch });
      fixture.detectChanges();
      return Array.from(panel.querySelectorAll<HTMLButtonElement>('.tracks button'));
    };
    const buttons = show({});
    expect([game.track(), game.direction()]).toEqual(['rastro', 'up']);
    buttons[1].click();
    expect(choose).toHaveBeenCalledOnceWith({ track: 'haruna', direction: 'up' });
    expect(game.track()).toBe('rastro');
    expect(panel.querySelector<HTMLButtonElement>('.primary')!.textContent).toContain('Largar');
    expect(show({ you: 1, track: 'haruna' }).every(button => button.disabled)).toBeTrue();
    expect(game.track()).toBe('haruna');
    game.mountainReady.set(false);
    fixture.detectChanges();
    expect(panel.querySelector<HTMLButtonElement>('.primary')!.disabled).toBeTrue();
    game.online.room.set(null);
  });

  it('lets the player pick the hour of the run and return to the one of the track', () => {
    const fixture = menu(jasmine.createSpy('leaders').and.returnValue(of([])), jasmine.createSpy('ghost'));
    const { game } = fixture.componentInstance;
    game.open('drift');
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('app-race-hour');
    const slider = panel.querySelector('input')!, presets = Array.from(panel.querySelectorAll('button'));
    expect(panel.querySelector('output')!.textContent).toBe('15:00');
    slider.value = '19.5';
    slider.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect([game.hour(), panel.querySelector('output')!.textContent]).toEqual([19.5, '19:30']);
    presets.find(button => button.textContent === 'Noite')!.click();
    expect(game.stageHour()).toBe(22);
    presets.find(button => button.textContent === 'Da pista')!.click();
    expect(game.hour()).toBeNull();
  });

  it('keeps a driver who fell in the room, with the way back and the way out', () => {
    const fixture = menu(jasmine.createSpy('leaders').and.returnValue(of([])), jasmine.createSpy('ghost'));
    const { game } = fixture.componentInstance;
    const racers = ['Ana', 'Bia', 'Caio', 'Duda'].map((name, seat) => (
      { seat, name, carId: 'bavarian', slot: seat, laps: seat ? 0 : 1, time: seat ? 0 : 500_000, best: null, invalid: 0, done: !seat, out: seat === 1 }));
    const players = racers.map(({ seat, name, carId }) => ({ seat, name, carId, ready: false, away: false }));
    game.online.room.set({ you: 1, host: 0, code: 'ABCDE', track: 'sp123', direction: 'down', laps: 3, listed: true, players,
      race: { greenAt: 1, total: 1, over: false, racers } });
    game['race'].on.set(true);
    game['race'].standings.set([0, 3, 2, 1].map(seat => ({ racer: racers[seat], gap: null, lapped: 0 })));
    game.result.set({ value: 0, stars: 0, reason: 'Você caiu no vale.' });
    game.screen.set('result');
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.panel.race');
    expect(panel.querySelector('h1')!.textContent).toBe('Você caiu no vale.');
    expect(Array.from(panel.querySelectorAll('thead th'), cell => cell.textContent)).toEqual(['', 'Piloto', 'Tempo']);
    expect(Array.from(panel.querySelectorAll('tbody tr'), row => row.lastElementChild!.textContent)).toEqual(['8:20,000', 'Na pista', 'Na pista', 'Fora']);
    expect(panel.querySelector('tbody')!.textContent).toMatch(/Ana.*Duda.*Caio.*Bia/s);
    const close = spyOn(game, 'close'), [stay, exit] = Array.from(panel.querySelectorAll('button'));
    expect([stay.textContent, exit.textContent]).toEqual(['Voltar para a sala', 'Sair para o menu']);
    exit.click();
    expect(close).toHaveBeenCalled();
    game.online.room.set(null);
  });
});
