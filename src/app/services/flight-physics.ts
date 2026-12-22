import type { Vehicle } from '../models/vehicle';
import type { TyreContact } from './challenges/tyre-contact';
import { JumpFlight, type FlightBody } from './challenges/jump-flight';

export class FlightPhysics {
  create(): JumpFlight { return new JumpFlight(); }

  settle(car: Vehicle, dt: number, flight: JumpFlight, contact?: TyreContact, body: FlightBody = car): void {
    const airborne = flight.airborne;
    flight.settle(body, dt, car.suspension?.wheels[0]?.setup.droop);
    if (!airborne && flight.airborne) contact?.lift();
    if (flight.landing) car.suspension?.touchDown(flight.landing);
  }
}
