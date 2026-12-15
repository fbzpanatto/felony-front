import { TAUBATE } from '../../../models/world-descriptor';
import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { buildStreetWorld, DEFAULT_STREET_SEED } from '../../../services/city/street-world';
import { CityService } from '../../../services/city.service';
import { GameStateService } from '../../../services/game-state.service';
import type { GraphicsService } from '../../../services/graphics.service';
import { Vehicle } from '../../../models/vehicle';
import { PoliceService } from '../../../services/police.service';
import { streetServiceGpsTarget } from '../../../services/game/street-gps';
import { StreetMapComponent } from './street-map.component';

it('renders the generated city and routes to the service marker access lanes', () => {
  TestBed.configureTestingModule({
    imports: [StreetMapComponent],
    providers: [provideExperimentalZonelessChangeDetection(), { provide: PoliceService, useValue: { list: () => [], headOn: () => [] } },
      { provide: CityService, useValue: { get placeExit() { return exit; } } }],
  });
  const world = buildStreetWorld({} as GraphicsService, DEFAULT_STREET_SEED);
  const exit = { x: world.spawn.x, z: world.spawn.z - 120 };
  const state = TestBed.inject(GameStateService);
  state.playerX.set(world.spawn.x);
  state.playerZ.set(world.spawn.z);
  state.navigationHeading.set(180 - world.spawn.angle * 180 / Math.PI);
  state.isMapOpen.set(true);
  const fixture = TestBed.createComponent(StreetMapComponent);
  fixture.componentRef.setInput('world', world);
  fixture.detectChanges();
  TestBed.flushEffects();

  const panel: HTMLElement = fixture.nativeElement;
  expect(panel.querySelector('.map-player')).not.toBeNull();
  const exitPin = panel.querySelector<HTMLButtonElement>('[aria-label="Traçar rota para as obras da Rodovia SP-070"]');
  expect(exitPin?.textContent).toContain('SP-070 · Em obras');
  expect(Array.from(panel.querySelectorAll('.map-pin')).some(pin => pin.textContent?.includes('Posto SP-070'))).toBeTrue();
  exitPin!.click();
  expect(state.gpsTarget()).toEqual(jasmine.objectContaining({ x: exit.x, z: exit.z }));
  const canvas = panel.querySelector('canvas')!;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  const colors = new Set<number>();
  for (let i = 0; i < pixels.length; i += 4) colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
  expect(colors).toEqual(jasmine.setContaining(new Set([0x5c6872, 0x234a42, 0x7a8992])));

  const officePin = panel.querySelector<HTMLButtonElement>('[aria-label="Traçar rota para Edifício Central"]');
  const stationPin = panel.querySelector<HTMLButtonElement>('[aria-label="Traçar rota para o posto da SP-070"]');
  const junction = panel.querySelector<HTMLButtonElement>('[aria-label="Traçar rota para Trevo de Taubaté"]');
  expect(junction).not.toBeNull();
  junction!.click();
  expect(state.gpsTarget()).toEqual(jasmine.objectContaining({ ...TAUBATE, kind: 'destino' }));
  const pins = Array.from(panel.querySelectorAll<HTMLButtonElement>('.map-pin')).filter(pin =>
    pin !== officePin && pin !== stationPin && pin !== exitPin && pin !== junction);
  expect(pins.map(pin => pin.textContent?.trim())).toEqual(['Casa · renascer', 'Oficina', 'Banco']);
  for (const [index, spot] of world.services.entries()) {
    pins[index].click();
    TestBed.flushEffects();
    fixture.detectChanges();
    expect(state.gpsTarget()).toEqual(jasmine.objectContaining(streetServiceGpsTarget(spot)));
    expect(panel.querySelector('.gps-status')?.textContent).toContain('GPS ·');
  }
  if (world.centralOffice) {
    expect(officePin).not.toBeNull();
    officePin!.click();
    TestBed.flushEffects();
    fixture.detectChanges();
    expect(state.gpsTarget()).toEqual(jasmine.objectContaining({ ...world.centralOffice.target, kind: 'destino' }));
    expect(panel.querySelector('.gps-status')?.textContent).toContain('GPS · Edifício Central');
  }
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(state.isMapOpen()).toBeFalse();
});

it('draws a head-on cop without throwing', () => {
  const cop = new Vehicle('police', 'interceptor', 0x161b2e, {});
  const headOn = jasmine.createSpy('headOn').and.returnValue([cop]);
  TestBed.configureTestingModule({
    imports: [StreetMapComponent],
    providers: [provideExperimentalZonelessChangeDetection(), { provide: PoliceService, useValue: { list: () => [cop], headOn } },
      { provide: CityService, useValue: { placeExit: null } }],
  });
  const world = buildStreetWorld({} as GraphicsService, DEFAULT_STREET_SEED);
  cop.pos.set(world.spawn.x, world.spawn.z);
  const state = TestBed.inject(GameStateService);
  state.playerX.set(world.spawn.x);
  state.playerZ.set(world.spawn.z);
  state.isMapOpen.set(true);
  const fixture = TestBed.createComponent(StreetMapComponent);
  fixture.componentRef.setInput('world', world);
  expect(() => { fixture.detectChanges(); TestBed.flushEffects(); }).not.toThrow();
  expect(headOn).toHaveBeenCalled();
});
