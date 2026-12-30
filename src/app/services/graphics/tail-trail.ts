import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { MODEL_LENS, type Lens } from '../vehicles/car-rears';
import { renderOrigin } from './render-origin';

/** Path kept for each lamp: how many points, how far apart (m) and for how long the eye holds them at full speed (s). */
const POINTS = 72;
/** Cars with round lamps have two on each side. */
const LAMPS = 4;
const SPACING = 0.45;
const LAST = 0.95;
/** A lamp that moves further than this in one frame was placed there: respawn, reset, another car. */
const LEAP = 12;
/** Speed where the light starts to show and where it is full, m/s. */
const SPEED = [4, 26] as const;
/** Speed where the trail starts to stretch and where it is longest, m/s. With one hold time for all speeds a slow car drags light to the edge of the screen. */
const STRETCH = [5.5, 34] as const;
/** Share of the hold time left to a slow car, and how fast the trail follows a change of speed, per second. */
const SHORT = 0.06;
const SETTLE = 6;
const BRAKE = 1.6;
/** The tone curve turns a brighter red pink. */
const GAIN = 0.4;
/** What is left of the trail under full daylight, when only the brakes light the lamps. */
const DAY = 0.12;

type Car = Pick<Vehicle, 'tailLamp' | 'braking'>;
interface Mark { x: number; y: number; z: number; power: number; born: number }

/** Red light left hanging in the air along the way the tail lamps really went. It bends with every slide and correction. */
export class TailTrail {
  private readonly lamps: Mark[][] = Array.from({ length: LAMPS }, () => []);
  private readonly point = new THREE.Vector3();
  private readonly center = new THREE.BufferAttribute(new Float32Array(LAMPS * POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly along = new THREE.BufferAttribute(new Float32Array(LAMPS * POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly edge = new THREE.BufferAttribute(new Float32Array(LAMPS * POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly lens = new THREE.BufferAttribute(new Float32Array(LAMPS * POINTS * 2 * 2), 2);
  private car: Car | null = null;
  private lenses: readonly Lens[] | null = null;
  private clock = 0;
  /** 0 for a slow car, 1 for the longest trail. */
  private pace = 0;

  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { pace: { value: 0 } },
    vertexShader: `
      uniform float pace;
      attribute vec3 along;
      attribute vec3 edge;
      attribute vec2 lens;
      varying vec3 ribbon;
      varying float near;
      const vec2 MODEL = vec2(${MODEL_LENS.w}, ${MODEL_LENS.h});
      void main() {
        ribbon = edge;
        vec4 p = viewMatrix * vec4(position, 1.0);
        vec3 path = mat3(viewMatrix) * along;
        vec3 aside = cross(p.xyz, path);
        float size = length(aside);
        float age = edge.y;
        near = smoothstep(1.4, 4.5, -p.z);
        if (size > 1e-5) {
          aside /= size;
          // The band is as wide as the lamp looks from here: its width from behind, its height from the side.
          vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
          vec2 seen = vec2(dot(aside, normalize(cross(path, up) + 1e-6)), dot(aside, up));
          float fit = length(seen * lens) / max(1e-4, length(seen * MODEL));
          p.xyz += aside * edge.x * fit * mix(0.1, mix(0.18, 0.42, pace), sqrt(age));
        }
        p.z += 0.12 * (1.0 - age);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 ribbon;
      varying float near;
      void main() {
        float across = ribbon.x, age = ribbon.y;
        float body = 1.0 - smoothstep(0.55, 1.0, abs(across));
        // Dry-brush lines run along the band, as in drawn light trails, and open up as it fades.
        float brush = 0.5 + 0.5 * sin(across * 19.0 + 0.6) * sin(across * 8.3 + 1.7);
        float paint = body * mix(1.0, 0.3 + 0.7 * brush, smoothstep(0.02, 0.35, age));
        float core = exp2(-9.0 * across * across) * exp2(-16.0 * age);
        float fade = (1.0 - age) * (1.0 - age) * (0.55 + 0.45 * exp2(-5.0 * age));
        vec3 red = mix(vec3(0.86, 0.004, 0.022), vec3(1.0, 0.16, 0.07), core);
        gl_FragColor = vec4(red, paint * fade * near * ribbon.z);
      }`,
  }));

  constructor() {
    const { geometry } = this.mesh;
    geometry.setAttribute('position', this.center);
    geometry.setAttribute('along', this.along);
    geometry.setAttribute('edge', this.edge);
    geometry.setAttribute('lens', this.lens);
    const index: number[] = [];
    for (let lamp = 0; lamp < LAMPS; lamp++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const a = 2 * (lamp * POINTS + i);
        index.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
    geometry.setIndex(index);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.name = 'vehicle-tail-trail';
    this.mesh.visible = false;
  }

  clear(): void {
    this.car = null;
    this.pace = 0;
    this.mesh.visible = false;
    for (const marks of this.lamps) marks.length = 0;
  }

  /** @param body frame of the `lenses`, the red lamps of the car.
   * @param night 0 under the sun, 1 in the dark. The darker it is, the stronger the light stays in the air. */
  update(car: Car, body: THREE.Object3D, lenses: readonly Lens[], dt: number, night: number): void {
    if (car !== this.car || lenses !== this.lenses) this.fit(lenses);
    this.car = car;
    this.clock += dt;
    body.updateWorldMatrix(true, false);
    const lit = car.tailLamp?.visible ? GAIN * (car.braking ? BRAKE : 1) * THREE.MathUtils.lerp(DAY, 1, THREE.MathUtils.clamp(night, 0, 1) ** 0.6) : 0;
    let speed = 0;
    lenses.forEach((lens, i) => {
      speed = Math.max(speed, this.follow(this.lamps[i], this.point.copy(lens).applyMatrix4(body.matrixWorld), lit, dt));
    });
    this.pace += (THREE.MathUtils.smoothstep(speed, ...STRETCH) - this.pace) * (1 - Math.exp(-SETTLE * dt));
    this.mesh.material.uniforms['pace'].value = this.pace;
    const hold = LAST * THREE.MathUtils.lerp(SHORT, 1, this.pace);
    let shown = false;
    for (let i = 0; i < lenses.length; i++) shown = this.write(i, hold) || shown;
    this.mesh.visible = shown;
    if (shown) this.center.needsUpdate = this.along.needsUpdate = this.edge.needsUpdate = true;
  }

  /** Starts the light of another car, with bands the size of its lamps. */
  private fit(lenses: readonly Lens[]): void {
    this.clear();
    this.lenses = lenses;
    for (let i = 0; i < lenses.length * POINTS * 2; i++) {
      const { w, h } = lenses[Math.floor(i / (POINTS * 2))];
      this.lens.setXY(i, w, h);
    }
    this.lens.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, lenses.length * (POINTS - 1) * 6);
  }

  /** The first mark rides on the lamp. Older ones stay where the lamp was, in world metres, so a moving origin never bends them. */
  private follow(marks: Mark[], at: THREE.Vector3, lit: number, dt: number): number {
    const x = at.x + renderOrigin.x, y = at.y, z = at.z + renderOrigin.z;
    const head = marks[0];
    const moved = head ? Math.hypot(x - head.x, y - head.y, z - head.z) : 0;
    if (moved > LEAP) marks.length = 0;
    const speed = dt > 0 && moved <= LEAP ? moved / dt : 0;
    const power = dt > 0 || !head ? lit * THREE.MathUtils.smoothstep(speed, ...SPEED) : head.power;
    if (marks.length < 2 || Math.hypot(x - marks[1].x, y - marks[1].y, z - marks[1].z) >= SPACING) {
      const spare = marks.length === POINTS ? marks.pop()! : { x: 0, y: 0, z: 0, power: 0, born: 0 };
      marks.unshift(spare);
    }
    Object.assign(marks[0], { x, y, z, power, born: this.clock });
    return speed;
  }

  private write(lamp: number, hold: number): boolean {
    const marks = this.lamps[lamp];
    while (marks.length > 2 && this.clock - marks[marks.length - 2].born > hold) marks.pop();
    const last = marks.length - 1;
    let shown = false;
    for (let i = 0; i < POINTS; i++) {
      const at = 2 * (lamp * POINTS + i), mark = marks[Math.min(i, last)];
      const before = marks[Math.max(0, Math.min(i, last) - 1)], after = marks[Math.min(i + 1, last)];
      const power = mark && last > 0 && i <= last ? mark.power : 0;
      const age = mark ? Math.min(1, (this.clock - mark.born) / hold) : 1;
      shown ||= power > 0.002 && age < 1;
      for (let side = 0; side < 2; side++) {
        if (mark) {
          this.center.setXYZ(at + side, mark.x - renderOrigin.x, mark.y, mark.z - renderOrigin.z);
          this.along.setXYZ(at + side, before.x - after.x, before.y - after.y, before.z - after.z);
        }
        this.edge.setXYZ(at + side, side ? 1 : -1, age, power);
      }
    }
    return shown;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
