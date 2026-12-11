import { TestBed } from '@angular/core/testing';
import { signal, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { LoadingScreenComponent } from './loading-screen.component';
import { GameStateService } from '../../services/game-state.service';

describe('LoadingScreenComponent', () => {
  const setup = () => {
    const state = {
      loadingProgress: signal<number | null>(null),
      loadingDone: signal(false), loadingStage: signal('PREPARANDO OS VEÍCULOS'), loadingError: signal<string | null>(null),
    };
    TestBed.configureTestingModule({ imports: [LoadingScreenComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameStateService, useValue: state },
    ] });
    const fixture = TestBed.createComponent(LoadingScreenComponent);
    fixture.detectChanges();
    return { fixture, state, component: fixture.componentInstance };
  };

  it('shows the loading stage without images', () => {
    const { fixture } = setup();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('PREPARANDO OS VEÍCULOS');
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
  });

  it('omits numeric progress when indeterminate and never shows 100 before ready', () => {
    const { fixture, state, component } = setup();
    const bar = () => fixture.nativeElement.querySelector('[role="progressbar"]');
    expect(bar().hasAttribute('aria-valuenow')).toBeFalse();
    state.loadingProgress.set(.487);
    fixture.detectChanges();
    expect(bar().getAttribute('aria-valuenow')).toBe('48');
    state.loadingProgress.set(1);
    fixture.detectChanges();
    expect(component.percent()).toBe(99);
    state.loadingDone.set(true);
    fixture.detectChanges();
    expect(component.percent()).toBe(100);
    expect(fixture.nativeElement.querySelector('section').hasAttribute('inert')).toBeTrue();
  });

  it('offers recovery for a failed load', () => {
    const { fixture, state } = setup();
    state.loadingError.set('Falha ao carregar');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Falha ao carregar');
    expect(fixture.nativeElement.querySelector('button').textContent).toContain('TENTAR NOVAMENTE');
    expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
  });
});
