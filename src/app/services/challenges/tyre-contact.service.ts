import { Injectable } from '@angular/core';
import type { DriftRun } from './drift-run';
import { TyrePhysics } from './tyre-physics';
import { tyreSurface, type Ground } from './tyre-grip';

@Injectable({ providedIn: 'root' })
export class TyreContactService extends TyrePhysics {
  surface(finish: Ground, height: number) {
    return { y: height, grass: tyreSurface(finish).loose };
  }

  skid(run: DriftRun): boolean {
    if (!run.car.drifting || run.flight?.airborne) return false;
    const contact = this.forces(run);
    return !contact || contact.wheels.some(w => Number.isFinite(w.point.x) && !tyreSurface(w.point.finish).loose);
  }
}
