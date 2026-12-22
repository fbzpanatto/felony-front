import { headlessSuspension, type SuspensionPhysics } from '../suspension-physics';
import type { Vehicle } from '../../models/vehicle';
import type { DriftRun, RunRoute } from './drift-run';

type Run = Pick<DriftRun, 'contact' | 'rally' | 'flight' | 'ticks'>;

export class TyrePhysics {
  constructor(readonly suspension: SuspensionPhysics = headlessSuspension) {}

  mount(route: RunRoute, car: Vehicle) {
    const rally = route.createRallyContact?.(car, this.suspension);
    return { rally, contact: rally ? undefined : route.createContact?.(car, this.suspension) };
  }

  step(run: Run, dt: number, gravelScale?: number): void {
    if (run.rally) run.rally.step(dt, run.ticks, !!run.flight?.airborne, gravelScale);
    else run.contact?.step(dt);
  }

  forces(run: Run) {
    return run.contact ?? run.rally?.forces;
  }

  offroad(run: Run, scale?: number) {
    if (run.flight?.airborne) return 0;
    if (run.rally) return (scale ?? 0) * run.rally.forces.gravel;
    return run.contact ? 0 : scale;
  }
}
