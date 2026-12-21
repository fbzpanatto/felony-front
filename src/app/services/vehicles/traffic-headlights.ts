import { IncomingHeadlights } from '../graphics/incoming-headlights';
import { addRailLight, clearRailLights, collectVehicleLights, trafficBeamLimit as LIMIT } from '../graphics/rail-headlights';
import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { placeGroundY } from '../game/place-support';
import { groundLightMask } from '../graphics/ground-light';
import { ROAD_DEPTH } from '../graphics/road-depth';
import { lightSurfaceY } from '../places/campos-town/town-light-surface';
import type { TownWorld } from '../places/campos-town/town-world';
import { renderedForward } from '../graphics/render-interpolator';
import { TRAFFIC_LOD_FAR_DISTANCE_SQUARED } from './traffic-lod';

const LENGTH = 10;
const WIDTH = 3.5;
const STEP = LENGTH / 8;
const LIFT = .09;

function surfaceY(town: TownWorld | null, x: number, z: number): number | null {
  return (town && lightSurfaceY(town, x, z)) ?? placeGroundY(x, z);
}

function createBatch(texture: THREE.Texture, rows: THREE.InstancedBufferAttribute[]): THREE.InstancedMesh {
  const geometry = new THREE.PlaneGeometry(1, 1, 2, 8).rotateX(-Math.PI / 2);
  rows.forEach((row, i) => geometry.setAttribute('floor' + i, row));
  const material = new THREE.ShaderMaterial({
    uniforms: { beam: { value: texture } },
    ...ROAD_DEPTH, ...groundLightMask,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec4 floor0, floor1;
      attribute vec3 floor2, floor3, floor4, floor5, floor6, floor7, floor8;
      varying vec2 beamUV;
      varying vec2 lamp;
      void main() {
        vec3 heights[9] = vec3[9](floor0.xyz, floor1.xyz, floor2, floor3, floor4, floor5, floor6, floor7, floor8);
        vec4 p = instanceMatrix * vec4(position, 1.);
        p.y = heights[gl_VertexID / 3][gl_VertexID % 3];
        lamp = vec2(floor0.w, floor1.w);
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
  readonly incoming = new IncomingHeadlights();
  // Pack lamp spacing and fade into the first two rows to stay within WebGL attribute limits.
  private readonly rows = Array.from({ length: 9 }, (_, i) => {
    const size = i < 2 ? 4 : 3;
    return new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * size), size).setUsage(THREE.DynamicDrawUsage);
  });
  private readonly nearest: Vehicle[] = [];
  private readonly distances = new Float64Array(LIMIT);
  private readonly forward = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private batch?: THREE.InstancedMesh;

  prepare(scene: THREE.Scene, texture: THREE.Texture): THREE.InstancedMesh {
    if (!this.batch) {
      this.batch = createBatch(texture, this.rows);
      this.batch.visible = false;
      this.batch.count = 0;
    }
    if (this.batch.parent !== scene) scene.add(this.batch);
    return this.batch;
  }

  hide(): void {
    clearRailLights();
    this.incoming.count = 0;
    if (this.batch) this.batch.visible = false;
    this.nearest.length = 0;
  }

  update(scene: THREE.Scene, texture: THREE.Texture, x: number, y: number, z: number,
    traffic: readonly Vehicle[], police: readonly Vehicle[], town: TownWorld | null = null, level = 1,
    anime = false, receiver?: Vehicle): void {
    this.hide();
    this.select(traffic, x, y, z);
    this.select(police, x, y, z);
    if (!this.nearest.length) return;
    const batch = this.prepare(scene, texture);
    batch.position.set(x, y, z);
    batch.count = 0;
    for (let i = 0; i < this.nearest.length; i++) {
      const car = this.nearest[i];
      if (!this.fit(car, batch.position, batch.count, this.distances[i], town, level, anime)) continue;
      batch.setMatrixAt(batch.count++, this.matrix);
    }
    if (!batch.count) return;
    if (anime) collectVehicleLights(receiver?.mesh?.position ?? batch.position, receiver?.halfLen ?? 2, this.incoming);
    batch.instanceMatrix.needsUpdate = true;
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

  private fit(car: Vehicle, origin: THREE.Vector3, slot: number, distanceSq: number,
    town: TownWorld | null, level: number, anime: boolean): boolean {
    const p = car.mesh.position;
    const dir = renderedForward(car.mesh, this.forward);
    const length = Math.hypot(dir.x, dir.z);
    if (length < 1e-6) return false;
    const dx = dir.x / length, dz = dir.z / length;
    const bike = car.spec.cls === 'bike';
    const offset = bike ? 0 : car.spec.wid * .36;
    const width = WIDTH + 2 * offset;
    const nose = bike ? car.spec.len * .39 : car.halfLen;
    const height = Math.min(1.1, car.spec.hgt * .46);
    if (!anime) this.incoming.add(origin, p, dx, dz, dir.y / length, height, nose, offset, LENGTH, WIDTH);
    const startX = p.x + dx * nose, startZ = p.z + dz * nose;
    let previous = p.y + dir.y / length * nose;
    for (let i = 0; i < this.rows.length; i++) {
      const x = startX + dx * STEP * i, z = startZ + dz * STEP * i;
      const center = surfaceY(town, x, z) ?? previous + (i ? STEP * dir.y / length : 0);
      if (!Number.isFinite(center) || Math.abs(center - previous) > (i ? .55 : 1)) return false;
      previous = center;
      const left = surfaceY(town, x - dz * width / 2, z + dx * width / 2) ?? center;
      const right = surfaceY(town, x + dz * width / 2, z - dx * width / 2) ?? center;
      const y = center - origin.y + LIFT;
      this.rows[i].setXYZ(slot, y + THREE.MathUtils.clamp(left - center, -.55, .55), y,
        y + THREE.MathUtils.clamp(right - center, -.55, .55));
    }
    const fade = 1 - THREE.MathUtils.smoothstep(distanceSq, 24 ** 2, TRAFFIC_LOD_FAR_DISTANCE_SQUARED);
    addRailLight(p, dx, dz, dir.y / length, height, nose, offset, LENGTH, WIDTH, fade);
    this.rows[0].setW(slot, offset / WIDTH);
    this.rows[1].setW(slot, fade * .16 * level);
    this.matrix.set(
      dz * width, 0, dx * LENGTH, startX - origin.x + dx * LENGTH / 2,
      0, 1, 0, 0,
      -dx * width, 0, dz * LENGTH, startZ - origin.z + dz * LENGTH / 2,
      0, 0, 0, 1,
    );
    return true;
  }
}
