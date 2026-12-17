import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EngineInstruments } from '../../../services/audio/engine-instruments';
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
    dial.engine.update({
      id: 'sedan', vehicle: 'sedan', speed: 0, throttle: 0, brake: 0, braking: false,
      simulationSeconds: 0, forwardSpeedScale: 1, rpm: 0, load: 0,
    });
    const maxRpm = Math.ceil(dial.engine.redline() / 1000) * 1000;
    expect(dial.level()).toBeCloseTo(dial.engine.rpm() / maxRpm);
    expect(dial.warningStart()).toBeCloseTo(.9 * dial.engine.redline() / maxRpm);
    fixture.componentRef.setInput('gear', 'PÉ');
    expect(dial.showRpm()).toBeFalse();
    expect(dial.needleAngle()).toBe(117);
  });

  it('shows the current gear in drive and restores it after special modes', () => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(SpeedometerComponent);
    const engine = TestBed.inject(EngineInstruments);
    const sample = {
      id: 'sedan', vehicle: 'sedan' as const, speed: 0, throttle: 1, brake: 0, braking: false,
      simulationSeconds: 0, forwardSpeedScale: 1, rpm: 0, load: 0,
    };
    for (const [key, value] of Object.entries({
      speed: 0, unit: 'km/h', odometer: '0 m', boost: 100, exhausted: false, integrity: 100,
      integrityColor: '#fff', critical: false, limiter: false, wrongWay: false, overLimit: false,
    })) fixture.componentRef.setInput(key, value);
    function read(mode: string): string {
      fixture.componentRef.setInput('gear', mode);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('#hud-gear').textContent;
    }
    engine.update(sample);
    expect(read('D')).toBe('1');
    sample.speed = 11;
    sample.simulationSeconds = 0.1;
    engine.update(sample);
    expect(read('D')).toBe('2');
    for (const mode of ['DRIFT', 'N2O', 'R', 'LIM', 'PÉ']) expect(read(mode)).toBe(mode);
    expect(read('D')).toBe('2');
  });
});
