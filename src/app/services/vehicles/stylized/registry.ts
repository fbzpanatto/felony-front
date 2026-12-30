import { BOLO_WHEEL_MATERIALS } from './kaido/glb-wheel';
import { VehicleType } from '../../../models/types';
import {
  STYLIZED_POLICE_TYPES,
  buildStylizedPoliceRig,
  disposeStylizedPoliceAssets,
} from '../stylized-police-car';
import { CHEVETTE_GLB } from './chevette-glb';
import { GOL_GLB } from './gol-glb';
import { POWERRAGE_GLB } from './powerrage-glb';
import { TTRS_GLB } from './ttrs-glb';
import { DEORA_GLB } from './deora-glb';
import { MACH6_GLB } from './mach6-glb';
import { TTRS_CUP_GLB } from './ttrs-cup-glb';
import { DELTA_GLB } from './delta-glb';
import { BUS_GLB } from './bus-glb';
import {
  STYLIZED_TRUCK_TYPES,
  buildStylizedTruckRig,
  disposeStylizedTruckAssets,
} from '../stylized-truck-car';
import { preloadTruckCab } from './truck/glb';
import { SEMI_MODULE } from './semi/rig';
import { VAN_GLB } from './van-glb';
import { STYLIZED_SHOGUN_TYPES } from '../stylized-shogun-car';
import { MOTO_KIT, motoGlbModule } from './moto/glb';
import { glbKitModule } from './glb-kit';
import { KANJO_GLB } from './kanjo-glb';
import { DMC_RIG, STYLIZED_DMC_TYPES } from '../stylized-dmc-car';
import { passengerRigModule } from './passenger/rig';
import { glbRigModule, KAIDO_GLB, INTERCEPTOR_GLB, C5_GLB, SHOGUN_GLB, CHARGER_GLB, SEDAN_GLB, TAXI_GLB, KANSAINX_GLB, RONIN_GLB, ESPRIT_GLB, PICKUP_GLB, HATCH_GLB, APEX_GLB, TOFU_GLB, MUSCLE_GLB, DMC_GLB, BAVARIAN_GLB, ESCORT_GLB, FUOCO_GLB, COUNTACH_GLB, wheelsOnlyModule } from './kaido/glb';
import { SHOGUN_MATERIALS } from './shogun/materials';
import { WHEEL_TUCK as SHOGUN_TUCK } from './shogun/shape';
import { StylizedRig, StylizedRigContext, StylizedRigModule } from './types';

const policeModule: StylizedRigModule = {
  types: STYLIZED_POLICE_TYPES,
  build(ctx: StylizedRigContext): StylizedRig {
    const sirens = ctx.sirens;
    if (!sirens) throw new Error('stylized police rig requires siren materials');
    const rig = buildStylizedPoliceRig(ctx.spec, ctx.slots, {
      head: ctx.lamps.head,
      tail: ctx.lamps.tail,
      sirenR: sirens.sirenR,
      sirenB: sirens.sirenB,
    });
    return {
      root: rig.root,
      bodyMesh: rig.bodyMesh,
      refs: {
        wheels: rig.wheels,
        frontWheelPivots: rig.frontWheelPivots,
        headLamp: rig.headLamp,
        tailLamp: rig.tailLamp,
        reverseLamp: rig.reverseLamp,
        sirenR: rig.sirenR,
        sirenB: rig.sirenB,
      },
    };
  },
  disposeAssets: disposeStylizedPoliceAssets,
};

const pickupModule = glbRigModule(glbKitModule(['pickup'], 0), PICKUP_GLB);

const busModule = glbRigModule(glbKitModule(['bus'], 0), BUS_GLB);

const truckModule: StylizedRigModule = {
  ready: preloadTruckCab,
  types: STYLIZED_TRUCK_TYPES,
  hideOriginalBlinkers: true,
  build(ctx: StylizedRigContext): StylizedRig {
    const rig = buildStylizedTruckRig(ctx.spec, ctx.slots, {
      head: ctx.lamps.head,
      tail: ctx.lamps.tail,
      blinker: ctx.lamps.blinker,
    }, ctx.bodyColor);
    return {
      root: rig.root,
      bodyMesh: rig.bodyMesh,
      refs: {
        wheels: rig.wheels,
        frontWheelPivots: rig.frontWheelPivots,
        headLamp: rig.headLamp,
        tailLamp: rig.tailLamp,
        reverseLamp: rig.reverseLamp,
        blinkerL: rig.blinkerL,
        blinkerR: rig.blinkerR,
      },
      baseColor: ctx.bodyColor,
    };
  },
  disposeAssets: disposeStylizedTruckAssets,
};

const vanModule = glbRigModule(glbKitModule(['van'], 0), VAN_GLB);


const kanjoModule = glbRigModule(glbKitModule(['kanjo'], 0), KANJO_GLB);
const hatchModule = glbRigModule(glbKitModule(['hatch'], 0.14), HATCH_GLB);
const sedanModule = glbRigModule(glbKitModule(['sedan'], 0.13), SEDAN_GLB);
const taxiModule = glbRigModule(glbKitModule(['taxi'], 0.13), TAXI_GLB);
const bavarianModule = glbRigModule(glbKitModule(['bavarian'], 0), BAVARIAN_GLB);
const apexModule = glbRigModule(glbKitModule(['apex'], 0.195), APEX_GLB);
const espritModule = glbRigModule(glbKitModule(['esprit'], 0.21), ESPRIT_GLB);

const kaidoModule = glbRigModule(glbKitModule(['kaido'], 0.235), KAIDO_GLB);
const roninModule = glbRigModule(glbKitModule(['ronin'], 0.17), RONIN_GLB);
const tofuModule = glbRigModule(glbKitModule(['tofu86'], 0.205), TOFU_GLB);
const shogunModule = glbRigModule(wheelsOnlyModule(STYLIZED_SHOGUN_TYPES, SHOGUN_MATERIALS, SHOGUN_TUCK), SHOGUN_GLB);
const deltaModule = glbRigModule(glbKitModule(['delta'], 0), DELTA_GLB);
const powerRageModule = glbRigModule(glbKitModule(['powerrage'], 0), POWERRAGE_GLB);
const ttrsModule = glbRigModule(glbKitModule(['ttrs'], 0), TTRS_GLB);
const ttrsCupModule = glbRigModule(glbKitModule(['ttrscup'], 0), TTRS_CUP_GLB);
const deoraModule = glbRigModule(glbKitModule(['deora'], 0), DEORA_GLB);
const mach6Module = glbRigModule(glbKitModule(['mach6'], 0), MACH6_GLB);
const chevetteModule = glbRigModule(glbKitModule(['chevette'], 0), CHEVETTE_GLB);
const golModule = glbRigModule(glbKitModule(['gol'], 0), GOL_GLB);
const escortModule = glbRigModule(glbKitModule(['escort'], 0), ESCORT_GLB);
const chargerModule = glbRigModule(glbKitModule(['charger69'], 0), CHARGER_GLB);
const fuocoModule = glbRigModule(glbKitModule(['fuoco'], 0), FUOCO_GLB);
const countachModule = glbRigModule(glbKitModule(['countach'], 0), COUNTACH_GLB);
const dmcModule = glbRigModule(passengerRigModule(STYLIZED_DMC_TYPES, DMC_RIG), DMC_GLB);
const muscleModule = glbRigModule(glbKitModule(['muscle'], 0.19), MUSCLE_GLB);
const kansainxModule = glbRigModule(glbKitModule(['kansainx'], 0), KANSAINX_GLB);
const motoModule = motoGlbModule(MOTO_KIT, 'moto');
const superbikeModule = motoGlbModule(MOTO_KIT, 'superbike');

const patrolModule = glbRigModule(glbKitModule(['interceptor'], 0), {
  ...INTERCEPTOR_GLB, bodyOffsetY: -0.04, rim: 'ten', rimRatio: 0.77,
});
const POLICE_STYLES = { legacy: policeModule, glb: patrolModule };
const POLICE_STYLE: keyof typeof POLICE_STYLES = 'glb';


const swatModule = glbRigModule(glbKitModule(['swat'], 0), {
  ...INTERCEPTOR_GLB, carFinish: true, fixedLivery: 0x111318,
  bodyLivery: 'assets/cars/interceptor/swat-livery.jpg',
  rim: 'bolo', rimMaterials: BOLO_WHEEL_MATERIALS,
});
const c5Module = glbRigModule(glbKitModule(['interceptor-c5'], 0), C5_GLB);

const RIG_MODULES: readonly StylizedRigModule[] = [POLICE_STYLES[POLICE_STYLE], c5Module, swatModule, pickupModule, fuocoModule, motoModule, superbikeModule, busModule, truckModule, SEMI_MODULE, vanModule, kanjoModule, hatchModule, sedanModule, taxiModule, bavarianModule, apexModule, espritModule, kaidoModule, roninModule, tofuModule, shogunModule, chargerModule, countachModule, dmcModule, muscleModule, kansainxModule, escortModule, deltaModule, golModule, chevetteModule, powerRageModule, ttrsModule, ttrsCupModule, deoraModule, mach6Module];

const MODULES_BY_TYPE = new Map<VehicleType, StylizedRigModule>();
for (const module of RIG_MODULES) {
  for (const type of module.types) MODULES_BY_TYPE.set(type, module);
}

export function getStylizedRigModule(type: VehicleType): StylizedRigModule | null {
  return MODULES_BY_TYPE.get(type) ?? null;
}

export function disposeAllStylizedRigAssets(): void {
  for (const module of RIG_MODULES) module.disposeAssets();
}
