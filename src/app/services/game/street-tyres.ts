import { wrapAngle } from '../../models/utils';
import { updatePitch, updateRoll } from '../../models/vehicle-suspension';
import type { Vehicle } from '../../models/vehicle';
import type { CityService } from '../city.service';
import { headlessSuspension, type SuspensionPhysics } from '../suspension-physics';
import { TyreContact } from '../challenges/tyre-contact';
import { Ground } from '../challenges/tyre-grip';
import { TOP_LIFT } from '../city/street-overpass';
import { gutterHeight } from '../graphics/gutter-height';
import { streetOverpassY } from './street-overpass-support';
import { onRampApron, streetDeckY, viaductSurfaceY } from './vehicle-support';

type City = Partial<Pick<CityService, 'wheelSurface' | 'isOnRoad'>>;
const finishes = { asphalt: Ground.Asphalt, paving: Ground.Paved, grass: Ground.Grass };

export function streetSurface(city: City, car: Vehicle, x: number, z: number) {
  if (car.deckLevel === 1) return { height: streetOverpassY(x,z) + TOP_LIFT, finish: Ground.Asphalt };
  if (car.onViaduct) return { height: viaductSurfaceY(car,x,z) + .08, finish: Ground.Asphalt };
  const surface = city.wheelSurface?.(x,z);
  if (!surface) return { height: car.roadY, finish: city.isOnRoad?.(x,z) === false ? Ground.Grass : Ground.Asphalt };
  const finish = finishes[surface.finish];
  if (surface.absoluteY) {
    const height = gutterHeight(surface.y, x, z, car.gutterProbe);
    return { height, relief: car.onPlaceRoad, support: height - surface.y, finish: height < surface.y ? Ground.Asphalt : finish };
  }
  const height = streetDeckY(x,z) + (car.onPlaceRoad ? 0 : surface.y);
  const ramp = finish !== Ground.Asphalt && onRampApron(x,z);
  return { height, support: ramp || car.onPlaceRoad ? 0 : surface.y, finish: ramp ? Ground.Asphalt : finish };
}

export class StreetTyres {
  private sets = new WeakMap<Vehicle, { road: TyreContact; offroad: 0 }>();

  constructor(private readonly suspension: SuspensionPhysics = headlessSuspension) {}

  step(city: City, car: Vehicle, dt: number) {
    if (car.trailer) this.contact(city, car.trailer, dt);
    return this.contact(city, car, dt);
  }

  follow(city: City, car: Vehicle, dt: number, speed = car.speed, angle = car.angle): void {
    if (!(dt > 0)) return;
    this.step(city, car, dt);
    updatePitch(car, (car.speed - speed) / dt, 0);
    updateRoll(car, wrapAngle(car.angle - angle) / dt, car.spec.cls === 'bike', dt);
  }

  private contact(city: City, car: Vehicle, dt: number) {
    let adapter = this.sets.get(car);
    if (!adapter) {
      const road = new TyreContact(car, (x,z) => streetSurface(city,car,x,z), { slope: false, suspension: this.suspension });
      adapter = { road, offroad: 0 };
      this.sets.set(car, adapter);
    }
    adapter.road.step(dt);
    return adapter;
  }

  forget(car: Vehicle): void {
    if (car.trailer) this.forget(car.trailer);
    if (!this.sets.delete(car) || !car.suspension) return;
    car.suspension.reset();
    car.suspension.contactDriven = false;
  }

  reset(): void {
    this.sets = new WeakMap();
  }
}
