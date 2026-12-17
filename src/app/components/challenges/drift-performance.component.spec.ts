import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { GameStateService } from '../../services/game-state.service';
import { DriftPerformanceComponent } from './drift-performance.component';

describe('Drift telemetry', () => {
  it('shows physical units and projected race duration instead of percentages', () => {
    const game = {
      driftMeters: signal(0),
      averageDriftSpeed: signal<number | null>(null),
      projectedSeconds: signal<number | null>(null),
    };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: ChallengeService, useValue: game },
    ] });
    const fixture = TestBed.createComponent(DriftPerformanceComponent);
    const panel: HTMLElement = fixture.nativeElement;
    const values = () => {
      fixture.detectChanges();
      return Array.from(panel.querySelectorAll('strong'), el => el.textContent);
    };
    expect(values()).toEqual(['0 m', '—', '—']);
    game.driftMeters.set(6350);
    game.averageDriftSpeed.set(40);
    game.projectedSeconds.set(485);
    expect(values()).toEqual(['6,35 km', '144 km/h', '8:05']);
    expect(panel.textContent).not.toContain('%');
    TestBed.inject(GameStateService).units.set('imperial');
    expect(values()).toEqual(['3,95 mi', '89 mph', '8:05']);
  });
});
