import * as THREE from 'three';
import { VehicleType } from '../../../models/types';

export interface StylizedWheelSlot {
  x: number;
  y: number;
  z: number;
  r: number;
  w: number;
  front: boolean;
}

export interface StylizedRigSpec {
  len: number;
  wid: number;
  hgt: number;
}

export interface StylizedLampMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

export interface StylizedSirenMaterials {
  sirenR: THREE.Material;
  sirenB: THREE.Material;
}

export interface StylizedRigContext {
  spec: StylizedRigSpec;
  slots: readonly StylizedWheelSlot[];
  lamps: StylizedLampMaterials;
  sirens?: StylizedSirenMaterials;
  bodyColor: number;
}

export interface StylizedRigRefs {
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headLamp: THREE.Mesh;
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Object3D;
  sirenR?: THREE.Mesh;
  sirenB?: THREE.Mesh;
  blinkerL?: THREE.Group;
  blinkerR?: THREE.Group;
}

export interface StylizedRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  refs: StylizedRigRefs;
  baseColor?: number;
}

export interface StylizedRigModule {
  readonly types: readonly VehicleType[];
  readonly hideOriginalBlinkers?: boolean;
  build(ctx: StylizedRigContext): StylizedRig;
  disposeAssets(): void;
  ready?(): Promise<void>;
}

export type Vec3 = readonly [number, number, number];
export type Pt = readonly [number, number];
export type Pt3 = readonly [number, number, number];

export const SIDES: readonly number[] = [1, -1];
