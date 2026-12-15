import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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
