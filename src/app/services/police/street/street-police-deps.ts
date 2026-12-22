import * as THREE from 'three';
import type { WaveEscalation } from '../../../models/escalation';
import type { Vehicle } from '../../../models/vehicle';
import type { VehicleEngineEffects } from '../../../models/vehicle-visuals';
import type { AudioService } from '../../audio.service';
import type { StreetSignalsApi } from '../../city/street-signals';
import type { CityService } from '../../city.service';
import type { WorldHitCity } from '../../game/world-hit';
import type { GraphicsService } from '../../graphics.service';
import type { StreetLaneGraph } from '../../traffic/street/lane-graph';
import type { VehicleFactoryService } from '../../vehicle-factory.service';
import type { SpawnHidden } from '../spawn-view';
import type { StreetHeli } from './street-heli';
import type { StreetPit } from './street-pit';

export interface StreetPoliceStats { spawned: number; despawned: number; recycled: number; reverses: number; destroyed: number }

export interface StreetPoliceDeps {
  readonly graph: StreetLaneGraph;
  readonly signals?: StreetSignalsApi;
  readonly cops: Vehicle[];
  readonly pool: Vehicle[];
  readonly city: WorldHitCity & Partial<Pick<CityService, 'tyres'>>;
  readonly graphics: Partial<Pick<GraphicsService, 'debris'>> & VehicleEngineEffects & Pick<GraphicsService, 'sparks' | 'explosion'>;
  readonly audio: Pick<AudioService, 'explosion'> & Partial<Pick<AudioService, 'horn'>>;
  readonly vehicleFactory: Pick<VehicleFactoryService, 'createMesh' | 'attachCivilianSiren' | 'lampMatTail' | 'lampMatBrake'>;
  readonly hidden: SpawnHidden;
  readonly scene: THREE.Scene;
  readonly esc: () => WaveEscalation;
  readonly pit?: StreetPit;
  readonly air?: StreetHeli;
  readonly classRoll?: () => number;
}
