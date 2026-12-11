import { Vehicle } from '../../models/vehicle';

export interface ConsolidatedScan {
  gap: number;
  blocker: Vehicle | null;
  reach: number;
  laneGapLeft: number;
  laneGapRight: number;
  rearGap: number;
  exitClear: boolean;
  boxClear: boolean;
}

export interface SensorContext {
  forEachVehicle: (x: number, y: number, cb: (v: Vehicle) => void, radius?: number) => void;
  forEachVehicleInto: (x: number, y: number, out: Vehicle[], radius?: number) => void;
}

export class TrafficSensors {
  private readonly neighborBuffer: Vehicle[] = [];
  readonly neighbors: readonly Vehicle[] = this.neighborBuffer;

  fillNeighbors(x: number, z: number, radius: number, ctx: SensorContext): void {
    this.neighborBuffer.length = 0;
    ctx.forEachVehicleInto(x, z, this.neighborBuffer, radius);
  }
}
