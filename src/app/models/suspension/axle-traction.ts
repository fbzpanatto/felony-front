import type { WheelSuspension } from './wheel';
import type { VehicleSpec } from '../types';
import type { RoadForces } from '../vehicle-physics';

interface Contact {
  readonly wheel: WheelSuspension;
  readonly front: boolean;
  readonly axleShare: number;
}

export class AxleTraction implements RoadForces {
  frontGrip = 1;
  rearGrip = 1;
  driveGrip = 1;
  drag = 0;
  lateral = 0;
  yawRate = 0;

  brakeGrip = 1;
  private brakeForce = 0;
  private weight = 0;

  clearGrip(): void {
    this.frontGrip = this.rearGrip = this.driveGrip = this.brakeGrip = 0;
    this.weight = this.brakeForce = 0;
  }

  addWheel({ wheel, front, axleShare }: Contact, friction: number, support = wheel.gripScale): number {
    const grip = support * friction;
    if (front) this.frontGrip += grip * axleShare;
    else this.rearGrip += grip * axleShare;
    // Service brakes and four driven wheels can use weight transferred from the rear axle to the front.
    this.weight += wheel.setup.staticLoad;
    this.brakeForce += wheel.normalForce * friction;
    return grip;
  }

  selectDrive(drivetrain: VehicleSpec['drivetrain']): void {
    this.brakeGrip = this.weight ? Math.min(1, this.brakeForce / this.weight) : 0;
    this.driveGrip = drivetrain === 'awd' ? this.brakeGrip
      : drivetrain === 'fwd' ? this.frontGrip : this.rearGrip;
  }
}
