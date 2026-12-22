import { Injectable } from '@angular/core';
import { SuspensionService } from '../suspension.service';
import { StreetTyres } from '../game/street-tyres';
import type { TyreContact } from './tyre-contact';
import type { DriftRun } from './drift-run';
import { TyrePhysics } from './tyre-physics';
import { tyreSurface, type Ground } from './tyre-grip';

@Injectable({ providedIn: 'root' })
export class TyreContactService extends TyrePhysics {
  readonly street: StreetTyres;

  constructor(suspension: SuspensionService = new SuspensionService()) {
    super(suspension);
    this.street = new StreetTyres(suspension);
  }

  surface(finish: Ground, height: number) {
    return { y: height, grass: tyreSurface(finish).loose };
  }

  skid(run: DriftRun): boolean {
    return !run.flight?.airborne && this.skidOn(run.car.drifting, this.forces(run));
  }

  skidOn(drifting: boolean, contact?: TyreContact): boolean {
    if (!drifting) return false;
    return !contact || contact.wheels.some(w => Number.isFinite(w.point.x) && !tyreSurface(w.point.finish).loose);
  }
}
