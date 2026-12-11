import * as THREE from 'three';
import { AssetCache, addLampOverlays, addWheelSet, assetKey, makeMesh } from '../kit';
import { StylizedRig, StylizedRigContext, StylizedRigModule, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { VehicleType } from '../../../../models/types';
import { LoftMaterials } from './materials';
import { UNDERGLOW_NAME, underglowGeometry } from './glow';

export interface LoftLampMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

/** Faróis escamoteáveis: `lens` substitui o overlay de farol, que não pode ficar visível com eles fechados. */
export interface LoftPopupAssets {
  closed: THREE.BufferGeometry;
  open: THREE.BufferGeometry;
}

export interface LoftAssets {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  headOverlay: THREE.BufferGeometry;
  tailOverlay: THREE.BufferGeometry;
  reverseOverlay: THREE.BufferGeometry;
  blinkerL: THREE.BufferGeometry;
  blinkerR: THREE.BufferGeometry;
  popups?: LoftPopupAssets;
}

export interface LoftRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headLamp: THREE.Mesh;
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Object3D;
  blinkerL: THREE.Group;
  blinkerR: THREE.Group;
}

export interface LoftRigConfig {
  name: string;
  defaultColor: number;
  tuck: number;
  materials: LoftMaterials;
  underglow?: number;
  assets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): LoftAssets;
}

export interface LoftRigBuilder {
  build(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], mats: LoftLampMaterials, bodyColor?: number): LoftRig;
  setPopups(open: boolean): void;
  dispose(): void;
}

function blinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

export function loftRigBuilder(config: LoftRigConfig): LoftRigBuilder {
  const cache = new AssetCache<LoftAssets>();
  const glowCache = new AssetCache<THREE.BufferGeometry>();
  return {
    build(spec, slots, mats, bodyColor = config.defaultColor) {
      const assets = cache.get(assetKey(spec, slots), () => config.assets(spec, slots));
      const shared = config.materials.shared();
      const root = new THREE.Group();
      root.name = `stylized_${config.name}_rig`;
      const bodyMesh = makeMesh(assets.body, config.materials.body(bodyColor), true, true);
      root.add(
        bodyMesh,
        makeMesh(assets.trim, shared.trim, true, false),
        makeMesh(assets.glass, shared.glass, false, false),
      );
      const { wheels, frontWheelPivots } = addWheelSet(root, slots, config.materials.wheel(), [shared.tire, shared.wheel], config.tuck);
      const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
        root,
        { head: assets.headOverlay, tail: assets.tailOverlay, reverse: assets.reverseOverlay },
        { head: assets.popups ? shared.popupLens : mats.head, tail: mats.tail, reverse: shared.reverse },
      );
      const blinkerL = blinkerGroup(assets.blinkerL, mats.blinker);
      const blinkerR = blinkerGroup(assets.blinkerR, mats.blinker);
      root.add(blinkerL, blinkerR);
      if (assets.popups) {
        root.add(
          makeMesh(assets.popups.closed, shared.popupClosed, false, true),
          makeMesh(assets.popups.open, shared.popupOpen, true, false),
        );
      }
      const glowColor = config.underglow;
      if (glowColor !== undefined) {
        const glow = makeMesh(glowCache.get(assetKey(spec, slots), () => underglowGeometry(spec, glowColor)), shared.glow, false, false);
        glow.name = UNDERGLOW_NAME;
        root.add(glow);
      }
      return { root, bodyMesh, wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR };
    },
    setPopups(open) {
      config.materials.setPopups(open);
    },
    dispose() {
      for (const assets of cache.values()) {
        assets.popups?.closed.dispose();
        assets.popups?.open.dispose();
        assets.body.dispose();
        assets.trim.dispose();
        assets.glass.dispose();
        assets.headOverlay.dispose();
        assets.tailOverlay.dispose();
        assets.reverseOverlay.dispose();
        assets.blinkerL.dispose();
        assets.blinkerR.dispose();
      }
      cache.clear();
      for (const geo of glowCache.values()) geo.dispose();
      glowCache.clear();
      config.materials.dispose();
    },
  };
}

export function loftRigModule(types: readonly VehicleType[], rig: LoftRigBuilder): StylizedRigModule {
  return {
    types,
    hideOriginalBlinkers: true,
    build(ctx: StylizedRigContext): StylizedRig {
      const built = rig.build(ctx.spec, ctx.slots, ctx.lamps, ctx.bodyColor);
      return {
        root: built.root,
        bodyMesh: built.bodyMesh,
        refs: {
          wheels: built.wheels,
          frontWheelPivots: built.frontWheelPivots,
          headLamp: built.headLamp,
          tailLamp: built.tailLamp,
          reverseLamp: built.reverseLamp,
          blinkerL: built.blinkerL,
          blinkerR: built.blinkerR,
        },
        baseColor: ctx.bodyColor,
      };
    },
    disposeAssets: rig.dispose,
  };
}
