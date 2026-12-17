import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CONFIG } from '../../models/constants';
import { SEMI_LIVERIES } from '../../models/vehicle-liveries';
import { CarIconService } from '../../services/car-icon.service';
import { CollectiblesService } from '../../services/collectibles.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GarageService } from '../../services/garage.service';
import { MissionService } from '../../services/mission.service';
import { CardexComponent } from './cardex.component';

it('keeps truck stickers, vehicles and frontier in the album and previews only owned brands', () => {
  const brand = SEMI_LIVERIES[0];
  TestBed.configureTestingModule({
    imports: [CardexComponent],
    providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: { devTools: false } },
      { provide: GarageService, useValue: { CATALOG: [] } },
      { provide: CarIconService, useValue: { iconRendered: () => {}, getIcon: () => 'data:,' } },
      { provide: MissionService, useValue: { missions: () => [] } },
      { provide: CollectiblesService, useValue: {
        signedIn: () => true, collection: () => ({ sticker: new Set([brand.id]) }),
      } },
    ],
  });
  const fixture = TestBed.createComponent(CardexComponent);
  fixture.detectChanges();
  const album: HTMLElement = fixture.nativeElement;
  expect(Array.from(album.querySelectorAll('.book-dividers button'), tab => tab.textContent?.trim()))
    .toEqual(['Figurinhas', 'Veículos', 'Fronteira']);
  const owned = album.querySelectorAll<HTMLButtonElement>('.sticker-open');
  expect(owned.length).toBe(1);
  owned[0].click();
  fixture.detectChanges();
  expect(album.querySelector('.preview-media img')?.getAttribute('src')).toBe('hud/truck-campaigns/' + brand.id + '.webp');
  expect(fixture.componentInstance.previewItems().length).toBe(1);
});

it('reveals encounter hints and card colors only after registration in either vehicle view', () => {
  const registered = signal(false);
  TestBed.configureTestingModule({
    imports: [CardexComponent],
    providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: { devTools: false } },
      { provide: GarageService, useValue: {
        CATALOG: [{ id: 'ttrscup', name: 'TT RS Cup', num: '#037' }],
        frontierKms: () => ({}), fronteiraMaxKm: () => 0, maxPfPerVehicle: 10,
        storedCars: () => [{ id: 'cup', type: 'ttrscup' }],
        isUnlocked: () => registered(), cardexProgress: () => ({ registered: +registered(), total: 1 }),
        getBaseVehicleSpec: () => CONFIG.VEHICLES.ttrscup, getModifiedVehicleSpec: () => null,
        completionReward: 100, conquestReward: 10,
      } },
      { provide: CarIconService, useValue: { iconRendered: () => {}, getIcon: () => 'data:,' } },
      { provide: MissionService, useValue: { missions: () => [] } },
      { provide: CollectiblesService, useValue: { signedIn: () => true, collection: () => ({ sticker: new Set() }) } },
    ],
  });
  const fixture = TestBed.createComponent(CardexComponent);
  fixture.componentInstance.section.set('vehicles');
  const album: HTMLElement = fixture.nativeElement;
  for (const view of ['stock', 'garage'] as const) {
    fixture.componentInstance.vehicleView.set(view);
    registered.set(false);
    fixture.detectChanges();
    expect(album.querySelector('[data-rarity], .vehicle-hint, .vehicle-rarity')).toBeNull();
    if (view === 'stock') {
      expect(album.querySelector('.vehicle-card')?.textContent).not.toContain('TT RS Cup');
      expect(album.querySelector('.vehicle-photo img')).toBeNull();
    }
    registered.set(true);
    fixture.detectChanges();
    expect(album.querySelector('.vehicle-card')?.getAttribute('data-rarity')).toBe('Lendário');
    expect(album.querySelector('.vehicle-hint')?.textContent).toContain('Noite · 18h–6h');
  }
});
