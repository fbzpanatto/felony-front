import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { hasProceduralAudio, vehicleAudio } from '../../../../public/pvae/vehicle-audio.js';
import { VEHICLE_SPECS } from '../../models/constants';
import { applyPartMods } from '../../models/part';
import { Vehicle } from '../../models/vehicle';
import { factorySpec } from '../api/vehicle-spec';
import { AudioService } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { PART_BY_ID } from '../garage/parts-catalog';
import { aplicarPontosPf, emptyUpgradeLevels } from '../garage/stored-vehicle';
import { Powertrain } from '../powertrain-physics';
import { PowertrainService } from '../powertrain.service';
import { VirtualTransmission } from './virtual-transmission';

describe('Player engine tuning', () => {
  it('tracks the active spec through PF, short and long gearing, combined upgrades and removal', () => {
    TestBed.configureTestingModule({
      providers: [provideExperimentalZonelessChangeDetection(), { provide: GameStateService, useValue: { isPaused: () => false } }],
    });
    const audio = TestBed.inject(AudioService);
    const instruments = TestBed.inject(PowertrainService);
    audio.soundEnabled.set(false);
    const controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    for (const type of Object.keys(vehicleAudio).filter(hasProceduralAudio)) {
      const car = new Vehicle('player', type, 0);
      const stock = factorySpec(type, VEHICLE_SPECS[type]);
      const profile = vehicleAudio[type].transmission;
      let powertrain = new Powertrain();
      for (const [pf, part] of [[30, ''], [0, 'gearbox-short'], [0, 'gearbox-long'], [90, 'turbo-race'], [0, '']] as const) {
        const spec = { ...stock };
        aplicarPontosPf(spec, { ...emptyUpgradeLevels(), maxSpeed: pf, accel: pf }, type);
        if (part) applyPartMods(spec, [PART_BY_ID.get(part)!.mods]);
        car.spec = spec;
        const reference = new VirtualTransmission(profile);
        powertrain = new Powertrain();
        car.speed = 0;
        let error = 0;
        for (let frame = 0; frame <= 360; frame++) {
          const fraction = frame / 360;
          car.speed = spec.maxSpeed * fraction;
          powertrain.step(1 / 60, car, controls);
          const sample = audio.vehicleTelemetry(car, powertrain, frame / 60)!;
          reference.update(stock.maxSpeed * fraction, 1, 1, false, 1 / 60);
          if (instruments.gear() !== (reference.gear ?? -1) + 1) fail(type + ' gear mismatch at frame ' + frame);
          error = Math.max(error, Math.abs(reference.rpm - sample.rpm),
            Math.abs(instruments.rpm() - Math.round(sample.rpm)));
        }
        expect(instruments.redline()).toBe(profile.redlineRpm);
        expect(error).withContext(type + ' ' + pf + ' ' + part).toBeLessThan(0.001);
      }
      car.speed = -2;
      powertrain.step(1 / 60, car, { ...controls, throttle: 0, brake: 1 });
      audio.vehicleTelemetry(car, powertrain, 6.1);
      expect(instruments.gear()).toBe(-1);
      car.alive = false;
      expect(audio.vehicleTelemetry(car, powertrain, 7)).toBeUndefined();
      expect(instruments.gear()).toBeNull();
      expect(instruments.rpm()).toBe(0);
      expect(instruments.redline()).toBe(0);
    }
  });
});
