import { CONFIG } from '../../models/constants';
import { FlightPhysics } from '../flight-physics';
import { defaultTerrain, type TerrainPhysics } from '../terrain-physics';
import { TyreContact, type TyreSample } from './tyre-contact';
import { headlessSuspension, type SuspensionPhysics } from '../suspension-physics';
import type { Vehicle } from '../../models/vehicle';
import type { DriftRun, RunRoute } from './drift-run';

type Run = Pick<DriftRun, 'contact' | 'rally' | 'flight' | 'ticks'>;

export class TyrePhysics {
  constructor(readonly suspension: SuspensionPhysics = headlessSuspension,
    readonly terrain: TerrainPhysics = defaultTerrain, readonly flight = new FlightPhysics()) {}

  contact(car: Vehicle, sample: TyreSample, slope = false): TyreContact {
    return new TyreContact(car, sample, { slope, suspension: this.suspension, terrain: this.terrain });
  }

  sample(contact: TyreContact, dt: number, airborne: boolean, gravelScale = CONFIG.OFFROAD_GRAVEL): void {
    if (airborne) contact.lift(dt);
    else contact.step(dt, gravelScale);
  }

  mount(route: RunRoute, car: Vehicle) {
    const rally = route.createRallyContact?.(car, this);
    return { rally, contact: rally ? undefined : route.createContact?.(car, this) };
  }

  step(run: Run, dt: number, gravelScale?: number): void {
    if (run.rally) run.rally.step(dt, run.ticks, run.flight.airborne, gravelScale);
    else if (run.contact) this.sample(run.contact, dt, run.flight.airborne, gravelScale);
  }

  forces(run: Run) {
    return run.contact ?? run.rally?.forces;
  }

  offroad(run: Run, scale?: number) {
    if (run.flight.airborne) return 0;
    const contact = this.forces(run);
    return contact ? (scale ?? CONFIG.OFFROAD_GRAVEL) * contact.gravel : scale;
  }
}
