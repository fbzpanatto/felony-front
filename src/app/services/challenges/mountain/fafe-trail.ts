import { type Camera, MathUtils } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { TyreContact } from '../tyre-contact';
import type { CircuitSpray } from '../circuit/circuit-spray';
import { CircuitTrail } from '../circuit/circuit-trail';

export class FafeTrail extends CircuitTrail {
  private readonly hubs;

  constructor(car: Vehicle, contact: TyreContact, spray: CircuitSpray) {
    super(contact, spray);
    this.hubs = contact.wheels.map(w => {
      const node = car.wheelsRoot?.children.find(({ position: p }) => p.x * w.x > 0 && p.z * w.z > 0);
      return node && { node, y: node.position.y };
    });
  }

  draw(car: Vehicle, dt: number, driving: boolean): void {
    if (!driving) this.spray.advance(dt);
    this.spray.draw();
    for (let i = 0; i < this.hubs.length; i++) {
      const hub = this.hubs[i];
      if (hub) hub.node.position.y = hub.y + (driving ? this.tyres[i].bounce * .55 : 0);
    }
    const chassis = car.chassisPivot;
    if (!chassis || !driving) return;
    chassis.position.y += this.heave;
    chassis.rotation.x += this.pitch;
    chassis.rotation.z += this.roll;
  }

  vibrate(camera: Camera): void {
    camera.translateY(MathUtils.clamp(this.heave * 3, -.04, .04));
    camera.rotateX(MathUtils.clamp(-this.pitch * .47, -.005, .005));
    camera.rotateZ(MathUtils.clamp(this.roll * .42, -.005, .005));
  }
}
