import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { placeGroundY } from '../game/place-support';
import { renderedForward } from '../graphics/render-interpolator';
import { TRAFFIC_LOD_FAR_DISTANCE_SQUARED } from './traffic-lod';

const LIMIT = 8;
const LENGTH = 10;
const WIDTH = 3.5;
const STEP = LENGTH / 8;
const LIFT = 0.065;

function createBatch(texture: THREE.Texture, rows: THREE.InstancedBufferAttribute[],
  lamps: THREE.InstancedBufferAttribute): THREE.InstancedMesh {
  const geometry = new THREE.PlaneGeometry(1, 1, 2, 8).rotateX(-Math.PI / 2);
  rows.forEach((row, i) => geometry.setAttribute('floor' + i, row));
  geometry.setAttribute('lamps', lamps);
  const material = new THREE.ShaderMaterial({
    uniforms: { beam: { value: texture } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 floor0, floor1, floor2, floor3, floor4;
      attribute vec2 lamps;
      varying vec2 beamUV;
      varying vec2 lamp;
      void main() {
        vec3 heights[3] = vec3[3](floor0, floor1, floor2);
        int row = gl_VertexID / 3;
        float d = float(row) * .25;
        vec3 bank = gl_VertexID % 3 == 0 ? floor3 : floor4;
        float side = row < 4 ? mix(bank.x, bank.y, d) : mix(bank.y, bank.z, d - 1.);
        vec4 p = instanceMatrix * vec4(position, 1.);
        p.y = heights[row / 3][row % 3] + (gl_VertexID % 3 == 1 ? 0. : side);
        lamp = lamps;
        beamUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `
      uniform sampler2D beam;
      varying vec2 beamUV;
      varying vec2 lamp;
      void main() {
        float x = (beamUV.x - .5) * (1. + 2. * lamp.x);
        float light = texture2D(beam, vec2(.5 + x - lamp.x, beamUV.y)).a;
        if (lamp.x > 0.) light += texture2D(beam, vec2(.5 + x + lamp.x, beamUV.y)).a;
        gl_FragColor = vec4(1., .84, .64, light * lamp.y);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, LIMIT);
  mesh.name = 'traffic-headlights';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

export class TrafficHeadlights {
  private readonly rows = Array.from({ length: 5 }, () =>
    new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 3), 3).setUsage(THREE.DynamicDrawUsage));
  private readonly lamps = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 2), 2).setUsage(THREE.DynamicDrawUsage);
  private readonly nearest: Vehicle[] = [];
  private readonly distances = new Float64Array(LIMIT);
  private readonly forward = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private batch?: THREE.InstancedMesh;

  hide(): void {
    if (this.batch) this.batch.visible = false;
    this.nearest.length = 0;
  }

  update(scene: THREE.Scene, texture: THREE.Texture, x: number, y: number, z: number,
    traffic: readonly Vehicle[], police: readonly Vehicle[]): void {
    this.hide();
    this.select(traffic, x, y, z);
    this.select(police, x, y, z);
    if (!this.nearest.length) return;
    const batch = this.batch ??= createBatch(texture, this.rows, this.lamps);
    if (batch.parent !== scene) scene.add(batch);
    batch.position.set(x, y, z);
    batch.count = 0;
    for (let i = 0; i < this.nearest.length; i++) {
      const car = this.nearest[i];
      if (!this.fit(car, batch.position, batch.count, this.distances[i])) continue;
      batch.setMatrixAt(batch.count++, this.matrix);
    }
    if (!batch.count) return;
    batch.instanceMatrix.needsUpdate = true;
    this.lamps.needsUpdate = true;
    for (const row of this.rows) row.needsUpdate = true;
    batch.visible = true;
  }

  private select(cars: readonly Vehicle[], x: number, y: number, z: number): void {
    for (const car of cars) {
      if (!car.alive || car.isStored || car.isTrailer || car.role === 'player' || !car.mesh?.visible) continue;
      const p = car.mesh.position;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
      if (d >= TRAFFIC_LOD_FAR_DISTANCE_SQUARED) continue;
      let i = this.nearest.length;
      while (i && this.distances[i - 1] > d) {
        if (i < LIMIT) {
          this.nearest[i] = this.nearest[i - 1];
          this.distances[i] = this.distances[i - 1];
        }
        i--;
      }
      if (i === LIMIT) continue;
      this.nearest[i] = car;
      this.distances[i] = d;
    }
  }

  private fit(car: Vehicle, origin: THREE.Vector3, slot: number, distanceSq: number): boolean {
    const p = car.mesh.position;
    const dir = renderedForward(car.mesh, this.forward);
    const length = Math.hypot(dir.x, dir.z);
    if (length < 1e-6) return false;
    const dx = dir.x / length, dz = dir.z / length;
    const bike = car.spec.cls === 'bike';
    const offset = bike ? 0 : car.spec.wid * .36;
    const width = WIDTH + 2 * offset;
    const nose = bike ? car.spec.len * .39 : car.halfLen;
    const startX = p.x + dx * nose, startZ = p.z + dz * nose;
    let previous = p.y + dir.y / length * nose;
    // Nine centre samples and three pairs of edge samples follow crests and crossfall.
    for (let i = 0; i <= 8; i++) {
      const x = startX + dx * STEP * i, z = startZ + dz * STEP * i;
      const center = placeGroundY(x, z) ?? previous + (i ? STEP * dir.y / length : 0);
      if (!Number.isFinite(center) || Math.abs(center - previous) > (i ? .55 : 1)) return false;
      this.rows[Math.floor(i / 3)].setComponent(slot, i % 3, center - origin.y + LIFT);
      previous = center;
      if (i % 4) continue;
      const left = placeGroundY(x - dz * width / 2, z + dx * width / 2) ?? center;
      const right = placeGroundY(x + dz * width / 2, z - dx * width / 2) ?? center;
      this.rows[3].setComponent(slot, i / 4, THREE.MathUtils.clamp(left - center, -.25, .25));
      this.rows[4].setComponent(slot, i / 4, THREE.MathUtils.clamp(right - center, -.25, .25));
    }
    const fade = 1 - THREE.MathUtils.smoothstep(distanceSq, 24 ** 2, TRAFFIC_LOD_FAR_DISTANCE_SQUARED);
    this.lamps.setXY(slot, offset / WIDTH, fade * .16);
    this.matrix.set(
      dz * width, 0, dx * LENGTH, startX - origin.x + dx * LENGTH / 2,
      0, 1, 0, 0,
      -dx * width, 0, dz * LENGTH, startZ - origin.z + dz * LENGTH / 2,
      0, 0, 0, 1,
    );
    return true;
  }
}
