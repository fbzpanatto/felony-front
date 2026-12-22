import { Injectable } from '@angular/core';
import { WheelDynamicsService } from './wheel-dynamics.service';
import { SuspensionPhysics } from './suspension-physics';

@Injectable({ providedIn: 'root' })
export class SuspensionService extends SuspensionPhysics {
  constructor(dynamics: WheelDynamicsService = new WheelDynamicsService()) {
    super(dynamics);
  }
}
