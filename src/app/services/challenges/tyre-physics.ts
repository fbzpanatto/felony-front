import type { Vehicle } from '../../models/vehicle';
import type { DriftRun, RunRoute } from './drift-run';

type Run = Pick<DriftRun, 'contact' | 'rally' | 'flight' | 'ticks'>;

export class TyrePhysics {
  mount(route: RunRoute, car: Vehicle) {
    const rally = route.createRallyContact?.(car);
    return { rally, contact: rally ? undefined : route.createContact?.(car) };
  }

  step(run: Run, dt: number, gravelScale?: number): void {
    if (run.rally) run.rally.step(dt, run.ticks, !!run.flight?.airborne, gravelScale);
    else run.contact?.step(dt);
  }

  forces(run: Run) {
    if (run.flight?.airborne) return undefined;
    return run.contact ?? run.rally?.forces;
  }

  offroad(run: Run, scale?: number) {
    if (run.flight?.airborne) return 0;
    return run.rally ? (scale ?? 0) * run.rally.forces.gravel : scale;
  }
}
