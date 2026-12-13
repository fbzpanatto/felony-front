import * as THREE from 'three';
import { BUS_GLB_LENGTH_RATIO, BUS_GLB_WIDTH_RATIO, BUS_WHEELBASE_RATIO, CONFIG, KANJO_WHEELBASE_RATIO } from '../../../models/constants';
import { GraphicsService } from '../../graphics.service';
import { MergeEntry, mergeGeos } from '../../../models/utils';
import { Vehicle } from '../../../models/vehicle';
import { VehicleSpec, VehicleType } from '../../../models/types';
import { StylizedWheelSlot } from '../stylized/types';
import { E30_SLOTS } from '../stylized/e30/dims';

const TRUCK_FRONT_TRACK_RATIO = 0.86;
const TRUCK_REAR_TRACK_RATIO = 0.98;
const TRUCK_REAR_DUAL_GAP = 0.01;
const TRUCK_TIRE_HALF = 0.54;
const KAIDO_FRONT_AXLE = 0.303;
const KAIDO_REAR_AXLE = 0.276;
const KAIDO_TRACK = 1.08;
const KAIDO_WHEEL_R = 0.348;
const KAIDO_WHEEL_W = 0.27;
const RONIN_FRONT_AXLE = 0.279;
const RONIN_REAR_AXLE = 0.285;
const RONIN_TRACK = 1.06;
const RONIN_WHEEL_R = 0.342;
const RONIN_FRONT_W = 0.25;
const RONIN_REAR_W = 0.27;
const TOFU_FRONT_AXLE = 0.3145;
const TOFU_REAR_AXLE = 0.2563;
const TOFU_TRACK = 1.07;
const TOFU_WHEEL_R = 0.308;
const TOFU_WHEEL_W = 0.20;
const SHOGUN_FRONT_AXLE = 0.282;
const SHOGUN_REAR_AXLE = 0.298;
const SHOGUN_TRACK = 1.08;
const SHOGUN_WHEEL_R = 0.331;
const SHOGUN_WHEEL_W = 0.225;
// Tripo GLB hubs (z 0.274/-0.306, x 0.2135, r 0.0955): the GLB is toy-tall, so fitArches gets a smaller radius (Y scale 3.56) than length scale (4.7).
const ESCORT_FRONT_Z = 1.288;
const ESCORT_REAR_Z = -1.438;
const ESCORT_HUB_X = 0.93;
const ESCORT_WHEEL_R = 0.34;
const ESCORT_WHEEL_W = 0.28;
// Tripo GLB hubs (z 0.325/-0.2805, x 0.2434, r 0.0876) × 5 on length, × 4.17 on track (2.4 m wide); radius 0.37 flattens the body to Y 4.22.
const CHARGER_FRONT_Z = 1.626;
const CHARGER_REAR_Z = -1.403;
const CHARGER_HUB_X = 1.015;
const CHARGER_WHEEL_R = 0.37;
const CHARGER_WHEEL_W = 0.3;
// Tripo GLB hubs (z 0.2735/-0.2865, x 0.222, r 0.089) × 5.35 on length, × 4.3 on track, radius 0.392 gives Y 4.4 (1.74 m tall).
const PICKUP_FRONT_Z = 1.463;
const PICKUP_REAR_Z = -1.533;
const PICKUP_HUB_X = 0.955;
const PICKUP_WHEEL_R = 0.392;
const PICKUP_WHEEL_W = 0.32;
const FUOCO_FRONT_Z = 1.199;
const FUOCO_REAR_Z = -1.455;
const FUOCO_HUB_X = 0.955;
const FUOCO_FRONT_R = 0.35;
const FUOCO_REAR_R = 0.354;
const FUOCO_FRONT_W = 0.3;
const FUOCO_REAR_W = 0.34;
const MOTO_FRONT_AXLE = 0.34;
const MOTO_REAR_AXLE = 0.34;
const MOTO_FRONT_R = 0.31;
const MOTO_REAR_R = 0.315;
const MOTO_FRONT_W = 0.125;
const MOTO_REAR_W = 0.185;
const INTERCEPTOR_FRONT_Z = 1.336;
const INTERCEPTOR_REAR_Z = -1.409;
const INTERCEPTOR_HUB_X = 0.906;
const INTERCEPTOR_WHEEL_R = 0.413;
const INTERCEPTOR_WHEEL_W = 0.340;
const C5_FRONT_Z = 1.307;
const C5_REAR_Z = -1.405;
const C5_HUB_X = 0.898;
const C5_WHEEL_R = 0.36;
const C5_WHEEL_W = 0.3;
const KANJO_FRONT_AXLE = 0.270;
const HATCH_FRONT_AXLE = 0.2875;
const HATCH_REAR_AXLE = 0.330;
const HATCH_TRACK = 0.972;
const HATCH_WHEEL_R = 0.335;
const HATCH_WHEEL_W = 0.21;
// Tripo GLB hubs (z 0.2838/-0.3149, x 0.1832/0.2071, r 0.0784/0.0823) × 4.7, radius × 4.5 to sit with the family.
const COUNTACH_FRONT_Z = 1.334;
const COUNTACH_REAR_Z = -1.48;
const COUNTACH_FRONT_X = 0.861;
const COUNTACH_REAR_X = 0.973;
const COUNTACH_FRONT_R = 0.353;
const COUNTACH_REAR_R = 0.37;
const COUNTACH_FRONT_W = 0.28;
const COUNTACH_REAR_W = 0.4;
const DMC_FRONT_AXLE = 0.30;
const DMC_REAR_AXLE = 0.276;
const DMC_TRACK = 1.06;
const DMC_FRONT_R = 0.315;
const DMC_REAR_R = 0.345;
const DMC_FRONT_W = 0.21;
const DMC_REAR_W = 0.25;
const MUSCLE_FRONT_AXLE = 0.283;
const MUSCLE_REAR_AXLE = 0.274;
const MUSCLE_TRACK = 1.06;
const MUSCLE_FRONT_R = 0.36;
const MUSCLE_REAR_R = 0.365;
const MUSCLE_FRONT_W = 0.265;
const MUSCLE_REAR_W = 0.285;
const KANSAINX_FRONT_AXLE = 0.29;
const KANSAINX_REAR_AXLE = 0.285;
const KANSAINX_TRACK = 0.855;
const KANSAINX_WHEEL_R = 0.356;
const KANSAINX_WHEEL_W = 0.307;
const TAXI_FRONT_AXLE = 0.2999;
const TAXI_REAR_AXLE = 0.2832;
const TAXI_TRACK = 1.07;
const TAXI_WHEEL_R = 0.338;
const TAXI_WHEEL_W = 0.219;
const SEDAN_AXLE = 0.2915;
const SEDAN_TRACK = 0.965;
const SEDAN_WHEEL_R = 0.36;
const SEDAN_WHEEL_W = 0.215;
const APEX_FRONT_AXLE = 0.281;
const APEX_REAR_AXLE = 0.2856;
const APEX_TRACK = 1.07;
const APEX_WHEEL_R = 0.337;
const APEX_WHEEL_W = 0.24;   
const ESPRIT_FRONT_AXLE = 0.2791;
const ESPRIT_REAR_AXLE = 0.2774;
const ESPRIT_TRACK = 1.054;
const ESPRIT_WHEEL_R = 0.334;
const ESPRIT_WHEEL_W = 0.25;

export function getSpokedWheelGeo(
  geoCache: Map<string, THREE.BufferGeometry>,
  graphics: GraphicsService,
  distant = false,
): THREE.BufferGeometry {
  const key = distant ? 'spokedWheelFar' : 'spokedWheel';
  const cached = geoCache.get(key);
  if (cached) return cached;

  const entries: MergeEntry[] = [];

  const tireM = new THREE.Matrix4().makeScale(1, 2, 2);
  entries.push({ geo: graphics.geo['wheel'], matrix: tireM, color: 0x0e1015 });

  for (const side of [-1, 1]) {
    const discM = new THREE.Matrix4();
    discM.makeTranslation(side * 0.38, 0, 0);
    discM.scale(new THREE.Vector3(0.04, 1.30, 1.30));
    entries.push({ geo: graphics.geo['wheel'], matrix: discM, color: 0xc4cbd4 });

    if (distant) continue;

    const rimM = new THREE.Matrix4();
    rimM.makeTranslation(side * 0.51, 0, 0);
    rimM.scale(new THREE.Vector3(0.04, 1.18, 1.18));
    entries.push({ geo: graphics.geo['wheel'], matrix: rimM, color: 0x8f97a1 });

    const hubM = new THREE.Matrix4();
    hubM.makeTranslation(side * 0.53, 0, 0);
    hubM.scale(new THREE.Vector3(0.06, 0.45, 0.45));
    entries.push({ geo: graphics.geo['wheel'], matrix: hubM, color: 0x222630 });

    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      const spokeM = new THREE.Matrix4();
      const sy = Math.sin(angle) * 0.35;
      const sz = Math.cos(angle) * 0.35;
      spokeM.makeTranslation(side * 0.52, sy, sz);
      spokeM.multiply(new THREE.Matrix4().makeRotationX(angle));
      spokeM.scale(new THREE.Vector3(0.04, 0.48, 0.12));
      entries.push({ geo: graphics.geo['box'], matrix: spokeM, color: 0x1c2028 });
    }
  }

  const geo = mergeGeos(entries);
  geoCache.set(key, geo);
  return geo;
}

export function wheelSlotsFor(type: VehicleType, spec: VehicleSpec): StylizedWheelSlot[] {
  const L = spec.len, W = spec.wid;
  const wr = spec.cls === 'heavy' ? 0.58 : (spec.cls === 'van' ? 0.46 : (spec.cls === 'bike' ? 0.30 : 0.38));
  const ww = spec.cls === 'heavy' ? 0.44 : (spec.cls === 'van' ? 0.34 : 0.30);
  const wy = wr;
  const slots: StylizedWheelSlot[] = [];

  const addSlot = (x: number, y: number, z: number, r: number, w: number, front: boolean): void => {
    slots.push({ x, y, z, r, w, front });
  };

  const addAxle = (z: number, axleW: number, y: number, r: number, w: number, front: boolean): void => {
    const flushX = axleW / 2 - w * 0.12;
    addSlot(flushX, y, z, r, w, front);
    addSlot(-flushX, y, z, r, w, front);
  };

  if (spec.cls === 'bike') {
    addSlot(0, MOTO_FRONT_R, L * MOTO_FRONT_AXLE, MOTO_FRONT_R, MOTO_FRONT_W, true);
    addSlot(0, MOTO_REAR_R, -L * MOTO_REAR_AXLE, MOTO_REAR_R, MOTO_REAR_W, false);
  } else if (type === 'truck') {
    const axle = (spec.len * CONFIG.WHEELBASE_RATIO) / 2;
    addAxle(axle, W * TRUCK_FRONT_TRACK_RATIO, wy, wr, ww, true);
    const rearOuterX = (W * TRUCK_REAR_TRACK_RATIO) / 2 - ww * 0.12;
    const rearInnerX = rearOuterX - ww * TRUCK_TIRE_HALF * 2 - TRUCK_REAR_DUAL_GAP;
    for (const side of [1, -1]) {
      addSlot(side * rearOuterX, wy, -axle, wr, ww, false);
      addSlot(side * rearInnerX, wy, -axle, wr, ww, false);
    }
  } else if (type === 'bus') {
    const width = W * BUS_GLB_WIDTH_RATIO;
    const radius = spec.hgt * 0.19173;
    const front = L * BUS_GLB_LENGTH_RATIO * 0.24645;
    for (const side of [1, -1]) {
      const x = side * width * 0.32665;
      addSlot(x, radius, front, radius, width * 0.1566, true);
      addSlot(x, radius, front - L * BUS_WHEELBASE_RATIO, radius, width * 0.1566, false);
    }
  } else if (spec.cls === 'heavy' || type === 'swat') {
    addAxle(L * 0.32, W * 1.0, wy, wr, ww, true);
    addAxle(-L * 0.18, W * 1.0, wy, wr, ww, false);
    addAxle(-L * 0.38, W * 1.0, wy, wr, ww, false);
  } else if (type === 'van') {
    const radius = spec.hgt * 0.199;
    for (const side of [1, -1]) {
      const x = side * W * 0.392;
      addSlot(x, radius, L * 0.324, radius, W * 0.154, true);
      addSlot(x, radius, -L * 0.297, radius, W * 0.154, false);
    }
  } else if (type === 'bavarian') {
    for (const s of E30_SLOTS) addSlot(s.x, s.y, s.z, s.r, s.w, s.front);
  } else if (type === 'kanjo') {
    const radius = spec.hgt * 0.240;
    for (const side of [1, -1]) {
      const hubX = side * W * 0.440;
      addSlot(hubX, radius, L * KANJO_FRONT_AXLE, radius, W * 0.15, true);
      addSlot(hubX, radius, L * (KANJO_FRONT_AXLE - KANJO_WHEELBASE_RATIO), radius, W * 0.15, false);
    }
  } else if (type === 'hatch') {
    addAxle(L * HATCH_FRONT_AXLE, W * HATCH_TRACK, HATCH_WHEEL_R, HATCH_WHEEL_R, HATCH_WHEEL_W, true);
    addAxle(-L * HATCH_REAR_AXLE, W * HATCH_TRACK, HATCH_WHEEL_R, HATCH_WHEEL_R, HATCH_WHEEL_W, false);
  } else if (type === 'sedan') {
    addAxle(L * SEDAN_AXLE, W * SEDAN_TRACK, SEDAN_WHEEL_R, SEDAN_WHEEL_R, SEDAN_WHEEL_W, true);
    addAxle(-L * SEDAN_AXLE, W * SEDAN_TRACK, SEDAN_WHEEL_R, SEDAN_WHEEL_R, SEDAN_WHEEL_W, false);
  } else if (type === 'taxi') {
    addAxle(L * TAXI_FRONT_AXLE, W * TAXI_TRACK, TAXI_WHEEL_R, TAXI_WHEEL_R, TAXI_WHEEL_W, true);
    addAxle(-L * TAXI_REAR_AXLE, W * TAXI_TRACK, TAXI_WHEEL_R, TAXI_WHEEL_R, TAXI_WHEEL_W, false);
  } else if (type === 'apex') {
    addAxle(L * APEX_FRONT_AXLE, W * APEX_TRACK, APEX_WHEEL_R, APEX_WHEEL_R, APEX_WHEEL_W, true);
    addAxle(-L * APEX_REAR_AXLE, W * APEX_TRACK, APEX_WHEEL_R, APEX_WHEEL_R, APEX_WHEEL_W, false);
  } else if (type === 'esprit') {
    addAxle(L * ESPRIT_FRONT_AXLE, W * ESPRIT_TRACK, ESPRIT_WHEEL_R, ESPRIT_WHEEL_R, ESPRIT_WHEEL_W, true);
    addAxle(-L * ESPRIT_REAR_AXLE, W * ESPRIT_TRACK, ESPRIT_WHEEL_R, ESPRIT_WHEEL_R, ESPRIT_WHEEL_W, false);
  } else if (type === 'tofu86') {
    addAxle(L * TOFU_FRONT_AXLE, W * TOFU_TRACK, TOFU_WHEEL_R, TOFU_WHEEL_R, TOFU_WHEEL_W, true);
    addAxle(-L * TOFU_REAR_AXLE, W * TOFU_TRACK, TOFU_WHEEL_R, TOFU_WHEEL_R, TOFU_WHEEL_W, false);
  } else if (type === 'kaido') {
    addAxle(L * KAIDO_FRONT_AXLE, W * KAIDO_TRACK, KAIDO_WHEEL_R, KAIDO_WHEEL_R, KAIDO_WHEEL_W, true);
    addAxle(-L * KAIDO_REAR_AXLE, W * KAIDO_TRACK, KAIDO_WHEEL_R, KAIDO_WHEEL_R, KAIDO_WHEEL_W, false);
  } else if (type === 'ronin') {
    addAxle(L * RONIN_FRONT_AXLE, W * RONIN_TRACK, RONIN_WHEEL_R, RONIN_WHEEL_R, RONIN_FRONT_W, true);
    addAxle(-L * RONIN_REAR_AXLE, W * RONIN_TRACK, RONIN_WHEEL_R, RONIN_WHEEL_R, RONIN_REAR_W, false);
  } else if (type === 'delta') {
    const radius = spec.hgt * 0.2265;
    const tireWidth = W * 0.132;
    for (const side of [1, -1]) {
      addSlot(side * W * 0.4233, radius, L * 0.30435, radius, tireWidth, true);
      addSlot(side * W * 0.4233, radius, -L * 0.30362, radius, tireWidth, false);
    }
  } else if (type === 'gol') {
    const radius = spec.hgt * 0.2205;
    const width = W * 0.1344;
    for (const side of [1, -1]) {
      const hubX = side * W * 0.410;
      addSlot(hubX, radius, L * 0.3361, radius, width, true);
      addSlot(hubX, radius, -L * 0.3014, radius, width, false);
    }
  } else if (type === 'escort') {
    for (const side of [1, -1]) {
      addSlot(side * ESCORT_HUB_X, ESCORT_WHEEL_R, ESCORT_FRONT_Z, ESCORT_WHEEL_R, ESCORT_WHEEL_W, true);
      addSlot(side * ESCORT_HUB_X, ESCORT_WHEEL_R, ESCORT_REAR_Z, ESCORT_WHEEL_R, ESCORT_WHEEL_W, false);
    }
  } else if (type === 'shogun') {
    addAxle(L * SHOGUN_FRONT_AXLE, W * SHOGUN_TRACK, SHOGUN_WHEEL_R, SHOGUN_WHEEL_R, SHOGUN_WHEEL_W, true);
    addAxle(-L * SHOGUN_REAR_AXLE, W * SHOGUN_TRACK, SHOGUN_WHEEL_R, SHOGUN_WHEEL_R, SHOGUN_WHEEL_W, false);
  } else if (type === 'interceptor') {
    for (const side of [1, -1]) {
      addSlot(side * INTERCEPTOR_HUB_X, INTERCEPTOR_WHEEL_R, INTERCEPTOR_FRONT_Z, INTERCEPTOR_WHEEL_R, INTERCEPTOR_WHEEL_W, true);
      addSlot(side * INTERCEPTOR_HUB_X, INTERCEPTOR_WHEEL_R, INTERCEPTOR_REAR_Z, INTERCEPTOR_WHEEL_R, INTERCEPTOR_WHEEL_W, false);
    }
  } else if (type === 'interceptor-c5') {
    for (const side of [1, -1]) {
      addSlot(side * C5_HUB_X, C5_WHEEL_R, C5_FRONT_Z, C5_WHEEL_R, C5_WHEEL_W, true);
      addSlot(side * C5_HUB_X, C5_WHEEL_R, C5_REAR_Z, C5_WHEEL_R, C5_WHEEL_W, false);
    }
  } else if (type === 'fuoco') {
    for (const side of [1, -1]) {
      addSlot(side * FUOCO_HUB_X, FUOCO_FRONT_R, FUOCO_FRONT_Z, FUOCO_FRONT_R, FUOCO_FRONT_W, true);
      addSlot(side * FUOCO_HUB_X, FUOCO_REAR_R, FUOCO_REAR_Z, FUOCO_REAR_R, FUOCO_REAR_W, false);
    }
  } else if (type === 'countach') {
    for (const side of [1, -1]) {
      addSlot(side * COUNTACH_FRONT_X, COUNTACH_FRONT_R, COUNTACH_FRONT_Z, COUNTACH_FRONT_R, COUNTACH_FRONT_W, true);
      addSlot(side * COUNTACH_REAR_X, COUNTACH_REAR_R, COUNTACH_REAR_Z, COUNTACH_REAR_R, COUNTACH_REAR_W, false);
    }
  } else if (type === 'dmc') {
    addAxle(L * DMC_FRONT_AXLE, W * DMC_TRACK, DMC_FRONT_R, DMC_FRONT_R, DMC_FRONT_W, true);
    addAxle(-L * DMC_REAR_AXLE, W * DMC_TRACK, DMC_REAR_R, DMC_REAR_R, DMC_REAR_W, false);
  } else if (type === 'kansainx') {
    addAxle(L * KANSAINX_FRONT_AXLE, W * KANSAINX_TRACK, KANSAINX_WHEEL_R, KANSAINX_WHEEL_R, KANSAINX_WHEEL_W, true);
    addAxle(-L * KANSAINX_REAR_AXLE, W * KANSAINX_TRACK, KANSAINX_WHEEL_R, KANSAINX_WHEEL_R, KANSAINX_WHEEL_W, false);
  } else if (type === 'muscle') {
    addAxle(L * MUSCLE_FRONT_AXLE, W * MUSCLE_TRACK, MUSCLE_FRONT_R, MUSCLE_FRONT_R, MUSCLE_FRONT_W, true);
    addAxle(-L * MUSCLE_REAR_AXLE, W * MUSCLE_TRACK, MUSCLE_REAR_R, MUSCLE_REAR_R, MUSCLE_REAR_W, false);
  } else if (type === 'pickup') {
    for (const side of [1, -1]) {
      addSlot(side * PICKUP_HUB_X, PICKUP_WHEEL_R, PICKUP_FRONT_Z, PICKUP_WHEEL_R, PICKUP_WHEEL_W, true);
      addSlot(side * PICKUP_HUB_X, PICKUP_WHEEL_R, PICKUP_REAR_Z, PICKUP_WHEEL_R, PICKUP_WHEEL_W, false);
    }
  } else if (type === 'charger69') {
    for (const side of [1, -1]) {
      addSlot(side * CHARGER_HUB_X, CHARGER_WHEEL_R, CHARGER_FRONT_Z, CHARGER_WHEEL_R, CHARGER_WHEEL_W, true);
      addSlot(side * CHARGER_HUB_X, CHARGER_WHEEL_R, CHARGER_REAR_Z, CHARGER_WHEEL_R, CHARGER_WHEEL_W, false);
    }
  } else {
    addAxle(L * 0.31, W * 1.02, wy, wr, ww, true);
    addAxle(-L * 0.31, W * 1.02, wy, wr, ww, false);
  }
  return slots;
}

export function attachWheelsToVehicle(
  v: Vehicle,
  geoCache: Map<string, THREE.BufferGeometry>,
  graphics: GraphicsService,
  bodyMat: THREE.MeshStandardMaterial,
): void {
  const wheelGeo = getSpokedWheelGeo(geoCache, graphics);
  v.wheels = [];
  v.frontWheelPivots = [];

  for (const slot of wheelSlotsFor(v.type, v.spec)) {
    const wheel = new THREE.Mesh(wheelGeo, bodyMat);
    wheel.scale.set(slot.w, slot.r, slot.r);
    wheel.castShadow = true;

    if (slot.front) {
      const pivot = new THREE.Group();
      pivot.position.set(slot.x, slot.y, slot.z);
      pivot.add(wheel);
      v.body.add(pivot);
      v.frontWheelPivots.push(pivot);
    } else {
      wheel.position.set(slot.x, slot.y, slot.z);
      v.body.add(wheel);
    }
    v.wheels.push(wheel);
  }
}
