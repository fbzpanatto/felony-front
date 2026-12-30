import { MathUtils, Vector3 } from 'three';
import { ThirdPersonCamera } from './third-person-camera';

/** How far the middle of the picture may leave the car, m. Further out the world may not be built. */
const REACH = 25;
const NEAREST = 2.4, FURTHEST = 30;
/** The lens stays this high above the ground, m. */
const CLEARANCE = 0.25;
/** Ways to look at the car, from its own heading: both front corners, then both rear ones. */
const CORNERS = [2.45, -2.45, 0.7, -0.7];

type Spot = { x: number; z: number };

/** The free camera of the photo mode: it turns around a point that starts on the car and may be moved away from it. */
export class PhotoCamera extends ThirdPersonCamera {
  /** Both in the world, not in the shifted space the scene is drawn in. */
  readonly car = new Vector3();
  private readonly middle = new Vector3();
  private yaw = 0;
  private tilt = 0;
  private distance = 0;

  /** A little above the lamps, from the first corner of the car that `hidden` finds open. */
  begin(x: number, y: number, z: number, angle: number, hidden?: (lens: Vector3) => boolean): void {
    this.middle.copy(this.car.set(x, y + 0.6, z));
    this.tilt = 0.14;
    this.distance = 6.5;
    const open = CORNERS.find(corner => {
      this.yaw = angle + corner;
      return !hidden?.(this.lens(new Vector3()));
    });
    this.yaw = angle + (open ?? CORNERS[0]);
  }

  turn(yaw: number, tilt: number): void {
    this.yaw += yaw;
    this.tilt = MathUtils.clamp(this.tilt + tilt, -0.5, 1.45);
  }

  approach(factor: number): void {
    this.distance = MathUtils.clamp(this.distance * factor, NEAREST, FURTHEST);
  }

  /** Moves the whole camera, in metres seen from behind the lens. */
  slide(right: number, up: number, ahead: number): void {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.middle.x += ahead * sin - right * cos;
    this.middle.z += ahead * cos + right * sin;
    this.middle.y += up;
    this.middle.sub(this.car).clampLength(0, REACH).add(this.car);
  }

  private lens(at: Vector3): Vector3 {
    const flat = this.distance * Math.cos(this.tilt);
    return at.set(this.middle.x - flat * Math.sin(this.yaw), this.middle.y + this.distance * Math.sin(this.tilt), this.middle.z - flat * Math.cos(this.yaw));
  }

  /** The car where the scene is drawn. */
  subject({ x, z }: Spot): Vector3 {
    return new Vector3(this.car.x - x, this.car.y, this.car.z - z);
  }

  /** @param zoom 0 for a wide lens, 100 for a long one. @param roll in degrees. */
  place({ x: atX, z: atZ }: Spot, ground: ((x: number, z: number) => number) | undefined, zoom: number, roll: number, aspect: number): void {
    const { x, y: high, z } = this.lens(this.position);
    const y = Math.max(high, (ground?.(x, z) ?? -Infinity) + CLEARANCE);
    this.position.set(x - atX, y, z - atZ);
    this.lookAt(this.aim.set(this.middle.x - atX, this.middle.y, this.middle.z - atZ));
    this.rotateZ(MathUtils.degToRad(roll));
    this.fov = MathUtils.lerp(75, 12, zoom / 100);
    this.aspect = aspect;
    this.updateProjectionMatrix();
    this.updateMatrixWorld(true);
  }
}
