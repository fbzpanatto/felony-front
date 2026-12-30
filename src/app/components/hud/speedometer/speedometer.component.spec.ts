import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Vehicle } from '../../../models/vehicle';
import { Powertrain } from '../../../services/powertrain-physics';
import { dashInView, dashReadings, PowertrainService } from '../../../services/powertrain.service';
import { SpeedometerComponent } from './speedometer.component';

describe('Speedometer', () => {
  it('uses the selected speed unit without telemetry and engine RPM while driving', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SpeedometerComponent);
    const dial = fixture.componentInstance;
    fixture.componentRef.setInput('gear', 'D');
    fixture.componentRef.setInput('unit', 'km/h');
    fixture.componentRef.setInput('speed', 150);
    expect(dial.needleAngle()).toBe(0);
    fixture.componentRef.setInput('unit', 'mph');
    expect(dial.needleAngle()).toBe(58.5);
    fixture.componentRef.setInput('speed', 250);
    expect(dial.needleAngle()).toBe(117);
    dial.engine.show(new Powertrain().mount(new Vehicle('player', 'sedan', 0)));
    const maxRpm = Math.ceil(dial.engine.redline() / 1000) * 1000;
    expect(dial.level()).toBeCloseTo(dial.engine.rpm() / maxRpm);
    expect(dial.warningStart()).toBeCloseTo(.9 * dial.engine.redline() / maxRpm);
    fixture.componentRef.setInput('gear', 'PÉ');
    expect(dial.showRpm()).toBeFalse();
    expect(dial.needleAngle()).toBe(117);
  });

  it('keeps the current gear on the dial through nitro and hides it on foot', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SpeedometerComponent);
    const engine = TestBed.inject(PowertrainService);
    const car = new Vehicle('player', 'sedan', 0);
    const powertrain = new Powertrain();
    for (const [key, value] of Object.entries({
      speed: 0, unit: 'km/h', odometer: '0 m', boost: 100, exhausted: false, integrity: 100,
      integrityColor: '#fff', critical: false, limiter: false, wrongWay: false, overLimit: false,
    })) fixture.componentRef.setInput(key, value);
    function read(mode: string): string {
      fixture.componentRef.setInput('gear', mode);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('#hud-gear').textContent;
    }
    engine.show(powertrain.mount(car));
    expect(read('D')).toBe('1');
    car.speed = 11;
    powertrain.step(0.1, car, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    engine.show(powertrain.mount(car));
    expect(read('D')).toBe('2');
    expect(read('N2O')).toBe('2');
    expect(read('PÉ')).toBe('PÉ');
    expect(fixture.nativeElement.querySelector('.engine-life')).toBeNull();
    engine.life.set(.4);
    read('D');
    expect(fixture.nativeElement.querySelector('.engine-life').textContent).toContain('MOTOR40%');
    engine.life.set(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.alerts').textContent).toContain('MOTOR QUEBRADO');
    engine.life.set(undefined);
    car.speed = -2;
    powertrain.step(0.1, car, { throttle: 0, brake: 1, steer: 0, handbrake: false });
    engine.show(powertrain.mount(car));
    expect(read('D')).toBe('R');
  });

  it('hands its readings to the dash of the car and leaves only the alerts while that dash is in view', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SpeedometerComponent), shown = (part: string) => getComputedStyle(fixture.nativeElement.querySelector(part)).display !== 'none';
    for (const [key, value] of Object.entries({
      speed: 90, unit: 'mph', gear: 'D', odometer: '3 km', boost: 40, exhausted: true, integrity: 20,
      integrityColor: '#fff', critical: true, limiter: false, wrongWay: false, overLimit: true,
    })) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    expect(dashReadings).toEqual({ health: 0.2, nitro: 0.4, spent: true, over: true, mph: true });
    expect(shown('.readout')).toBeTrue();
    dashInView.set(true);
    fixture.detectChanges();
    for (const part of ['.dial', '.readout', '.odometer', '.aux-meters']) expect(shown(part)).withContext(part).toBeFalse();
    expect(shown('.health-alert')).toBeTrue();
    dashInView.set(false);
    Object.assign(dashReadings, { health: 1, nitro: 1, spent: false, over: false, mph: false });
  });
});
