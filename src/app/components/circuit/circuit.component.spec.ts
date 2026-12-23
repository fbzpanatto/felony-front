import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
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
import { DriftSetup } from '../../services/challenges/drift-setup';
import { GameStateService } from '../../services/game-state.service';
import { GraphicsService } from '../../services/graphics.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import { CircuitComponent } from './circuit.component';

describe('Circuit menu', () => {
  beforeAll(async () => { await loadCircuit(); });

  function menu() {
    const leaders = jasmine.createSpy('leaders').and.returnValue(of([
      { username: 'Pilot', carId: 'superbike', timeMs: 140167 },
    ]));
    const getIcon = jasmine.createSpy('getIcon').and.returnValue('data:,');
    TestBed.configureTestingModule({ imports: [CircuitComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthService, useValue: { autenticado: signal(false) } },
      { provide: DriftApiService, useValue: { leaders } },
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
    return { fixture, game, panel, choose, leaders, getIcon };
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

  it('keeps Superbike out of drift and rally', () => {
    const setup = new DriftSetup(() => 100);
    setup.select('superbike');
    expect(setup.car()).toBe('bavarian');
  });
});
