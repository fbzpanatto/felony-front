import { Group, Mesh, MeshBasicMaterial } from 'three';
import { Vehicle } from '../../../models/vehicle';
import { factorySpec } from '../../api/vehicle-spec';
import { buildCopClasses } from './street-cop-class';
import { ThreePointTurn } from './street-turnaround';

describe('police wheel steering during a three-point turn', () => {
  const lamp = new MeshBasicMaterial();
  afterAll(() => lamp.dispose());

  for (const cls of Object.values(buildCopClasses())) for (const side of [-1, 1]) {
    it(`completes all legs with animated wheels for ${cls.type} on side ${side}`, () => {
      const car = new Vehicle('police', cls.type, 0, { customSpec: factorySpec(cls.type, cls.pursuitSpec), police: true });
      car.mesh = new Group();
      const pivot = new Group(), wheel = new Mesh();
      pivot.add(wheel);
      car.mesh.add(pivot);
      car.wheels.push(wheel);
      car.frontWheelPivots.push(pivot);
      const turn = new ThreePointTurn(), dt = 1 / 60;
      turn.start(false);
      let reversed = false, resumed = false, error = 0;
      for (let i = 0; i < 540 && Math.PI - side * car.angle >= .2; i++) {
        if (!turn.update(car, side, Math.PI - side * car.angle, dt)) break;
        const delta = (turn.speed - car.speed) / dt;
        car.step(dt, {
          steer: turn.steer, throttle: Math.min(1, Math.max(0, delta / car.spec.accel)),
          brake: Math.min(1, Math.max(0, -delta / car.spec.brake)), handbrake: false, reverseThrottle: 1
        }, true, 0, { offroad: 0 });
        const steering = car.steer;
        car.syncMesh(lamp, lamp, dt);
        error = Math.max(error, Math.abs(car.steer - steering), Math.abs(pivot.rotation.y - steering));
        reversed ||= car.speed < -1;
        resumed ||= reversed && car.speed > 1;
      }
      expect(error).toBe(0);
      expect(resumed).toBeTrue();
      expect(side * car.angle).toBeGreaterThan(Math.PI - .2);
    });
  }
});
