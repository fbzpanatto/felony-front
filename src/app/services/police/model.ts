import type { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import type { PoliceState } from '../../models/types';
import type { TrafficService } from '../traffic.service';
import type { SensorContext } from '../traffic/sensors';

export const HUD_PRIORITY: Readonly<Record<PoliceState, number>> = {
  'box-in': 6, pit: 5, chase: 4, search: 3, patrol: 2, reverse: 1, crashed: 0,
};

export type HeatProfile = (typeof CONFIG.COP_HEAT)[number];

export interface PoliceContext {
  player: Vehicle;
  heat: number;
  time: number;
  frameTime?: number;
  onFoot?: boolean;
  readonly entryTarget?: Vehicle | null;
  traffic?: Pick<TrafficService, 'list' | 'extractCar'> & Partial<Pick<TrafficService, 'forecast' | 'enabled'>>;
  onFootHit?: () => void;
  forEachVehicle?: (x: number, z: number, cb: (v: Vehicle) => void, radius?: number) => void;
  forEachVehicleInto?: SensorContext['forEachVehicleInto'];
  hidden?: boolean;
  playerBaseTop: number;
  patrol?: boolean;
}
