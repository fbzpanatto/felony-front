import { Color, MathUtils, Matrix4, Vector3, type Scene } from 'three';
import type { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP, cityBoundsM } from '../../models/world-descriptor';
import { cabinLamps, LAMPS, type RearCar } from '../vehicles/cockpit/cabin-kit';
import { REAR_CARS } from '../vehicles/cockpit/mirror';
import { sceneInk } from './anime-light';
import { SerraFog } from './campos-atmosphere';
import { highwaySkyWeight } from './highway-sky';
import type { IncomingHeadlights } from './incoming-headlights';
import { windows } from './reflected-lights';
import { renderOrigin } from './render-origin';
import type { SirenLight } from './siren-light';

/** Farthest car a mirror still shows (m), and the farthest patrol, which is worth seeing earlier. */
const REAR_VIEW = 70, PATROL_VIEW = 130;
const CITY_EDGE = 500;
/** Reach of each lamp inside the cabin (m). */
const REACH = { siren: 26, street: 17, beam: 60 } as const;
/** shortcut: the city does not list its lamp posts, so its lights pass one every so many metres; read real posts when it does. */
const POST_GAP = 34;

/**
 * 1 among the towers of the home city, 0 in the countryside and in the hill towns.
 * shortcut: São Paulo only has streets, so it counts as open land; add its tiles here when its buildings arrive.
 */
export function cityShare(x: number, z: number): number {
  const { minX, maxX, minZ, maxZ } = cityBoundsM();
  return 1 - MathUtils.smoothstep(Math.max(minX - x, x - maxX, minZ - z, z - maxZ), 0, CITY_EDGE);
}

const WARM = new Color(1.5, 1.02, 0.5), BEAM = new Color(1.25, 1.2, 1.05);

/** Gathers what the driver sees in the mirrors and which lamps reach the cabin. */
export class CabinSurroundings {
  readonly behind: RearCar[] = [];
  place = 0;
  private readonly slots = Array.from({ length: REAR_CARS }, () => ({ at: new Vector3(), paint: new Color(), siren: new Color() }));
  private readonly inverse = new Matrix4();
  private readonly spot = new Vector3();
  private readonly near: { car: Vehicle; z: number; rank: number }[] = [];
  private fresh = true;

  /** The next look settles at once instead of fading from the last place. */
  reset(): void {
    this.fresh = true;
    this.behind.length = 0;
    cabinLamps.count.value = 0;
  }

  look(cabin: Matrix4, scene: Scene, focus: Vector3, dt: number, traffic?: readonly Vehicle[], police?: readonly Vehicle[],
    sirens?: SirenLight, incoming?: IncomingHeadlights): void {
    this.inverse.copy(cabin).invert();
    const { fog } = scene, x = focus.x, z = focus.z;
    // The highway paints hills over the edge of the city, and the mirrors follow the sky the driver sees.
    const place = fog instanceof SerraFog ? +(fog.horizon === 'city') : cityShare(x, z) * (1 - highwaySkyWeight(scene, x, z));
    this.place = this.fresh ? place : MathUtils.damp(this.place, place, 1.2, dt);
    this.fresh = false;
    this.cars(cabin, scene, traffic, police);
    this.lamps(focus, sirens, incoming);
  }

  private cars(cabin: Matrix4, scene: Scene, traffic?: readonly Vehicle[], police?: readonly Vehicle[]): void {
    this.near.length = 0;
    const [ax, , az] = cabin.elements.slice(8, 11);
    for (const cars of [police, traffic]) for (const car of cars ?? []) {
      const { mesh } = car;
      if (!mesh?.visible || mesh.parent !== scene) continue;
      const { elements } = mesh.matrixWorld;
      // Cars driving away on the other side would show their tail; the mirrors only know faces.
      if (elements[8] * ax + elements[10] * az < 0.2) continue;
      const { x, z } = this.spot.setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(this.inverse);
      const far = cars === police ? PATROL_VIEW : REAR_VIEW;
      if (z > -3 || z < -far || Math.abs(x) > 3 - z * 0.6) continue;
      this.near.push({ car, z, rank: -z * (cars === police ? 0.4 : 1) });
    }
    this.near.sort((a, b) => a.rank - b.rank).splice(REAR_CARS);
    this.near.sort((a, b) => a.z - b.z);
    this.behind.length = this.near.length;
    for (const [i, { car }] of this.near.entries()) {
      const slot = this.slots[i], glow = car.sirenGlow;
      slot.at.setFromMatrixPosition(car.mesh.matrixWorld).applyMatrix4(this.inverse);
      slot.paint.setHex(car.color ?? 0x8a94a6);
      if (glow?.visible) slot.siren.copy(glow.material.color).multiplyScalar(glow.material.opacity);
      this.behind[i] = glow?.visible ? slot : { at: slot.at, paint: slot.paint };
    }
  }

  private lamps(focus: Vector3, sirens?: SirenLight, incoming?: IncomingHeadlights): void {
    cabinLamps.count.value = 0;
    const night = sceneInk.inkNight.value;
    if (sirens) {
      const { sirenCount, sirenLamps, sirenTints } = sirens.uniforms;
      for (let i = 0; i < sirenCount.value; i++) {
        const { x, y, z, w } = sirenLamps.value[i];
        this.lamp(x, y, z, REACH.siren, sirenTints.value[i], w * MathUtils.lerp(0.5, 1.3, night));
      }
    }
    if (night < 0.05) return;
    for (let i = 0; i < (incoming?.count ?? 0); i++) {
      const { x, y, z } = incoming!.beams[i * 3];
      this.lamp(x - renderOrigin.x, y, z - renderOrigin.z, REACH.beam, BEAM, 0.6 * night);
    }
    for (let i = 0; i < windows.count.value; i++) {
      const { x, y, z, w } = windows.sources.value[i];
      this.lamp(x + CAMPOS_TOP.x - renderOrigin.x, y + CAMPOS_TOP.y, z + CAMPOS_TOP.z - renderOrigin.z, REACH.street, WARM, Math.abs(w) * (w < 0 ? 1 : 0.5));
    }
    if (this.place < 0.05 || windows.count.value) return;
    // The next posts on each kerb, fixed to the ground along the axis the car is driving on.
    const { elements } = this.inverse, alongX = Math.abs(elements[8]) < Math.abs(elements[2]);
    for (const step of [0, 1]) {
      const run = alongX ? focus.x : focus.z, post = (Math.floor(run / POST_GAP) + step) * POST_GAP, side = Math.round(run / POST_GAP) % 2 ? 7 : -7;
      this.lamp((alongX ? post : focus.x + side) - renderOrigin.x, focus.y + 6.5, (alongX ? focus.z + side : post) - renderOrigin.z, REACH.street, WARM, night * this.place);
    }
  }

  private lamp(x: number, y: number, z: number, reach: number, tint: Color, power: number): void {
    const i = cabinLamps.count.value;
    if (i === LAMPS || power <= 0.01) return;
    const { x: cx, y: cy, z: cz } = this.spot.set(x, y, z).applyMatrix4(this.inverse);
    if (cx * cx + cz * cz > reach * reach) return;
    cabinLamps.at.value[i].set(cx, cy, cz, reach);
    cabinLamps.tint.value[i].copy(tint).multiplyScalar(power);
    cabinLamps.count.value++;
  }
}
