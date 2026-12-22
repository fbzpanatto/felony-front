import { Component, signal, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { HudComponent } from './components/hud/hud.component';
import { MainMenuComponent } from './components/main-menu/main-menu.component';
import { LoadingScreenComponent } from './components/loading-screen/loading-screen.component';
import { GameStateService } from './services/game-state.service';
import { GameLoopService } from './services/game-loop.service';
import { GraphicsService } from './services/graphics.service';
import { CityService } from './services/city.service';
import { VehicleFactoryService } from './services/vehicle-factory.service';
import { TrafficService } from './services/traffic.service';
import { PoliceService } from './services/police.service';
import { ChallengeService } from './services/challenges/challenge.service';
import { CircuitService } from './services/challenges/circuit/circuit.service';

@Component({ selector: 'app-hud', standalone: true, template: 'HUD' }) class HudStub {}
@Component({ selector: 'app-main-menu', standalone: true, template: '<button>JOGAR</button>' }) class MenuStub {}
@Component({ selector: 'app-loading-screen', standalone: true, template: 'LOADING' }) class LoadingStub {}

describe('App loading exclusivity', () => {
  it('keeps menu buttons and HUD out of the DOM until ready, including re-entry and failure', () => {
    const state = { loadingDone: signal(false), isGameStarted: signal(false), webglError: signal(false) };
    spyOn(AppComponent.prototype, 'ngAfterViewInit');
    TestBed.configureTestingModule({ imports: [AppComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameStateService, useValue: state },
      { provide: GameLoopService, useValue: { stop: () => {}, collectibles: { picking: signal(false) } } },
      { provide: ChallengeService, useValue: { screen: signal('closed') } },
      { provide: CircuitService, useValue: { screen: signal('closed') } },
      ...[GraphicsService, CityService, VehicleFactoryService, TrafficService, PoliceService].map(provide => ({ provide, useValue: {} })),
    ] }).overrideComponent(AppComponent, {
      remove: { imports: [HudComponent, MainMenuComponent, LoadingScreenComponent] },
      add: { imports: [HudStub, MenuStub, LoadingStub] },
    });
    const fixture = TestBed.createComponent(AppComponent);
    const count = (selector: string) => fixture.nativeElement.querySelectorAll(selector).length;
    fixture.detectChanges();
    expect(count('app-main-menu, app-hud, button')).toBe(0);
    state.loadingDone.set(true);
    fixture.detectChanges();
    expect(count('app-main-menu button')).toBe(1);
    state.loadingDone.set(false);
    state.isGameStarted.set(true);
    fixture.detectChanges();
    expect(count('app-main-menu, app-hud, button')).toBe(0);
    state.loadingDone.set(true);
    fixture.detectChanges();
    expect(count('app-hud')).toBe(1);
    expect(count('app-main-menu')).toBe(0);
    state.loadingDone.set(false);
    state.webglError.set(true);
    fixture.detectChanges();
    expect(count('app-main-menu, app-hud, app-loading-screen')).toBe(0);
    expect(count('[role="alert"]')).toBe(1);
  });
});
