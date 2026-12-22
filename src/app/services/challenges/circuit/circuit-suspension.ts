import type { Vehicle } from '../../../models/vehicle';
import type { TyreContact } from '../tyre-contact';
import type { CircuitStage } from './circuit-stage';

type Pavement = Pick<CircuitStage['pavement'], 'base' | 'height'>;

function wheelPatches(car: Vehicle) {
  const contacts = car.wheelContacts;
  if (contacts.length < 2) return [];
  const mid = contacts.reduce((sum, w) => sum + w.z, 0) / contacts.length;
  const xx = contacts.reduce((sum, w) => sum + w.x * w.x, 0);
  const zz = contacts.reduce((sum, w) => sum + (w.z - mid) ** 2, 0);
  if (!zz) return [];
  return contacts.map(({ x, z, r }, i) => {
    const node = car.wheelsRoot?.children[i];
    const wheel = car.wheels[i];
    const width = Math.min(r * .35, wheel.scale.x * .39);
    const reach = r * .26;
    return {
      x, z, node, rest: node?.position.y ?? 0, width, reach, sag: r - Math.sqrt(r * r - reach * reach),
      bankWeight: xx ? x / xx : 0, gradeWeight: (z - mid) / zz,
      heightWeight: 1 / contacts.length - mid * (z - mid) / zz,
    };
  });
}

export class CircuitSuspension {
  private readonly wheels: ReturnType<typeof wheelPatches>;
  private lift = 0;
  private pitch = 0;
  private roll = 0;
  private settled = false;

  constructor(private readonly car: Vehicle, private readonly pavement: Pavement) {
    this.wheels = wheelPatches(car);
  }

  update(dt: number, impact?: Pick<TyreContact, 'heave' | 'pitch' | 'roll'>): void {
    const { wheels, car, pavement } = this;
    if (wheels.length < 2) return;
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    const bike = car.spec.cls === 'bike';
    let base = 0, bank = 0, grade = 0;
    // Fit the road under the actual axles, independently of the grade used by the replay.
    for (const w of wheels) {
      const x = car.pos.x + cos * w.x + sin * w.z;
      const z = car.pos.y - sin * w.x + cos * w.z;
      const y = (bike ? pavement.height(x, z) : pavement.base(x, z)) - car.roadY;
      base += y * w.heightWeight;
      grade += y * w.gradeWeight;
      if (bike) {
        // The two bike hubs can be slightly off centre in the GLB. They cannot define crossfall.
        bank += (pavement.base(x + cos * .25, z - sin * .25)
          - pavement.base(x - cos * .25, z + sin * .25)) / (.5 * wheels.length);
      } else bank += y * w.bankWeight;
    }
    const pitch = -Math.atan(grade);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const roll = Math.atan(bank * cp);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const root = car.mesh;
    root.position.y = car.roadY + base;
    root.rotation.set(pitch, car.angle, roll, 'YXZ');
    const chassis = car.chassisPivot;
    if (!chassis) return;

    const turn = Math.sin(car.steer), straight = Math.cos(car.steer);
    let heave = 0, nose = 0, side = 0;
    for (const w of wheels) {
      if (!w.node) continue;
      const steer = w.z > 0 ? turn : 0, forward = w.z > 0 ? straight : 1;
      let travel = -Infinity;
      // Transform the tread into the banked frame. A round tyre meets the ramp before its hub does.
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const lateral = w.x + i * w.width * forward + j * w.reach * steer;
          const along = w.z - i * w.width * steer + j * w.reach * forward;
          const dx = cr * lateral, dz = cp * along + sp * sr * lateral;
          const x = car.pos.x + cos * dx + sin * dz;
          const z = car.pos.y - sin * dx + cos * dz;
          const road = root.position.y + cp * sr * lateral - sp * along;
          travel = Math.max(travel, (pavement.height(x, z) - road) * cp * cr - (j ? w.sag : 0));
        }
      }
      w.node.position.y = w.rest + travel;
      heave += travel * w.heightWeight;
      nose -= travel * w.gradeWeight;
      side += travel * w.bankWeight;
    }
    const follow = this.settled ? 1 - Math.exp(-22 * dt) : 1;
    this.settled = true;
    this.lift += (heave - this.lift) * follow;
    this.pitch += (Math.atan(nose) - this.pitch) * follow;
    this.roll += (Math.atan(side) - this.roll) * follow;
    chassis.position.y += this.lift + (impact?.heave ?? 0);
    chassis.rotation.x += this.pitch + (impact?.pitch ?? 0);
    chassis.rotation.z += this.roll + (impact?.roll ?? 0);
  }
}
