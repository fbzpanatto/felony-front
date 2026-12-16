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
  it('filters the leaderboard from the same vehicle and direction as the race', () => {
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [ChallengesComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { autenticado: signal(false) } },
      { provide: DriftApiService, useValue: { leaders } },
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
    click('.route .pair button:last-child');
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
    expect(leaders).toHaveBeenCalledWith({ track: 'sp123', direction: 'up', carId: 'kanjo' });
    click('app-drift-leaders button:last-child');
    expect(leaders).toHaveBeenCalledWith(undefined);
  });
});
