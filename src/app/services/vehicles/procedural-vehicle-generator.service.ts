import { Injectable, inject } from '@angular/core';
import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { VehicleOptions } from '../../models/vehicle';
import { GraphicsService } from '../graphics.service';
import { ProceduralVehicleBuilder } from './procedural-vehicle-builder';

@Injectable({
  providedIn: 'root'
})
export class ProceduralVehicleGeneratorService {
  private readonly graphics = inject(GraphicsService);
  private readonly builder = new ProceduralVehicleBuilder(this.graphics);

  public buildBodyMesh(type: VehicleType, color: number, opt: VehicleOptions = {}): THREE.BufferGeometry {
    return this.builder.buildBody(type, color, opt);
  }

  public buildLampsMesh(type: VehicleType, rear: boolean): THREE.BufferGeometry {
    return this.builder.buildLamps(type, rear);
  }

  public buildStripesMesh(type: VehicleType): THREE.BufferGeometry {
    return this.builder.buildStripes(type);
  }

  public buildGlassMesh(type: VehicleType): THREE.BufferGeometry {
    return this.builder.buildGlass(type);
  }
}
