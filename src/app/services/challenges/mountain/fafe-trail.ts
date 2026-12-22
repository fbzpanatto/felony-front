import { type Camera, MathUtils } from 'three';
import { CircuitTrail } from '../circuit/circuit-trail';

export class FafeTrail extends CircuitTrail {
  vibrate(camera: Camera): void {
    camera.translateY(MathUtils.clamp(this.heave * 3, -.04, .04));
    camera.rotateX(MathUtils.clamp(-this.pitch * .47, -.005, .005));
    camera.rotateZ(MathUtils.clamp(this.roll * .42, -.005, .005));
  }
}
