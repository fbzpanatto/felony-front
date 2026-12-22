import { Injectable } from '@angular/core';
import { TerrainPhysics } from './terrain-physics';

@Injectable({ providedIn: 'root' })
export class TerrainService extends TerrainPhysics {}
