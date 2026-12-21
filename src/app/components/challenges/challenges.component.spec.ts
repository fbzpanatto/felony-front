import { Mesh, Scene } from 'three';
import { Vehicle } from '../../models/vehicle';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DriftApiService } from '../../services/api/drift-api.service';
import '../../services/challenges/mountain/campos-fixture';
import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VEHICLE_SPECS } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { AudioService } from '../../services/audio.service';
import { CarIconService } from '../../services/car-icon.service';
import { CatalogService } from '../../services/catalog.service';
import { GameStateService } from '../../services/game-state.service';
import { GraphicsService } from '../../services/graphics.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import { ChallengesComponent } from './challenges.component';

describe('Drift menu', () => {
  it('filters the board and loads only the selected ghost', async () => {
    const data = new ArrayBuffer(46);
    new DataView(data).setUint32(0, 4, true);
    const ghost = jasmine.createSpy('ghost').and.returnValue(of(data));
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([
      { username: 'Pilot', ghostId: 42, direction: 'down', track: 'haruna', score: 42, carId: 'bavarian', timeMs: 67 },
      { username: 'Legacy', ghostId: null, direction: 'down', track: 'sp123', score: 21, carId: 'kanjo', timeMs: 80 },
    ]));
    TestBed.configureTestingModule({ imports: [ChallengesComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { autenticado: signal(false) } },
      { provide: DriftApiService, useValue: { leaders, ghost } },
      { provide: CatalogService, useValue: { specDe: (type: VehicleType) => VEHICLE_SPECS[type] } },
      { provide: CarIconService, useValue: { iconRendered: signal(0), getIcon: () => 'data:,' } },
      { provide: GraphicsService, useValue: { mountainCameraExperiment: signal(false), mountainCameraFollow: signal(false) } },
      ...[AudioService, GameStateService, VehicleFactoryService].map(provide => ({ provide, useValue: {} })),
    ] });
    const fixture = TestBed.createComponent(ChallengesComponent);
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
    const accel = panel.querySelectorAll<HTMLInputElement>('input[type=range]')[1];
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
    click('.tracks button:last-child');
    expect(game.track()).toBe('haruna');
    expect(leaders).toHaveBeenCalledWith({ track: 'haruna', direction: 'up', carId: 'kanjo' });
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
});
