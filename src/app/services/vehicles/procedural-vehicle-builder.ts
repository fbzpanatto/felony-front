import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { MergeEntry, mergeGeos } from '../../models/utils';
import { VehicleOptions } from '../../models/vehicle';
import { BodyCtx } from './builder/body-context';
import { LampsBuilder } from './builder/lamps';

export type { CabinSpec } from './builder/primitives';

export class ProceduralVehicleBuilder extends LampsBuilder {
  public buildBody(type: VehicleType, color: number, opt: VehicleOptions): THREE.BufferGeometry {
    this.resetPools();
    return this._buildBodyImpl(type, color, opt);
  }

  public buildLamps(type: VehicleType, rear: boolean): THREE.BufferGeometry {
    this.resetPools();
    return this._buildLampsImpl(type, rear);
  }

  public buildStripes(type: VehicleType): THREE.BufferGeometry {
    this.resetPools();
    return this._buildStripesImpl(type);
  }

  public buildGlass(type: VehicleType): THREE.BufferGeometry {
    this.resetPools();
    return this._buildGlassImpl(type);
  }

  private _buildBodyImpl(type: VehicleType, color: number, opt: VehicleOptions) {
    const g: MergeEntry[] = [];
    const S = CONFIG.VEHICLES[type];
    const L = type === 'truck' ? Math.max(S.len, 11.50) : S.len;
    const W = S.wid;
    const H = type === 'truck' ? Math.max(S.hgt, 3.60) : S.hgt;
    const trim = opt.trim !== undefined ? opt.trim : color;

    const wr = S.cls === 'heavy' ? 0.58 : (S.cls === 'van' ? 0.46 : (S.cls === 'bike' ? 0.30 : 0.38));
    const ww = S.cls === 'heavy' ? 0.44 : (S.cls === 'van' ? 0.34 : 0.30);
    const wy = wr;
    const ground = wy + (S.cls === 'car' ? 0.10 : 0.16);

    const CHROME = 0xc3ccdf;
    const DARKTRIM = 0x111318; // Very dark plastic to contrast with greyish-blue dark paint

    if (S.cls === 'bike') {
      const seat = ground + H * 0.42;
      this.box(g, DARKTRIM, 0, seat - 0.10, -L * 0.02, W * 0.34, H * 0.16, L * 0.62);
      this.box(g, color, 0, seat + 0.10, L * 0.12, W * 0.62, H * 0.26, L * 0.34);
      this.box(g, DARKTRIM, 0, seat + 0.06, -L * 0.24, W * 0.52, H * 0.14, L * 0.30);
      this.wedge(g, color, 0, seat + 0.30, L * 0.30, W * 0.72, H * 0.30, L * 0.16, -0.42);
      this.box(g, CHROME, 0, ground + 0.06, L * 0.30, W * 0.16, H * 0.34, W * 0.16);
      this.box(g, CHROME, 0, seat + 0.34, L * 0.26, W * 1.5, 0.08, 0.10);
      this.box(g, trim, 0, seat + 0.02, -L * 0.40, W * 0.44, H * 0.20, L * 0.14);
      this.wheel(g, 0, wr, L * 0.34, wr, ww * 0.9);
      this.wheel(g, 0, wr, -L * 0.34, wr, ww * 0.9);
      return mergeGeos(g);
    }

    const c: BodyCtx = { g, S, L, W, H, trim, wr, ww, wy, ground, CHROME, DARKTRIM, color, opt };
    [this.buildSportBody, this.buildTunerBody, this.buildStreetBody, this.buildUtilityBody, this.buildHeavyBody]
      .some((build) => build.call(this, type, c));

    return mergeGeos(g);
  }
}
