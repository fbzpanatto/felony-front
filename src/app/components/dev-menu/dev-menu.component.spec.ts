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
      { provide: GameStateService, useValue: { clock: () => '12:00' } },
      { provide: VehicleFactoryService, useValue: { createMesh } },
      { provide: PoliceService, useValue: {} },
      { provide: TrafficService, useValue: {} },
    ] });
    const fixture = TestBed.createComponent(DevMenuComponent);
    const menu = fixture.componentInstance;
    Object.defineProperty(menu, 'street', { value: true });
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
