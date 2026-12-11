import * as THREE from 'three';
import { GraphicsService } from '../../graphics.service';
import { VehicleType } from '../../../models/types';
import { Vehicle, VehicleOptions } from '../../../models/vehicle';

export type LampGeoProvider = (
  kind: 'front' | 'rear',
  type: VehicleType,
  color: number,
  opt: VehicleOptions,
) => THREE.BufferGeometry;

export function attachLamps(
  v: Vehicle,
  getGeo: LampGeoProvider,
  lampMatHead: THREE.MeshStandardMaterial,
  lampMatTail: THREE.MeshStandardMaterial,
): void {
  v.headLamp = new THREE.Mesh(getGeo('front', v.type, v.color, v.geoOpt), lampMatHead);
  v.tailLamp = new THREE.Mesh(getGeo('rear', v.type, v.color, v.geoOpt), lampMatTail);
  v.body.add(v.headLamp, v.tailLamp);
}

export function attachBlinkers(
  v: Vehicle,
  graphics: GraphicsService,
  lampMatBlinker: THREE.MeshBasicMaterial,
): void {
  const sy = v.spec.hgt * 0.4;

  const bW = 0.12;
  const bH = 0.12;
  const bL = 0.20;

  const pX = v.spec.wid * 0.45;
  const pZFront = v.spec.len * 0.48;
  const pZRear = -v.spec.len * 0.48;

  v['blinkerL'] = new THREE.Group();
  const bLFront = new THREE.Mesh(graphics.geo['box'], lampMatBlinker);
  bLFront.scale.set(bW, bH, bL);
  bLFront.position.set(pX, sy, pZFront);
  const bLRear = new THREE.Mesh(graphics.geo['box'], lampMatBlinker);
  bLRear.scale.set(bW, bH, bL);
  bLRear.position.set(pX, sy, pZRear);
  v['blinkerL'].add(bLFront, bLRear);
  v['blinkerL'].visible = false;

  v['blinkerR'] = new THREE.Group();
  const bRFront = new THREE.Mesh(graphics.geo['box'], lampMatBlinker);
  bRFront.scale.set(bW, bH, bL);
  bRFront.position.set(-pX, sy, pZFront);
  const bRRear = new THREE.Mesh(graphics.geo['box'], lampMatBlinker);
  bRRear.scale.set(bW, bH, bL);
  bRRear.position.set(-pX, sy, pZRear);
  v['blinkerR'].add(bRFront, bRRear);
  v['blinkerR'].visible = false;

  v.body.add(v['blinkerL'], v['blinkerR']);
}

export function attachSiren(
  v: Vehicle,
  graphics: GraphicsService,
  sirenBMat: THREE.MeshBasicMaterial,
  roofY?: number,
  force = false,
): void {
  if (v.role !== 'police' && !force) return;

  const sy = roofY === undefined ? v.spec.hgt * (v.spec.cls === 'car' ? 0.92 : 1.02) + 0.42 : roofY + 0.138;
  v.sirenR = new THREE.Mesh(graphics.geo['box'], graphics.mat['neonRed']);
  v.sirenB = new THREE.Mesh(graphics.geo['box'], sirenBMat);

  v.sirenR.scale.set(0.62, 0.18, 0.34); v.sirenR.position.set(-0.38, sy + 0.012, -0.15);
  v.sirenB.scale.set(0.62, 0.18, 0.34); v.sirenB.position.set(0.38, sy + 0.012, -0.15);

  const bar = new THREE.Mesh(graphics.geo['box'], graphics.mat['dark']);
  bar.scale.set(1.5, 0.10, 0.36); bar.position.set(0, sy - 0.10 + 0.012, -0.15);
  v.body.add(v.sirenR, v.sirenB, bar);

  v.sirenGlow = new THREE.Sprite(graphics.matSprite['glow'].clone());
  v.sirenGlow.material.color.setHex(0xff2b2b);
  v.sirenGlow.scale.set(6.5, 6.5, 1);
  v.sirenGlow.position.set(0, sy + 0.012, -0.15);
  v.body.add(v.sirenGlow);
}

export function attachRigSirenGlow(v: Vehicle, graphics: GraphicsService, at: THREE.Vector3): void {
  v.sirenGlow = new THREE.Sprite(graphics.matSprite['glow'].clone());
  v.sirenGlow.material.color.setHex(0xff2b2b);
  v.sirenGlow.scale.set(6.5, 6.5, 1);
  v.sirenGlow.position.copy(at);
  v.body.add(v.sirenGlow);
}

export function attachBeam(v: Vehicle, graphics: GraphicsService): void {
  const bike = v.spec.cls === 'bike';
  const length = bike ? 14 : 17;
  const width = bike ? 5 : 4.7;
  const front = bike ? v.spec.len * 0.39 : v.halfLen;

  v.beam = new THREE.Group();
  v.beam.position.set(0, 0.1, front);
  for (const x of bike ? [0] : [-v.spec.wid * 0.36, v.spec.wid * 0.36]) {
    const beam = new THREE.Mesh(graphics.geo['plane'], graphics.mat['beam']);
    beam.position.set(x, 0, length / 2);
    beam.scale.set(width, 1, length);
    beam.renderOrder = 2;
    v.beam.add(beam);
  }
  v.beam.visible = false;
  v.mesh.add(v.beam);
}
