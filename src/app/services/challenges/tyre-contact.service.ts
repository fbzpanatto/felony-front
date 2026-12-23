import { Injectable } from '@angular/core';
import { sliding } from '../../models/drift-wheelspin';
import { FlightService } from '../flight.service';
import { TerrainService } from '../terrain.service';
import { TyreEffectsService } from '../tyre-effects.service';
import { SuspensionService } from '../suspension.service';
import { StreetTyres } from '../game/street-tyres';
import type { TyreContact } from './tyre-contact';
import type { DriftRun } from './drift-run';
import { TyrePhysics } from './tyre-physics';
import type { Ground } from './tyre-grip';

@Injectable({ providedIn: 'root' })
export class TyreContactService extends TyrePhysics {
  readonly street: StreetTyres;

  constructor(suspension: SuspensionService = new SuspensionService(), terrain: TerrainService = new TerrainService(),
    flight: FlightService = new FlightService(), readonly effects: TyreEffectsService = new TyreEffectsService()) {
    super(suspension, terrain, flight);
    this.street = new StreetTyres(this);
  }

  surface(finish: Ground, height: number) {
    return this.terrain.effects(finish, height);
  }

  skid(run: DriftRun): boolean {
    return !run.flight.airborne && this.skidOn(sliding(run.car), this.forces(run));
  }

  skidOn(slides: boolean, contact?: TyreContact): boolean {
    if (!slides) return false;
    return !contact || contact.wheels.some(w => Number.isFinite(w.point.x) && !this.terrain.material(w.point.finish).loose);
  }
}
