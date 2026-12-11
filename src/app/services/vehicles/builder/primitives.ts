import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MergeEntry } from '../../../models/utils';

export interface CabinSpec {
  y_bot: number;
  y_top: number;
  z_front_bot: number;
  z_front_top: number;
  z_rear_top: number;
  z_rear_bot: number;
  w_bot: number;
  w_top: number;
  w_bot_rear?: number;
  y_bot_rear?: number;
}

export class VehiclePrimitives {
  protected _mPool: THREE.Matrix4[] = [];
  protected _vPool: THREE.Vector3[] = [];
  protected _qPool: THREE.Quaternion[] = [];
  protected _poolIdxM = 0;
  protected _poolIdxV = 0;
  protected _poolIdxQ = 0;

  protected readonly _axisX = new THREE.Vector3(1, 0, 0);
  protected readonly _axisY = new THREE.Vector3(0, 1, 0);

  constructor(protected graphics: { geo: Record<string, THREE.BufferGeometry> }) {}

  protected allocM(): THREE.Matrix4 {
    if (this._poolIdxM >= this._mPool.length) this._mPool.push(new THREE.Matrix4());
    return this._mPool[this._poolIdxM++];
  }

  protected allocV(x: number, y: number, z: number): THREE.Vector3 {
    if (this._poolIdxV >= this._vPool.length) this._vPool.push(new THREE.Vector3());
    return this._vPool[this._poolIdxV++].set(x, y, z);
  }

  protected allocQ(axis: THREE.Vector3, angle: number): THREE.Quaternion {
    if (this._poolIdxQ >= this._qPool.length) this._qPool.push(new THREE.Quaternion());
    return this._qPool[this._poolIdxQ++].setFromAxisAngle(axis, angle);
  }

  protected resetPools() {
    this._poolIdxM = 0;
    this._poolIdxV = 0;
    this._poolIdxQ = 0;
  }

  protected box(list: MergeEntry[], color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number = 0) {
    const m = this.allocM();
    m.compose(
      this.allocV(x, y, z),
      this.allocQ(this._axisY, ry),
      this.allocV(sx, sy, sz)
    );
    list.push({ geo: this.graphics.geo['box'], matrix: m, color });
  }

  protected tiltBox(list: MergeEntry[], color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number) {
    const m = this.allocM();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    m.compose(this.allocV(x, y, z), q, this.allocV(sx, sy, sz));
    list.push({ geo: this.graphics.geo['box'], matrix: m, color });
  }

  protected rbox(list: MergeEntry[], color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, radius: number = 0.06, segments: number = 2) {
    const geo = new RoundedBoxGeometry(Math.abs(sx), Math.abs(sy), Math.abs(sz), segments, Math.max(0, radius));
    const m = this.allocM();
    m.compose(this.allocV(x, y, z), this.allocQ(this._axisY, 0), this.allocV(1, 1, 1));
    list.push({ geo, matrix: m, color });
  }

  protected disc(list: MergeEntry[], color: number, x: number, y: number, z: number, r: number, depth: number) {
    const m = this.allocM();
    m.compose(
      this.allocV(x, y, z),
      this.allocQ(this._axisX, Math.PI / 2),
      this.allocV(r * 2, depth, r * 2)
    );
    list.push({ geo: this.graphics.geo['cyl'], matrix: m, color });
  }

  protected cylY(list: MergeEntry[], color: number, x: number, y: number, z: number, r: number, h: number) {
    const m = this.allocM();
    m.compose(this.allocV(x, y, z), this.allocQ(this._axisY, 0), this.allocV(r * 2, h, r * 2));
    list.push({ geo: this.graphics.geo['cyl'], matrix: m, color });
  }

  protected arch(list: MergeEntry[], color: number, x: number, y: number, z: number, radius: number, tube: number = 0.07) {
    const geo = new THREE.TorusGeometry(radius, tube, 8, 24, Math.PI).rotateY(Math.PI / 2);
    const m = this.allocM();
    m.compose(this.allocV(x, y, z), this.allocQ(this._axisY, 0), this.allocV(1, 1, 1));
    list.push({ geo, matrix: m, color });
  }

  protected wedge(list: MergeEntry[], color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt: number) {
    const m = this.allocM();
    m.compose(
      this.allocV(x, y, z),
      this.allocQ(this._axisX, tilt),
      this.allocV(sx, sy, sz)
    );
    list.push({ geo: this.graphics.geo['box'], matrix: m, color });
  }

  protected rollCage(g: MergeEntry[], cabY: number, cabH: number, cabZ: number, w: number, l: number) {
    // Intentionally empty to prevent interior roll cage tubes from poking through vehicle roofs
  }

  protected diffuser(g: MergeEntry[], rearBumpY: number, rearZ: number, W: number, finCount: number = 4) {
    const finH = 0.10;
    const finL = 0.22;
    this.box(g, 0x111318, 0, rearBumpY - 0.02, rearZ, W * 0.85, 0.03, finL);
    const step = (W * 0.70) / Math.max(1, finCount - 1);
    for (let i = 0; i < finCount; i++) {
      const fx = -W * 0.35 + i * step;
      this.box(g, 0x111318, fx, rearBumpY - 0.04, rearZ - 0.02, 0.02, finH, finL);
    }
  }

  protected axle(list: MergeEntry[], z: number, W: number, wy: number, wr: number, ww: number, hubColor: number = 0xffffff) {
    const x = W * 0.5 - ww * 0.5;
    this.wheel(list, x, wy, z, wr, ww, hubColor);
    this.wheel(list, -x, wy, z, wr, ww, hubColor);
  }

  protected wheel(list: MergeEntry[], x: number, y: number, z: number, r: number, w: number, hubColor: number = 0xffffff) {
    const q = this.allocQ(this._axisY, 0);

    // Tire: cylinder rotated on X, radius wr, width ww, color 0x0d0f14
    const mTire = this.allocM();
    mTire.compose(this.allocV(x, y, z), q, this.allocV(w, r * 2, r * 2));
    list.push({ geo: this.graphics.geo['wheel'], matrix: mTire, color: 0x0d0f14 });

    // Hub: smaller cylinder, radius wr * 0.68, width ww * 1.02, colored per hubColor
    const mHub = this.allocM();
    mHub.compose(this.allocV(x, y, z), q, this.allocV(w * 1.02, r * 0.68 * 2, r * 0.68 * 2));
    list.push({ geo: this.graphics.geo['wheel'], matrix: mHub, color: hubColor });

    // Sidewall ring: thin black ring at wr with width ww * 1.05
    const mRing = this.allocM();
    mRing.compose(this.allocV(x, y, z), q, this.allocV(w * 1.05, r * 2, r * 2));
    list.push({ geo: this.graphics.geo['wheel'], matrix: mRing, color: 0x05070a });
  }

  protected extrudeShapeProfile(
    list: MergeEntry[],
    color: number,
    buildShape: (shape: THREE.Shape) => void,
    width: number,
    x: number = 0,
    y: number = 0,
    z: number = 0,
    bevel: number = 0.03,
    curveSegments: number = 12
  ) {
    const shape = new THREE.Shape();
    buildShape(shape);
    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: width,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: bevel > 0 ? 3 : 0,
      curveSegments,
    };
    const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);

    const m = this.allocM();
    m.compose(this.allocV(x, y, z), this.allocQ(this._axisY, 0), this.allocV(1, 1, 1));
    list.push({ geo, matrix: m, color });
  }
}
