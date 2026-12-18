import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { lampOverlay } from '../vehicles/stylized/kaido/glb-texture-lamps';
import { renderOrigin } from './render-origin';

const centers = new WeakMap<THREE.BufferGeometry, THREE.Vector3[]>();

function lensCenters(lamp: THREE.Mesh, sign: number): THREE.Vector3[] {
  const geometry = lamp.geometry;
  const cached = centers.get(geometry);
  if (cached) return cached;
  const { index, attributes: { position, uv } } = geometry;
  if (!index || !position) return [];
  const mask = lamp.material instanceof THREE.MeshBasicMaterial ? lamp.material.alphaMap : null;
  const image = mask instanceof THREE.DataTexture ? mask.image : null;
  const sums = [new THREE.Vector3(), new THREE.Vector3()];
  const weights = [0, 0];
  const face = new THREE.Triangle(), point = new THREE.Vector3();
  // The overlay shares the whole body vertex buffer. Only indexed faces belong to the lens.
  let extent = 0;
  for (let i = 0; i < index.count; i++) extent = Math.max(extent, sign * position.getZ(index.getX(i)));
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    face.setFromAttributeAndIndices(position, a, b, c).getMidpoint(point);
    if (sign * point.z < extent * 0.65) continue;
    let weight = face.getArea();
    if (image?.data && uv) {
      const x = Math.floor((uv.getX(a) + uv.getX(b) + uv.getX(c)) * image.width / 3);
      const y = Math.floor((uv.getY(a) + uv.getY(b) + uv.getY(c)) * image.height / 3);
      weight *= image.data[y * image.width + x] ?? 0;
    }
    const side = point.x < 0 ? 0 : 1;
    sums[side].addScaledVector(point, weight);
    weights[side] += weight;
  }
  const result: THREE.Vector3[] = [];
  for (let i = 0; i < sums.length; i++) {
    if (weights[i] > 0) result.push(sums[i].divideScalar(weights[i]));
  }
  centers.set(geometry, result);
  return result;
}

const capacity = 2 * (1 + CONFIG.MAX_TRAFFIC + CONFIG.MAX_POLICE_HARD);
type Car = Pick<Vehicle, 'mesh' | 'body' | 'headLamp' | 'tailLamp' | 'braking'>;

export class LampHalo {
  private readonly direction = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly centers = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly batch = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 lampCenter;
      attribute vec4 lampColor;
      varying vec2 offset;
      varying vec4 glowColor;
      void main() {
        offset = position.xy;
        glowColor = lampColor;
        vec4 p = viewMatrix * vec4(lampCenter, 1.0);
        p.z += 0.75;
        p.xy += offset * vec2(0.82, 0.52);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec4 glowColor;
      void main() {
        vec2 q = offset * offset;
        float glow = 0.085 * exp2(-9.0*q.x - 6.0*q.y);
        float flare = 0.05 * exp2(-5.0*q.x - 180.0*q.y);
        float edge = 1.0 - smoothstep(0.6, 1.0, q.x + q.y);
        gl_FragColor = vec4(glowColor.rgb, (glow + flare) * edge * glowColor.a);
      }`,
  }));

  constructor() {
    const geometry = this.batch.geometry;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
    geometry.setIndex([0,1,2, 0,2,3]);
    geometry.setAttribute('lampCenter', this.centers);
    geometry.setAttribute('lampColor', this.colors);
    this.batch.frustumCulled = false;
    this.batch.renderOrder = 5;
    this.batch.name = 'vehicle-lamp-halos';
  }

  begin(): void {
    this.batch.geometry.instanceCount = 0;
    this.batch.visible = false;
  }

  add(vehicle: Car | null, camera: THREE.Camera, low: boolean, fade = 1): void {
    if (!vehicle?.mesh?.visible || !vehicle.body?.visible || this.batch.geometry.instanceCount >= capacity) return;
    this.forward.set(0, 0, 1).applyQuaternion(vehicle.mesh.quaternion);
    if (camera instanceof THREE.PerspectiveCamera) {
      this.direction.copy(camera.position).sub(vehicle.mesh.position);
      this.direction.x += renderOrigin.x;
      this.direction.z += renderOrigin.z;
      this.direction.normalize();
    } else camera.getWorldDirection(this.direction).negate();
    const facing = this.direction.dot(this.forward);
    const gain = THREE.MathUtils.smoothstep(Math.abs(facing), 0.24, 0.9);
    if (!gain) return;
    const rear = facing < 0;
    const lamp = lampOverlay(vehicle.body, rear ? 'tail' : 'head');
    if (!lamp?.visible) return;
    let power: number;
    if (rear) {
      if (!vehicle.tailLamp?.visible) return;
      power = vehicle.braking ? 1.55 : 0.94;
    } else {
      const driver = vehicle.headLamp?.material;
      if (!(driver instanceof THREE.MeshStandardMaterial) || driver.emissiveIntensity <= 0) return;
      power = Math.min(1, driver.emissiveIntensity / 2.5);
    }
    const strength = gain * power * fade * (low ? 1.3 : 1);
    const points = lensCenters(lamp, rear ? -1 : 1);
    if (!points.length) return;
    lamp.updateWorldMatrix(true, false);
    for (const point of points) {
      const i = this.batch.geometry.instanceCount;
      if (i >= capacity) break;
      this.point.copy(point).applyMatrix4(lamp.matrixWorld);
      this.centers.setXYZ(i, this.point.x, this.point.y, this.point.z);
      this.colors.setXYZW(i, 1, rear ? 0.022 : 0.89, rear ? 0.009 : 0.71, strength);
      this.batch.geometry.instanceCount++;
    }
  }

  submit(scene: THREE.Scene): void {
    if (!this.batch.geometry.instanceCount) return;
    if (this.batch.parent !== scene) scene.add(this.batch);
    this.centers.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.batch.visible = true;
  }

  dispose(): void {
    this.batch.removeFromParent();
    this.batch.geometry.dispose();
    this.batch.material.dispose();
  }
}
