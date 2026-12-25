import { Mesh, Object3D, type Scene, type Vector3 } from 'three';
import { CONFIG } from '../../models/constants';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { dashInView, dashReadings, engineDial } from '../powertrain.service';
import { cabinView, SHELL_ORDER, type Cabin } from '../vehicles/cockpit/cabin-kit';
import { cabinOf } from '../vehicles/cockpit/cabins';
import { sceneInk } from './anime-light';
import { CabinSurroundings } from './cabin-surroundings';
import { HoodCamera, HoodCar } from './hood-camera';
import type { IncomingHeadlights } from './incoming-headlights';
import type { SirenLight } from './siren-light';

export type CockpitCar = HoodCar & Partial<Pick<Vehicle, 'type' | 'steer' | 'color'>>;

const DOWN = 0.05;
/** Hardest push the loose parts feel, so a crash or a teleport does not throw them (m/s²). */
const PUSH_MAX = 14;
/** The cameras only draw layer 0. Hiding the glass by layer leaves the car's shadow hull as it was. */
const GLASS_LAYER = 1;
/** The cabin rattles around a still eye: metres and radians for each unit of shake. */
const RATTLE = 0.0055, RATTLE_TURN = 0.006, SHAKE_MAX = 1.6;

/** The hood view, which can move to the driver's seat in cars that have an interior. */
export class CockpitCamera extends HoodCamera {
  private seated = false;
  private cabin?: Cabin;
  private glass?: Object3D;
  private shell: Object3D[] = [];
  private vx = 0;
  private vz = 0;
  private rattle = 0;
  private readonly around = new CabinSurroundings();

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
    this.around.reset();
    dashInView.set(false);
  }

  /** Reads the cars behind and the lamps outside once they stand where this frame draws them. */
  look(scene: Scene, focus: Vector3, dt: number, traffic?: readonly Vehicle[], police?: readonly Vehicle[], sirens?: SirenLight, incoming?: IncomingHeadlights): void {
    if (this.cabin) this.around.look(this.cabin.root.matrixWorld, scene, focus, dt, traffic, police, sirens, incoming);
  }

  override follow(car: CockpitCar, vx: number, vz: number, dt: number, nitro: boolean, shaking = 0): void {
    super.follow(car, vx, vz, dt, nitro);
    const cabin = this.seated ? this.enter(car) : undefined;
    if (!cabin) return;
    // The body keeps its rest offset inside the chassis pivot, so its origin is the road under the car.
    cabin.root.position.copy(car.body.position);
    cabin.root.rotation.set(0, 0, 0);
    cabin.root.updateWorldMatrix(true, false);
    this.position.copy(cabin.eye).applyMatrix4(cabin.root.matrixWorld);
    this.rotation.x -= DOWN;
    this.updateMatrixWorld();
    cabinView.value.copy(cabin.root.matrixWorld).invert().multiply(this.matrixWorld);

    const [sin, , cos] = car.mesh.matrixWorld.elements.slice(8, 11);
    const ax = (this.vx - vx) / Math.max(dt, 1e-3), az = (this.vz - vz) / Math.max(dt, 1e-3);
    this.vx = vx;
    this.vz = vz;
    if (car.color !== undefined) cabin.dress(car.color);
    cabin.update({
      dt, steer: car.steer ?? 0, kmh: Math.hypot(vx, vz) * CONFIG.MS_TO_KMH, ...engineDial,
      side: clamp(ax * cos - az * sin, -PUSH_MAX, PUSH_MAX), push: clamp(ax * sin + az * cos, -PUSH_MAX, PUSH_MAX),
      heading: Math.atan2(sin, cos), night: sceneInk.inkNight.value, sunset: sceneInk.inkLowSun.value,
      ...dashReadings, place: this.around.place, behind: this.around.behind,
    });
    this.shake(cabin, this.still.matches ? 0 : Math.min(shaking, SHAKE_MAX), dt);
  }

  private shake({ root }: Cabin, power: number, dt: number): void {
    if (power < 0.01) return;
    this.rattle += dt * 74;
    const a = Math.sin(this.rattle), b = Math.sin(this.rattle * 1.37 + 1);
    root.position.x += a * power * RATTLE * 0.6;
    root.position.y += b * power * RATTLE;
    root.rotation.set(b * power * RATTLE_TURN, 0, a * power * RATTLE_TURN);
  }

  private enter(car: CockpitCar): Cabin | undefined {
    const seat = car.chassisPivot;
    if (this.cabin && this.cabin.root.parent === seat) return this.cabin;
    this.leave();
    const glass = car.body.getObjectByName('glb_glass');
    const cabin = seat && glass && cabinOf(car.type);
    if (!cabin) return undefined;
    seat.add(cabin.root);
    glass.layers.set(GLASS_LAYER);
    car.body.traverse(part => { if (part instanceof Mesh && part.renderOrder === 0) this.shell.push(part); });
    for (const part of this.shell) part.renderOrder = SHELL_ORDER;
    this.glass = glass;
    this.cabin = cabin;
    dashInView.set(true);
    return cabin;
  }
}
