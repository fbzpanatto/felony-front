import { Vehicle } from '../../../models/vehicle';
import { wheelSlotsFor } from '../factory/wheels';
import { getStylizedRigModule } from './registry';
import { KANJO_GLB } from './kanjo-glb';

describe('Kanjo R coupe', () => {
  it('loads a GLB and steers around the same axles the wheels use', () => {
    const car = new Vehicle('traffic', 'kanjo', 0x62b123);
    const wheels = wheelSlotsFor(car.type, car.spec);
    const front = wheels.find(slot => slot.front)!;
    const rear = wheels.find(slot => !slot.front)!;

    expect(getStylizedRigModule(car.type)?.ready).toBeDefined();
    expect(KANJO_GLB.rim).toBe('solidFive');
    expect(car.spec.drivetrain).toBe('rwd');
    expect(wheels.length).toBe(4);
    expect(front.z - rear.z).toBeCloseTo(car.wheelbase, 5);
    expect(front.z / car.spec.len).toBeCloseTo(0.270, 3);
    expect(rear.z / car.spec.len).toBeCloseTo(-0.315, 3);
  });
});
