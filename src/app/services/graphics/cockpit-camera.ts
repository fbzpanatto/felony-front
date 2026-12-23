import { MathUtils, Mesh, Object3D } from 'three';
import { CONFIG } from '../../models/constants';
import { angleDamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { engineDial } from '../powertrain.service';
import { cabinView, SHELL_ORDER, type Cabin } from '../vehicles/cockpit/cabin-kit';
import { cabinOf } from '../vehicles/cockpit/cabins';
import { dialAngle } from '../vehicles/cockpit/dials';
import { sceneInk } from './anime-light';
import { HoodCamera, HoodCar } from './hood-camera';

export type CockpitCar = HoodCar & Partial<Pick<Vehicle, 'type' | 'steer'>>;

const DOWN = 0.05;
/** Steering wheel turn for each radian at the road wheels. */
const RATIO = 4.2;
/** The cameras only draw layer 0. Hiding the glass by layer leaves the car's shadow hull as it was. */
const GLASS_LAYER = 1;

/** The hood view, which can move to the driver's seat in cars that have an interior. */
export class CockpitCamera extends HoodCamera {
  private seated = false;
  private cabin?: Cabin;
  private glass?: Object3D;
  private shell: Object3D[] = [];

  get inside(): boolean {
    return !!this.cabin;
  }

  sit(inside: boolean): void {
    if (this.seated === inside) return;
    this.seated = inside;
    this.leave();
    this.settle();
  }

  leave(): void {
    this.cabin?.root.removeFromParent();
    this.glass?.layers.set(0);
    for (const part of this.shell) part.renderOrder = 0;
    this.shell = [];
    this.cabin = this.glass = undefined;
  }

  override follow(car: CockpitCar, vx: number, vz: number, dt: number, nitro: boolean): void {
    super.follow(car, vx, vz, dt, nitro);
    const cabin = this.seated ? this.enter(car) : undefined;
    if (!cabin) return;
    cabin.root.updateWorldMatrix(true, false);
    this.position.copy(cabin.eye).applyMatrix4(cabin.root.matrixWorld);
    this.rotation.x -= DOWN;
    this.updateMatrixWorld();
    cabinView.value.copy(cabin.root.matrixWorld).invert().multiply(this.matrixWorld);

    cabin.wheel.rotation.z = angleDamp(cabin.wheel.rotation.z, (car.steer ?? 0) * RATIO, 14, dt);
    cabin.speedNeedle.rotation.z = dialAngle(Math.hypot(vx, vz) * CONFIG.MS_TO_KMH, cabin.speedMax);
    cabin.revNeedle.rotation.z = dialAngle(engineDial.rpm, cabin.revMax);
    const night = sceneInk.inkNight.value;
    cabin.dials.color.setScalar(MathUtils.lerp(0.85, 1.15, night));
    cabin.mirror.color.setScalar(MathUtils.lerp(0.9, 0.12, night));
  }

  private enter(car: CockpitCar): Cabin | undefined {
    const seat = car.chassisPivot;
    if (this.cabin && this.cabin.root.parent === seat) return this.cabin;
    this.leave();
    const glass = car.body.getObjectByName('glb_glass');
    const cabin = seat && glass && cabinOf(car.type);
    if (!cabin) return undefined;
    // The body keeps its rest offset inside the chassis pivot, so its origin is the road under the car.
    cabin.root.position.copy(car.body.position);
    seat.add(cabin.root);
    glass.layers.set(GLASS_LAYER);
    car.body.traverse(part => { if (part instanceof Mesh && part.renderOrder === 0) this.shell.push(part); });
    for (const part of this.shell) part.renderOrder = SHELL_ORDER;
    this.glass = glass;
    this.cabin = cabin;
    return cabin;
  }
}
