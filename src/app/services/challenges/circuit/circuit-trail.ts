import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { TyreContact } from '../tyre-contact';
import { Ground, tyreSurface } from '../tyre-grip';
import type { CircuitSpray } from './circuit-spray';

function tread(contact: TyreContact) {
  return contact.wheels.map((wheel, i) => ({
    wheel, side: Math.sign(wheel.x), soil: false, intensity: 0,
    phase: i * 2.39, travel: 0, bounce: 0, active: false,
  }));
}

export class CircuitTrail {
  readonly tyres: ReturnType<typeof tread>;
  heave = 0;
  pitch = 0;
  roll = 0;
  speed = 0;

  constructor(private readonly contact: TyreContact, readonly spray: CircuitSpray,
    private readonly pavement?: { height(x: number, z: number): number }) {
    this.tyres = tread(contact);
  }

  step(car: Vehicle, dt: number, density: number, airborne = false): void {
    const { tyres, contact, spray } = this;
    const speed = this.speed = car.groundSpeed();
    const power = clamp((speed - .55) / 23, 0, 1);
    const slip = clamp(Math.abs(car.lateral) / 8, 0, 1);
    this.heave = contact.heave;
    this.pitch = contact.pitch;
    this.roll = contact.roll;
    spray.advance(dt);
    for (const t of tyres) {
      const w = t.wheel;
      const { x, z, height, finish } = w.point;
      const loose = power > 0 && !airborne && Number.isFinite(x) && tyreSurface(finish).loose;
      const soil = finish === Ground.Soil || finish === Ground.Gravel;
      const entry = loose && (!t.active || t.soil !== soil);
      t.active = loose;
      t.soil = soil;
      t.intensity = 0;
      if (loose) {
        t.phase += dt * Math.min(99, speed * (soil ? 4.9 : 3.6));
        const rough = Math.sin(t.phase) + .55 * Math.sin(t.phase * .57 + w.z) + .32 * Math.sin(t.phase * 1.51);
        const strength = Math.min(1, Math.sqrt(power) * (1 + .35 * slip));
        t.intensity = strength * (.78 + .12 * rough);
        t.bounce = strength * ((soil ? .014 : .01) * rough + (entry ? .022 : 0));
        t.travel += speed * dt * density * (1 + slip * .6);
        if (entry || t.travel >= .74) {
          t.travel %= .74;
          const side = t.side * Math.sign(car.speed);
          spray.emit(x, this.pavement?.height(x, z) ?? height, z, car.vel.x, car.vel.y, side, soil, strength);
        }
      } else {
        t.travel = 0;
        t.bounce = airborne ? 0 : t.bounce * Math.exp(-34 * dt);
      }
      this.heave += t.bounce / tyres.length;
      this.pitch -= t.bounce * w.grade;
      this.roll += t.bounce * w.bank;
    }
  }
}
