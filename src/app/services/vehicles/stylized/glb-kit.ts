import * as THREE from 'three';
import { VehicleType } from '../../../models/types';
import { addWheelSet, makeMesh } from './kit';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';
import { StylizedRig, StylizedRigContext, StylizedRigModule } from './types';

const EMPTY = new THREE.BufferGeometry();

// Bare kit under a GLB body: wheel slots, steering pivots, lamp state, empty blinker groups and (police) siren meshes the game toggles.
// The GLB supplies the body, the lamps (textureLamps) and the wheels (`rim`), so nothing here is drawn.
export function glbKitModule(types: readonly VehicleType[], tuck: number): StylizedRigModule {
  return {
    types,
    hideOriginalBlinkers: true,
    build(ctx: StylizedRigContext): StylizedRig {
      const root = new THREE.Group();
      const headLamp = makeMesh(EMPTY, ctx.lamps.head, false, false);
      const tailLamp = makeMesh(EMPTY, ctx.lamps.tail, false, false);
      const reverseLamp = makeMesh(EMPTY, ctx.lamps.head, false, false);
      const blinkerL = new THREE.Group();
      const blinkerR = new THREE.Group();
      blinkerL.visible = blinkerR.visible = false;
      root.add(headLamp, tailLamp, reverseLamp, blinkerL, blinkerR);
      const sirenR = ctx.sirens ? makeMesh(EMPTY, ctx.sirens.sirenR, false, false) : undefined;
      const sirenB = ctx.sirens ? makeMesh(EMPTY, ctx.sirens.sirenB, false, false) : undefined;
      for (const siren of [sirenR, sirenB]) {
        if (!siren) continue;
        siren.visible = false;
        root.add(siren);
      }
      const { wheels, frontWheelPivots } = addWheelSet(root, ctx.slots, EMPTY, WHEEL_MATERIALS as THREE.Material[], tuck);
      return { root, bodyMesh: headLamp, refs: { wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR, sirenR, sirenB }, baseColor: ctx.bodyColor };
    },
    disposeAssets: () => undefined,
  };
}
