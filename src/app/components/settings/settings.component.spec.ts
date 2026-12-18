import { TestBed } from '@angular/core/testing';
import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { AudioService } from '../../services/audio.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { SettingsComponent } from './settings.component';

describe('Camera settings', () => {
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
});
