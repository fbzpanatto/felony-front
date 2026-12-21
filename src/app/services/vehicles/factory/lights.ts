import * as THREE from 'three';
import { GraphicsService } from '../../graphics.service';
import { Vehicle } from '../../../models/vehicle';

let flare: THREE.DataTexture | undefined;

function sirenFlare(): THREE.DataTexture {
  if (flare) return flare;
  const width = 128, height = 48;
  const pixels = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    const v = ((2 * y + 1) / height - 1) ** 2;
    for (let x = 0; x < width; x++) {
      const u = ((2 * x + 1) / width - 1) ** 2;
      const halo = .48 * Math.exp(-10 * u - 5 * v);
      const streak = .52 * Math.exp(-4 * u - 110 * v);
      pixels[4 * (width * y + x) + 3] = Math.round(255 * (halo + streak));
    }
  }
  flare = new THREE.DataTexture(pixels, width, height);
  flare.magFilter = THREE.LinearFilter;
  flare.minFilter = THREE.LinearMipmapLinearFilter;
  flare.generateMipmaps = true;
  flare.needsUpdate = true;
  return flare;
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
): void {
  if (v.role !== 'police') return;

  const sy = roofY === undefined ? v.spec.hgt * (v.spec.cls === 'car' ? 0.92 : 1.02) + 0.42 : roofY + 0.138;
  v.sirenR = new THREE.Mesh(graphics.geo['box'], graphics.mat['neonRed']);
  v.sirenB = new THREE.Mesh(graphics.geo['box'], sirenBMat);

  v.sirenR.scale.set(0.62, 0.18, 0.34); v.sirenR.position.set(-0.38, sy + 0.012, -0.15);
  v.sirenB.scale.set(0.62, 0.18, 0.34); v.sirenB.position.set(0.38, sy + 0.012, -0.15);

  const bar = new THREE.Mesh(graphics.geo['box'], graphics.mat['dark']);
  bar.scale.set(1.5, 0.10, 0.36); bar.position.set(0, sy - 0.10 + 0.012, -0.15);
  v.body.add(v.sirenR, v.sirenB, bar);

  attachRigSirenGlow(v, graphics, v.sirenR.position);
}

export function attachRigSirenGlow(v: Vehicle, graphics: GraphicsService, at: THREE.Vector3): void {
  v.sirenGlow = new THREE.Sprite(graphics.matSprite['glow'].clone());
  v.sirenGlow.material.map = sirenFlare();
  v.sirenGlow.material.opacity = 0;
  v.sirenGlow.visible = false;
  v.sirenGlow.scale.set(2.8, 0.8, 1);
  v.sirenGlow.position.copy(at);
  v.body.add(v.sirenGlow);
  v.sirenR!.visible = v.sirenB!.visible = false;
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
