import { clamp } from '../utils';
import type { WheelSuspension } from './wheel';

function tyreForce(wheel: WheelSuspension, offset: number, speed: number): number {
  const s = wheel.setup;
  const compression = s.staticLoad + s.tyreSpring * offset;
  return compression > 0 ? Math.max(0, compression - s.tyreDamper * speed) : 0;
}

export class WheelDynamics {
  advance(wheel: WheelSuspension, steps: number, h: number, load: number, linked = 0): void {
    const s = wheel.setup;
    const ground = wheel.road + wheel.roughness + wheel.joint;
    const floorLoad = wheel.steady ? s.staticLoad : 0;
    wheel.joint = 0;
    wheel.steady = false;
    let u = wheel.hub, v = wheel.hubSpeed, y = wheel.body, dy = wheel.bodySpeed;
    if (!(u || v || y || dy || ground || load || linked)) {
      wheel.normalForce = s.staticLoad;
      return;
    }
    // Displacements are relative to static sag. The tyre can push the hub but never pull it down.
    for (let i = 0; i < steps; i++) {
      const stroke = u - y, rate = v - dy;
      const stop = stroke - clamp(stroke, -.85 * s.droop, .85 * s.bump);
      const spring = s.spring * (stroke + 6 * stop) + rate * (rate >= 0 ? s.compression : s.rebound);
      const tyre = tyreForce(wheel, ground - u, v) - s.staticLoad;
      v += h * (tyre - spring - linked) / s.unsprung;
      dy += h * (spring - load) / s.sprung;
      u += h * v;
      y += h * dy;
      const excess = u - y - clamp(u - y, -s.droop, s.bump);
      if (excess) {
        const mass = s.sprung + s.unsprung;
        if (excess * (v - dy) > 0) v = dy = (s.unsprung * v + s.sprung * dy) / mass;
        u -= excess * s.sprung / mass;
        y += excess * s.unsprung / mass;
      }
      const floor = ground - s.staticLoad / s.tyreSpring;
      if (u < floor) {
        u = floor;
        v = Math.max(0, v);
        if (y < u - s.bump) {
          y = u - s.bump;
          dy = Math.max(0, dy);
        }
      }
    }
    wheel.normalForce = Math.max(floorLoad, tyreForce(wheel, ground - u, v));
    wheel.hub = u;
    wheel.hubSpeed = v;
    wheel.body = y;
    wheel.bodySpeed = dy;
  }
}
