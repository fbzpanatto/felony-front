import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { engineDial } from '../powertrain.service';
import { feel } from '../game/speed-feel';

const KMH = 3.6;
/** Tyres never change the speed of a car faster than this, m/s². Anything above it is a blow. */
const TYRE_LIMIT = 40;
/** A blow under the first value goes unnoticed, and at the second it is as bad as it gets, m/s. */
const BLOW = [1.2, 13] as const;
/** Seconds the driver stays dazed after the worst blow. */
const DAZE_TIME = 2.4;
/** A car that moves further than its speed allows in one frame was placed there. */
const LEAP = 6;
const SMOOTH = 7;

/** What the driver of the car feels, read from its path alone, so every map, wall and vehicle counts without telling it. */
export class SpeedSense {
  /** Speed over the ground, m/s, and where it sits between the two speeds of the panel: 0 to 1, a little more beyond. */
  speed = 0;
  pace = 0;
  /** Pull along the travel and towards its left, m/s². */
  ahead = 0;
  aside = 0;
  /** Direction of travel, rad. */
  course = 0;
  /** Angle between the nose and the travel, rad. */
  slide = 0;
  nitro = 0;
  /** Blow of this frame, m/s, in world axes. Zero without one. */
  blowX = 0;
  blowZ = 0;
  blow = 0;
  /** Vertical blow of a landing, m/s. */
  drop = 0;
  /** +1 on the frame of an upshift, -1 on a downshift. */
  shift = 0;
  /** 0 for a clear head, 1 right after a terrible crash. */
  daze = 0;
  /** Set by the sound of the engine, so the camera shakes on the same knocks: 1 while the limiter cuts the revs. */
  limiter = 0;
  /** Set by the sound of the place: under a tunnel roof no rain falls. */
  tunnel = false;
  driving = false;
  /** Plan position and velocity, kept in the shape of a vehicle. */
  readonly place = { x: 0, y: 0 };
  readonly travel = { x: 0, y: 0 };
  /** The other cars on the road, for the air they throw. */
  cars: readonly (readonly Pick<Vehicle, 'pos' | 'vel' | 'alive'>[] | undefined)[] = [];
  private y = 0;
  private climb = 0;
  private gear?: number;
  private fresh = true;

  rest(): void {
    this.fresh = true;
    this.driving = false;
    this.speed = this.pace = this.ahead = this.aside = this.slide = this.nitro = this.daze = this.blow = this.blowX = this.blowZ = this.drop = this.shift = this.limiter = 0;
  }

  update(dt: number, x: number, y: number, z: number, vx: number, vz: number, angle: number, nitro: boolean): void {
    if (!(dt > 0)) return;
    const speed = Math.hypot(vx, vz), { from, full, dazeTime } = feel();
    const placed = Math.hypot(x - this.place.x, z - this.place.y) > (Math.max(speed, this.speed) * dt + LEAP);
    const dx = vx - this.travel.x, dz = vz - this.travel.y, change = Math.hypot(dx, dz);
    const climb = (y - this.y) / dt;
    this.blow = this.blowX = this.blowZ = this.drop = 0;
    this.driving = true;
    this.speed = speed;
    this.nitro += (Number(nitro) - this.nitro) * (1 - Math.exp(-5 * dt));
    const over = (speed * KMH - from) / Math.max(10, full - from);
    this.pace = clamp(over, 0, 1) + .3 * clamp(over - 1, 0, 1);
    if (speed > 2) this.course = Math.atan2(vx, vz);
    const lag = angle - this.course;
    this.slide = speed > 4 ? Math.atan2(Math.sin(lag), Math.cos(lag)) : 0;
    if (this.fresh || placed) {
      this.ahead = this.aside = this.daze = 0;
    } else {
      // Physics runs in whole steps, so one frame can hold the change of several.
      const blow = change - TYRE_LIMIT * (dt + 1 / 60);
      const share = blow > 0 ? blow / change : 0;
      if (blow > BLOW[0]) {
        this.blow = blow;
        this.blowX = dx * share;
        this.blowZ = dz * share;
        const worst = clamp((blow - BLOW[0]) / (BLOW[1] - BLOW[0]), 0, 1);
        this.daze = Math.min(1, Math.max(this.daze, worst) + .35 * Math.min(this.daze, worst));
      }
      const sin = Math.sin(this.course), cos = Math.cos(this.course), k = 1 - Math.exp(-SMOOTH * dt), pull = (1 - share) / dt;
      this.ahead += ((dx * sin + dz * cos) * pull - this.ahead) * k;
      this.aside += ((dx * cos - dz * sin) * pull - this.aside) * k;
      const landed = climb - this.climb;
      if (this.climb < -1.5 && landed > 1.5) this.drop = landed;
    }
    this.daze = Math.max(0, this.daze - dt / Math.max(.05, DAZE_TIME * dazeTime));
    const { gear } = engineDial;
    this.shift = gear !== undefined && this.gear !== undefined && speed > 4 ? Math.sign(gear - this.gear) : 0;
    this.gear = gear;
    this.travel.x = vx;
    this.travel.y = vz;
    this.place.x = x;
    this.place.y = z;
    this.y = y;
    this.climb = climb;
    this.fresh = false;
  }
}

export const speedSense = new SpeedSense();
