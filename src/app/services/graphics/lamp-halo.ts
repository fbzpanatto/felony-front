import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { realRears } from '../game/dev-trials';
import { MODEL_LENS, tailLenses, type Lens } from '../vehicles/car-rears';
import { lampOverlay } from '../vehicles/stylized/kaido/glb-texture-lamps';
import { renderOrigin } from './render-origin';
import { overRain } from './over-rain';
import { TailTrail } from './tail-trail';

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
/** Half size of the glow around a lamp, m. The light spreads the same distance past the edge of a small lamp and of a big one. */
const GLOW = [0.82, 0.52] as const;
const SPREAD = 1.6;
const STREAK_LENGTH = 4.2;
const STREAK_WIDTH = 0.22;
const STREAK_GAIN = 1.1;
type Car = Pick<Vehicle, 'type' | 'mesh' | 'body' | 'headLamp' | 'tailLamp' | 'braking' | 'tractor' | 'trailer'>;

/** Lamps lit in this picture, the driven car first. Wet ground mirrors them. */
export const litLamps: { count: number; centers?: THREE.BufferAttribute; colors?: THREE.BufferAttribute } = { count: 0 };

export class LampHalo {
  private readonly direction = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly centers = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly sizes = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
  private readonly batch = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 lampCenter;
      attribute vec4 lampColor;
      attribute vec2 lampSize;
      varying vec2 offset;
      varying vec4 glowColor;
      void main() {
        offset = position.xy;
        glowColor = lampColor;
        vec4 p = viewMatrix * vec4(lampCenter, 1.0);
        p.z += 0.75;
        p.xy += offset * lampSize;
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

  private readonly streakStart = new THREE.InstancedBufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly streakEnd = new THREE.InstancedBufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly streakPower = new THREE.InstancedBufferAttribute(new Float32Array(2), 1).setUsage(THREE.DynamicDrawUsage);
  private readonly streaks = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `
      attribute vec3 streakStart;
      attribute vec3 streakEnd;
      attribute float streakPower;
      varying vec2 offset;
      varying float power;
      void main() {
        offset = position.xy;
        power = streakPower;
        vec4 a = viewMatrix * vec4(streakStart, 1.0);
        vec4 b = viewMatrix * vec4(streakEnd, 1.0);
        vec2 axis = b.xy - a.xy;
        float reach = length(axis);
        vec2 dir = reach > 1e-4 ? axis / reach : vec2(1.0, 0.0);
        vec4 p = mix(a, b, position.x);
        p.z += 0.3;
        p.xy += vec2(-dir.y, dir.x) * position.y * ${STREAK_WIDTH} * (1.0 - 0.6 * clamp(position.x, 0.0, 1.0));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float power;
      void main() {
        float t = clamp(offset.x, 0.0, 1.0);
        float y2 = offset.y * offset.y;
        float core = exp2(-8.0 * y2);
        float tail = (1.0 - t) * (1.0 - t);
        float head = smoothstep(-0.06, 0.03, offset.x);
        vec3 red = mix(vec3(1.0, 0.022, 0.009), vec3(1.0, 0.22, 0.1), core * core * (1.0 - t) * 0.6);
        gl_FragColor = vec4(red, (0.7 * core + 0.3 * exp2(-2.0 * y2)) * tail * head * power);
      }`,
  }));

  private readonly trail = new TailTrail();

  constructor() {
    for (const mesh of [this.batch, this.streaks, this.trail.mesh]) {
      const { material } = overRain(mesh);
      material.blendSrc = THREE.SrcAlphaFactor;
      material.blendDst = THREE.OneFactor;
      material.blendSrcAlpha = THREE.ZeroFactor;
      material.blendDstAlpha = THREE.OneFactor;
    }
    const streaks = this.streaks.geometry;
    streaks.setAttribute('position', new THREE.Float32BufferAttribute([-0.06,-1,0, 1,-1,0, 1,1,0, -0.06,1,0], 3));
    streaks.setIndex([0,1,2, 0,2,3]);
    streaks.setAttribute('streakStart', this.streakStart);
    streaks.setAttribute('streakEnd', this.streakEnd);
    streaks.setAttribute('streakPower', this.streakPower);
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 5;
    this.streaks.name = 'vehicle-tail-streaks';
    const geometry = this.batch.geometry;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
    geometry.setIndex([0,1,2, 0,2,3]);
    geometry.setAttribute('lampCenter', this.centers);
    geometry.setAttribute('lampColor', this.colors);
    geometry.setAttribute('lampSize', this.sizes);
    this.batch.frustumCulled = false;
    this.batch.renderOrder = 5;
    this.batch.name = 'vehicle-lamp-halos';
  }

  begin(anime = false): void {
    const blend = anime ? THREE.CustomBlending : THREE.AdditiveBlending;
    this.batch.material.blending = this.streaks.material.blending = this.trail.mesh.material.blending = blend;
    this.batch.geometry.instanceCount = litLamps.count = 0;
    this.batch.visible = false;
    this.streaks.geometry.instanceCount = 0;
    this.streaks.visible = false;
  }

  /** Light trail behind lit tail lamps; `amount` is the speed blur level, so both share speed and nitro. */
  streak(vehicle: Car | null, amount: number): void {
    if (amount <= 0.01 || !vehicle?.mesh?.visible || !vehicle.body?.visible || !vehicle.tailLamp?.visible) return;
    const lamp = lampOverlay(vehicle.body, 'tail');
    if (!lamp?.visible) return;
    const points = lensCenters(lamp, -1);
    if (!points.length) return;
    lamp.updateWorldMatrix(true, false);
    this.forward.set(0, 0, -STREAK_LENGTH * amount).applyQuaternion(vehicle.mesh.quaternion);
    const power = amount * STREAK_GAIN * (vehicle.braking ? 1.5 : 1);
    const geometry = this.streaks.geometry;
    for (const point of points.slice(0, 2)) {
      const i = geometry.instanceCount++;
      this.point.copy(point).applyMatrix4(lamp.matrixWorld);
      this.streakStart.setXYZ(i, this.point.x, this.point.y, this.point.z);
      this.point.add(this.forward);
      this.streakEnd.setXYZ(i, this.point.x, this.point.y, this.point.z);
      this.streakPower.setX(i, power);
    }
  }

  /** Light left along the path of the tail lamps. Called every frame, lit or not, so the path has no holes; null forgets it. */
  follow(vehicle: Car | null, dt: number, night: number): void {
    const rear = vehicle?.trailer ?? vehicle;
    if (rear?.mesh?.visible && rear.body?.visible) this.trail.update(rear, rear.body, tailLenses(rear), dt, night);
    else this.trail.clear();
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
    // The lamps of a tractor are out of sight under its trailer.
    if (rear && realRears() && vehicle.trailer) return;
    const lenses: readonly Lens[] | undefined = rear && realRears() ? tailLenses(vehicle) : undefined;
    const lamp = lenses ? vehicle.body : lampOverlay(vehicle.body, rear ? 'tail' : 'head');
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
    const points: readonly (THREE.Vector3 | Lens)[] = lenses ?? lensCenters(lamp as THREE.Mesh, rear ? -1 : 1);
    if (!points.length) return;
    const share = points.length > 2 ? 0.7 : 1;
    lamp.updateWorldMatrix(true, false);
    for (const point of points) {
      const i = this.batch.geometry.instanceCount;
      if (i >= capacity) break;
      this.point.copy(point).applyMatrix4(lamp.matrixWorld);
      this.centers.setXYZ(i, this.point.x, this.point.y, this.point.z);
      this.colors.setXYZW(i, 1, rear ? 0.022 : 0.89, rear ? 0.009 : 0.71, strength * share);
      const { w, h } = lenses ? point as Lens : MODEL_LENS;
      this.sizes.setXY(i, GLOW[0] + SPREAD * (w - MODEL_LENS.w), GLOW[1] + SPREAD * (h - MODEL_LENS.h));
      this.batch.geometry.instanceCount++;
    }
  }

  /** In the scene while the game loads, so their shaders are ready for the first lit lamp. */
  mount(scene: THREE.Scene): void {
    this.batch.visible = this.streaks.visible = false;
    scene.add(this.batch, this.streaks, this.trail.mesh);
  }

  submit(scene: THREE.Scene): void {
    Object.assign(litLamps, { count: this.batch.geometry.instanceCount, centers: this.centers, colors: this.colors });
    if (this.streaks.geometry.instanceCount) {
      if (this.streaks.parent !== scene) scene.add(this.streaks);
      this.streakStart.needsUpdate = true;
      this.streakEnd.needsUpdate = true;
      this.streakPower.needsUpdate = true;
      this.streaks.visible = true;
    }
    if (!this.batch.geometry.instanceCount) return;
    if (this.batch.parent !== scene) scene.add(this.batch);
    this.centers.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.sizes.needsUpdate = true;
    this.batch.visible = true;
  }

  dispose(): void {
    this.trail.dispose();
    this.batch.removeFromParent();
    this.batch.geometry.dispose();
    this.batch.material.dispose();
    this.streaks.removeFromParent();
    this.streaks.geometry.dispose();
    this.streaks.material.dispose();
  }
}
