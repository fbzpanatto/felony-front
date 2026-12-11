import { CONFIG } from '../../../models/constants';
import { MergeEntry } from '../../../models/utils';
import { VehicleType } from '../../../models/types';
import { VehicleOptions } from '../../../models/vehicle';

export interface BodyCtx {
  g: MergeEntry[];
  S: (typeof CONFIG.VEHICLES)[VehicleType];
  L: number;
  W: number;
  H: number;
  trim: number;
  wr: number;
  ww: number;
  wy: number;
  ground: number;
  CHROME: number;
  DARKTRIM: number;
  color: number;
  opt: VehicleOptions;
}
