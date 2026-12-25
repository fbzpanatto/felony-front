import { CONFIG } from '../../src/app/models/constants';
import type { VehicleType } from '../../src/app/models/types';
import type { ApiVehicleSpec } from '../../src/app/services/api/api.types';
import type { BoardTrack, DriftBody } from '../../src/app/services/api/drift-api.service';
import { factorySpec, vehicleSpec } from '../../src/app/services/api/vehicle-spec';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { driftBuild } from '../../src/app/services/challenges/drift-build';
import { DriftRun, type RunRoute } from '../../src/app/services/challenges/drift-run';
import type { RunSurface } from '../../src/app/services/challenges/mountain/mountain-tracks';

/** The run the player drove, from the server's own catalog. Undefined for a car the mode does not admit. */
export function replayRun(route: RunRoute, cars: readonly { id: VehicleType }[], body: DriftBody<BoardTrack>,
  vehicle: ApiVehicleSpec, surface?: RunSurface): DriftRun | undefined {
  const type = cars.find(car => car.id === body.carId)?.id;
  if (!type || vehicle.type !== type) return undefined;
  const base = factorySpec(type, vehicleSpec(vehicle));
  Object.assign(CONFIG.VEHICLES, { [type]: base });
  const throttle = { linearity: 0, saturation: 100, manual: body.throttle.manual };
  return new DriftRun(route, type, challengeVehicleSpec(base, driftBuild(type, body.levels)), throttle, undefined, surface);
}
