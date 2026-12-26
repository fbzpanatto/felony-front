import { TestBed } from '@angular/core/testing';
import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { AudioService } from '../../services/audio.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { perfEnable, perfIsOn } from '../../models/perf-probe';
import { SettingsComponent } from './settings.component';

describe('Camera settings', () => {
  it('enables mouse steering, changes the dead zone and resets it', () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideExperimentalZonelessChangeDetection(),
        { provide: AudioService, useValue: {} },
        { provide: GameLoopService, useValue: {} },
      ],
    });
    spyOn(Storage.prototype, 'setItem');
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.componentInstance.tab.set('controls');
    fixture.detectChanges();
    const panel = fixture.nativeElement as HTMLElement;
    const toggle = panel.querySelector<HTMLButtonElement>('#controls-panel .setting-row')!;
    const options = () => panel.querySelectorAll<HTMLButtonElement>('[aria-labelledby="mouse-zone-name"] button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(options().length).toBe(0);
    toggle.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.controls.mouse()).toEqual({ enabled: true, range: 900, deadZone: 10, lines: true });
    options()[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.controls.mouse().deadZone).toBe(5);
    panel.querySelector<HTMLButtonElement>('[aria-labelledby="mouse-range-name"] button')!.click();
    expect(fixture.componentInstance.controls.mouse().range).toBe(360);
    expect(options()[0].getAttribute('aria-pressed')).toBe('true');
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
    panel.querySelector<HTMLButtonElement>('#controls-panel .reset-btn')!.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles the third-person marker from the graphics panel', () => {
    TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideExperimentalZonelessChangeDetection(),
        GameStateService,
        { provide: AudioService, useValue: { soundEnabled: signal(true), musicEnabled: signal(false) } },
        { provide: GameLoopService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(SettingsComponent);
    const state = TestBed.inject(GameStateService);
    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
    const toggle = Array.from(buttons).find(button => button.textContent?.includes('MARCADOR'))!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    for (const enabled of [true, false]) {
      toggle.click();
      fixture.detectChanges();
      expect(state.thirdPersonMarker()).toBe(enabled);
      expect(toggle.getAttribute('aria-pressed')).toBe(String(enabled));
    }
  });

  it('turns the speed blur off and remembers the choice', () => {
    const saved = localStorage.getItem('game_speed_blur');
    localStorage.removeItem('game_speed_blur');
    try {
      TestBed.configureTestingModule({
        imports: [SettingsComponent],
        providers: [
          provideExperimentalZonelessChangeDetection(),
          GameStateService,
          { provide: AudioService, useValue: { soundEnabled: signal(true), musicEnabled: signal(false) } },
          { provide: GameLoopService, useValue: {} },
        ],
      });
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
      const toggle = Array.from(buttons).find(button => button.textContent?.includes('BLUR DE VELOCIDADE'))!;
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(new GameStateService().speedBlur()).toBeFalse();
    } finally {
      if (saved === null) localStorage.removeItem('game_speed_blur');
      else localStorage.setItem('game_speed_blur', saved);
    }
  });

  it('shows and hides the performance panel and remembers the choice', () => {
    const saved = localStorage.getItem('perf');
    perfEnable(false);
    try {
      TestBed.configureTestingModule({
        imports: [SettingsComponent],
        providers: [
          provideExperimentalZonelessChangeDetection(),
          GameStateService,
          { provide: AudioService, useValue: { soundEnabled: signal(true), musicEnabled: signal(false) } },
          { provide: GameLoopService, useValue: {} },
        ],
      });
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
      const toggle = Array.from(buttons).find(button => button.textContent?.includes('PAINEL DE DESEMPENHO'))!;
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      for (const enabled of [true, false]) {
        toggle.click();
        fixture.detectChanges();
        expect(toggle.getAttribute('aria-pressed')).toBe(String(enabled));
        expect(perfIsOn()).toBe(enabled);
        expect(localStorage.getItem('perf')).toBe(enabled ? '1' : '0');
      }
    } finally {
      perfEnable(false);
      if (saved === null) localStorage.removeItem('perf');
      else localStorage.setItem('perf', saved);
    }
  });
});
