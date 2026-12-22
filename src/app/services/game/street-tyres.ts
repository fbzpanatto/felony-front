import { wrapAngle } from '../../models/utils';
import { updatePitch, updateRoll } from '../../models/vehicle-suspension';
import type { Vehicle } from '../../models/vehicle';
import type { CityService } from '../city.service';
import { CONFIG } from '../../models/constants';
import { TyrePhysics } from '../challenges/tyre-physics';
import type { JumpFlight } from '../challenges/jump-flight';
import { defaultTerrain } from '../terrain-physics';
import type { TyreContact } from '../challenges/tyre-contact';
import { Ground } from '../challenges/tyre-grip';
import { TOP_LIFT } from '../city/street-overpass';
import { streetOverpassY } from './street-overpass-support';
import { onRampApron, streetDeckY, viaductSurfaceY } from './vehicle-support';

type City = Partial<Pick<CityService, 'wheelSurface' | 'isOnRoad'>>;
interface StreetContact {
  readonly road: TyreContact;
  readonly flight: JumpFlight;
  offroad: number;
}

function upperDeck(car: Vehicle, x: number, z: number): number | undefined {
  if (car.deckLevel === 1) return streetOverpassY(x,z) + TOP_LIFT;
  return car.onViaduct ? viaductSurfaceY(car,x,z) + .08 : undefined;
}

export function streetSurface(city: City, car: Vehicle, x: number, z: number, terrain = defaultTerrain) {
  const deck = upperDeck(car,x,z);
  if (deck !== undefined) return { height: deck, finish: Ground.Asphalt };
  const surface = city.wheelSurface?.(x,z,car.roadY);
  if (!surface) return { height: car.roadY, finish: city.isOnRoad?.(x,z) === false ? Ground.Grass : Ground.Asphalt };
  const finish = terrain.ground(surface.finish);
  if (surface.absoluteY) return terrain.pavement(surface.y, finish, x, z, car.gutterProbe, car.onPlaceRoad);
  const height = streetDeckY(x,z) + (car.onPlaceRoad ? 0 : surface.y);
  const ramp = finish !== Ground.Asphalt && onRampApron(x,z);
  return { height, support: ramp || car.onPlaceRoad ? 0 : surface.y, finish: ramp ? Ground.Asphalt : finish };
}

export class StreetTyres {
  private sets = new WeakMap<Vehicle, StreetContact>();

  constructor(private readonly physics = new TyrePhysics()) {}

  step(city: City, car: Vehicle, dt: number) {
    const terrain = this.contact(city, car, dt);
    if (car.trailer) this.contact(city, car.trailer, dt);
    return terrain;
  }

  settle(car: Vehicle, dt: number): void {
    const state = this.sets.get(car);
    if (!state) return;
    const { flight, road } = state;
    this.physics.flight.settle(car, dt, flight, road);
  }

  trailerHeight(car: Vehicle, x: number, z: number, dt: number, ground: number | null): number {
    const y = upperDeck(car,x,z) ?? ground ?? streetDeckY(x,z);
    const state = this.sets.get(car);
    if (!state) return y;
    const axle = { roadY: y, roadGrade: car.roadGrade, speed: car.speed, pos: car.pos };
    this.physics.flight.settle(car,dt,state.flight,state.road,axle);
    return axle.roadY;
  }

  follow(city: City, car: Vehicle, dt: number, speed = car.speed, angle = car.angle): void {
    if (!(dt > 0)) return;
    this.step(city, car, dt);
    this.transfer(car,dt,speed,angle);
  }

  transfer(car: Vehicle, dt: number, speed: number, angle: number): void {
    if (car.suspension?.inFlight || !(dt > 0)) return;
    updatePitch(car, (car.speed - speed) / dt, 0);
    updateRoll(car, wrapAngle(car.angle - angle) / dt, car.spec.cls === 'bike', dt);
  }

  private contact(city: City, car: Vehicle, dt: number) {
    let adapter = this.sets.get(car);
    if (!adapter) {
      const road = this.physics.contact(car, (x,z) => streetSurface(city,car,x,z,this.physics.terrain));
      adapter = { road, flight: this.physics.flight.create(), offroad: 0 };
      this.sets.set(car, adapter);
    }
    this.physics.sample(adapter.road, dt, adapter.flight.airborne);
    adapter.offroad = CONFIG.OFFROAD_GRAVEL * adapter.road.gravel;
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
