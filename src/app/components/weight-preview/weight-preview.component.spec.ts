import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CONFIG } from '../../models/constants';
import { GarageService } from '../../services/garage.service';
import { PART_BY_ID } from '../../services/garage/parts-catalog';
import { WeightPreviewComponent } from './weight-preview.component';

describe('Weight preview', () => {
  it('shows gains for PF, losses for heavier parts and hides unchanged weight', () => {
    const car = CONFIG.VEHICLES.bavarian;
    const change = (factor: number) => ({
      ...car, mass: car.mass * factor, accel: car.accel / factor, brake: car.brake / factor,
    });
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(), { provide: GarageService, useValue: {
      getPreviewSpec: () => change(0.98),
      getModifiedVehicleSpec: (_id: string, part?: { id: string }) => part?.id === 'chassis-cage' ? change(1.02) : car,
    } }] });
    const fixture = TestBed.createComponent(WeightPreviewComponent);
    fixture.componentRef.setInput('carId', 'test');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Aceleração');
    expect(root.textContent).toContain('Frenagem');
    expect(root.textContent).toContain('0–100');
    expect(root.querySelectorAll('.loss').length).toBe(0);
    fixture.componentRef.setInput('part', PART_BY_ID.get('chassis-cage'));
    fixture.detectChanges();
    expect(root.querySelectorAll('.loss').length).toBe(3);
    fixture.componentRef.setInput('part', PART_BY_ID.get('engine-forged'));
    fixture.detectChanges();
    expect(root.textContent?.trim()).toBe('');
  });
});
