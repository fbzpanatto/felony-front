import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import { GraphicsService } from '../../services/graphics.service';
import { PoliceService } from '../../services/police.service';
import { TrafficService } from '../../services/traffic.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import { FIXED_COLORS } from '../../services/vehicles/factory/vehicle-mix';
import { registerRepaint } from '../../services/vehicles/stylized/kaido/glb';
import { DevMenuComponent } from './dev-menu.component';

describe('Organic City paint preview', () => {
  it('switches paint on one parked rig and removes it on replacement and exit', () => {
    const scene = new THREE.Scene();
    const repaint = jasmine.createSpy('repaint');
    const createMesh = (car: Vehicle) => {
      car.mesh = new THREE.Group();
      car.body = new THREE.Group();
      car.mesh.add(car.body);
      scene.add(car.mesh);
      registerRepaint(car.body, repaint);
    };
    TestBed.configureTestingModule({ imports: [DevMenuComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: { devTools: true, devPaintPreviewSpot: () => ({ x: 3, y: 0.2, z: 8, angle: 0 }), roadRage: { level: () => 1 }, hour: 12 } },
      { provide: GraphicsService, useValue: { scene } },
      { provide: GameStateService, useValue: { clock: () => '12:00', isGameStarted: () => false } },
      { provide: VehicleFactoryService, useValue: { createMesh } },
      { provide: PoliceService, useValue: {} },
      { provide: TrafficService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(DevMenuComponent);
    const menu = fixture.componentInstance;
    Object.defineProperty(menu, 'street', { value: true });
    menu.tab.set('Pintura');
    menu.open.set(true);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const model = root.querySelector('select')!;
    const select = (id: string) => {
      model.value = id;
      model.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    expect(Array.from(model.options).map(option => option.value)).not.toContain('kanjo');
    select('pickup');
    const first = scene.children[0];
    expect(first.position.toArray()).toEqual([3, 0.2, 8]);
    const colors = root.querySelectorAll<HTMLButtonElement>('.paint-colors button');
    expect(colors.length).toBe(FIXED_COLORS.pickup!.length);
    colors[1].click();
    fixture.detectChanges();
    expect(repaint).toHaveBeenCalledWith(FIXED_COLORS.pickup![1]);
    expect(colors[1].getAttribute('aria-pressed')).toBe('true');
    expect(scene.children).toEqual([first]);
    menu.rotatePreview();
    expect(first.rotation.y).toBeCloseTo(Math.PI / 4);
    select('sedan');
    expect(scene.children.length).toBe(1);
    expect(first.parent).toBeNull();
    fixture.destroy();
    expect(scene.children.length).toBe(0);
  });
});

describe('Dev wanted level', () => {
  it('selects a starting level and closes the panel only when applied in game', () => {
    let playing = false;
    const loop = { devTools: true, devPoliceMode: 'solo', devInitialWanted: 0, devSetWanted: jasmine.createSpy(), roadRage: { level: () => 1 } };
    TestBed.configureTestingModule({ imports: [DevMenuComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: loop },
      { provide: GraphicsService, useValue: {} },
      { provide: VehicleFactoryService, useValue: {} },
      { provide: GameStateService, useValue: { clock: () => '12:00', isGameStarted: () => playing, heat: () => 2.7 } },
      { provide: PoliceService, useValue: {} },
      { provide: TrafficService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(DevMenuComponent);
    const menu = fixture.componentInstance;
    menu.tab.set('Trânsito');
    menu.open.set(true);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>('.wanted-levels button');
    const modes = root.querySelectorAll<HTMLButtonElement>('.police-modes button');
    expect(modes.length).toBe(3);
    expect(modes[0].getAttribute('aria-pressed')).toBe('true');
    for (const [i, id] of ['solo','solo-air','team'].entries()) {
      modes[i].click();
      fixture.detectChanges();
      expect(loop.devPoliceMode).toBe(id);
      expect(modes[i].getAttribute('aria-pressed')).toBe('true');
    }
    expect(loop.devSetWanted).not.toHaveBeenCalled();
    expect(buttons.length).toBe(6);
    buttons[5].click();
    expect(loop.devSetWanted).toHaveBeenCalledWith(5);
    expect(menu.open()).toBeTrue();
    playing = true;
    fixture.detectChanges();
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
    buttons[0].click();
    expect(loop.devSetWanted).toHaveBeenCalledWith(0);
    expect(menu.open()).toBeFalse();
  });
});

describe('Police telemetry controls', () => {
  it('downloads all units in one click without opening the optional overlay', () => {
    const telemetry = { enabled: true, live: [], hasFrames: true, download: jasmine.createSpy('download') };
    const loop = { devTools: true, roadRage: { level: () => 1 } };
    TestBed.configureTestingModule({ imports: [DevMenuComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: loop },
      { provide: GraphicsService, useValue: {} },
      { provide: VehicleFactoryService, useValue: {} },
      { provide: GameStateService, useValue: { clock: () => '12:00', isGameStarted: () => true, heat: () => 5 } },
      { provide: PoliceService, useValue: { telemetry } },
      { provide: TrafficService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(DevMenuComponent);
    fixture.componentInstance.tab.set('Trânsito');
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const click = (text: string) => Array.from(root.querySelectorAll('button')).find(b => b.textContent?.includes(text))!.click();
    expect(root.querySelector('app-dev-police')).toBeNull();
    click('Baixar tudo');
    expect(telemetry.download).toHaveBeenCalledTimes(1);
    expect(telemetry.enabled).toBeTrue();
    click('Painel das viaturas');
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(root.querySelector('app-dev-police')).toBeTruthy();
    fixture.destroy();
    loop.devTools = false;
    const production = TestBed.createComponent(DevMenuComponent);
    production.componentInstance.showPolice.set(true);
    production.detectChanges();
    expect(production.nativeElement.querySelector('app-dev-police')).toBeNull();
  });
});

describe('Developer lighting controls', () => {
  it('compares all modes in place and retains the selection across tabs and reopening', () => {
    const loop = { devTools: true, hour: 9, setHour: jasmine.createSpy() };
    TestBed.configureTestingModule({ imports: [DevMenuComponent], providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: GameLoopService, useValue: loop },
      { provide: GraphicsService, useValue: {} },
      { provide: VehicleFactoryService, useValue: {} },
      { provide: GameStateService, useValue: { clock: () => '09:00', isGameStarted: () => false } },
      { provide: PoliceService, useValue: {} },
      { provide: TrafficService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(DevMenuComponent);
    const menu = fixture.componentInstance;
    const original = menu.shadowMode();
    const root: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    const click = (selector: string, index = 0) => {
      root.querySelectorAll<HTMLButtonElement>(selector)[index].click();
      fixture.detectChanges();
    };
    try {
      click('.dev-open-btn');
      expect(root.querySelector('select')).toBeNull();
      expect(root.querySelector('.visual-styles [aria-pressed=true]')?.textContent).toBe('Anime');
      expect(root.querySelector('.shadows [aria-pressed=true]')?.textContent).toContain('Dinâmica · padrão');
      expect(menu.pixelArt()).toBeFalse();
      expect(root.querySelector('.art')).toBeNull();
      click('.visual-styles button', 1);
      expect(menu.pixelArt()).toBeTrue();
      expect(menu.pixelSettings()).toEqual({ general: 100, asphalt: 100, foliage: 100 });
      click('.art .grid button', 1);
      expect(menu.pixelSettings()).toEqual({ general: 100, asphalt: 85, foliage: 65 });
      expect(menu.atmosphere()).toEqual({ twilight: 0, ridges: 0 });
      click('.atmosphere summary');
      click('.atmosphere .grid button', 1);
      expect(menu.atmosphere()).toEqual(menu.atmosphereRefined);
      expect(menu.pixelSettings()).toEqual(menu.refined);
      const sliders = root.querySelectorAll<HTMLInputElement>('.atmosphere input');
      expect(sliders.length).toBe(2);
      sliders[0].value = '32';
      sliders[0].dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(menu.atmosphereName()).toBe('Personalizada');
      expect(menu.atmosphere().ridges).toBe(menu.atmosphereRefined.ridges);
      click('.visual-styles button', 2);
      expect(menu.visualStyle()).toBe('anime');
      expect(menu.pixelArt()).toBeFalse();
      expect(root.querySelectorAll('.visual-styles [aria-pressed=true]').length).toBe(1);
      expect(root.querySelector('.art')).toBeNull();
      expect(root.querySelector('.atmosphere')).toBeNull();
      click('.visual-styles button', 1);
      expect(menu.pixelSettings()).toEqual(menu.refined);
      expect(menu.atmosphere().twilight).toBe(32);
      const asphalt = root.querySelectorAll<HTMLInputElement>('.art input')[1];
      asphalt.value = '43';
      asphalt.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(menu.pixelSettings().asphalt).toBe(43);
      expect(root.querySelector('.art [aria-pressed=true]')).toBeNull();
      click('.art .restore');
      expect(menu.pixelSettings()).toEqual(menu.original);
      expect(asphalt.value).toBe('100');
      expect(menu.atmosphere().twilight).toBe(32);
      click('.atmosphere .restore');
      expect(menu.atmosphere()).toEqual(menu.atmosphereOriginal);
      expect(menu.pixelSettings()).toEqual(menu.original);
      expect(menu.pixelArt()).toBeTrue();
      for (const [i, choice] of menu.shadows.entries()) {
        click('.shadows button', i);
        expect(menu.shadowMode()).toBe(choice.id);
        expect(root.querySelectorAll('.shadows [aria-pressed=true]').length).toBe(1);
      }
      click('.presets button', 3);
      expect(loop.setHour).toHaveBeenCalledWith(15);
      click('nav button', 2);
      expect(root.querySelector('.grid')?.textContent).toContain('SP-123 · km 34,5');
      expect(root.querySelectorAll('.grid button').length).toBe(20);
      click('nav button');
      click('.icon');
      expect(root.querySelector('.dev-panel.left')).not.toBeNull();
      root.querySelector('.shadows button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(menu.open()).toBeFalse();
      click('.dev-open-btn');
      expect(root.querySelector('.visual-styles [aria-pressed=true]')?.textContent).toBe('Pixel Art 3D');
      click('.visual-styles button');
      expect(menu.visualStyle()).toBe('natural');
      expect(menu.pixelArt()).toBeFalse();
      expect(root.querySelector('.shadows [aria-pressed=true]')?.textContent).toContain('Dinâmica');
    } finally {
      menu.setShadowMode(original);
      menu.atmosphere.set(menu.atmosphereOriginal);
    }
  });
});
