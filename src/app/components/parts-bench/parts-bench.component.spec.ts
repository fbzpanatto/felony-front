import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { normalizarSetup, setupPadrao, type CarSetup } from '../../models/car-setup';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { PartsService } from '../../services/parts.service';
import { PartsBenchComponent } from './parts-bench.component';

describe('Garage setup', () => {
  it('offers three presets and three steps with matching keyboard controls', () => {
    const setup = signal(setupPadrao());
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(),
      { provide: PartsService, useValue: {} },
      { provide: GameStateService, useValue: {} },
      { provide: GarageService, useValue: {
        setupDo: setup,
        tiersDePecas: () => ({ gearbox: 4, tire: 3, suspension: 4, brake: 4 }),
        salvarSetup: (_id: string, value: CarSetup) => setup.set(normalizarSetup(value)),
      } },
    ] });
    const fixture = TestBed.createComponent(PartsBenchComponent);
    fixture.componentRef.setInput('carId', 'test');
    fixture.componentRef.setInput('only', 'setup');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const presets = root.querySelectorAll<HTMLButtonElement>('.preset');
    expect(presets.length).toBe(3);
    expect(fixture.componentInstance.presetAtivo()).toBe('equilibrado');
    presets[0].click();
    expect(setup().curva).toBe(2);
    root.querySelector<HTMLButtonElement>('.adv-toggle')!.click();
    fixture.detectChanges();
    const groups = root.querySelectorAll<HTMLElement>('.stops');
    expect(groups.length).toBeGreaterThan(3);
    groups.forEach(group => expect(group.children.length).toBe(3));
    groups[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(setup().marcha).toBe(0);
    presets[2].click();
    expect(setup().curva).toBe(-2);
    presets[1].click();
    expect(setup()).toEqual(setupPadrao());
  });
});
