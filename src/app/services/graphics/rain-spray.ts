import * as T from 'three';
import type { Vehicle } from '../../models/vehicle';
import { overRain } from './over-rain';
import { renderOrigin } from './render-origin';
import { smokePuffs } from './smoke-puffs';

const PUFFS = 520;
/** Speed where the tyres start to lift water and where they lift the most, m/s. */
const LIFT = [7, 34] as const;
/** Metres of road between two puffs of one tyre, for the driven car and for the others. */
const SPACING = .8, SPACING_FAR = 2.2;
/** Cars further than this from the camera lift no water, m. */
const REACH = 70;
const LIFE = .85;

type Car = Pick<Vehicle, 'pos' | 'vel' | 'angle' | 'roadY' | 'halfLen' | 'spec' | 'mesh' | 'alive'>;

/** Mist the tyres tear off a wet road. */
export class RainSpray {
  private readonly place = new T.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(T.DynamicDrawUsage);
  private readonly state = new T.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2).setUsage(T.DynamicDrawUsage);
  private readonly speed = new Float32Array(PUFFS * 3);
  private readonly age = new Float32Array(PUFFS).fill(LIFE);
  private readonly owed = new WeakMap<object, number>();
  private next = 0;
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;

  constructor() {
    const quad = new T.PlaneGeometry(1, 1), geometry = new T.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('place', this.place);
    geometry.setAttribute('state', this.state);
    geometry.instanceCount = PUFFS;
    this.mesh = overRain(new T.Mesh(geometry, new T.ShaderMaterial({
      name: 'Água dos pneus',
      uniforms: { sheet: { value: null }, tone: { value: new T.Color() }, opacity: { value: 0 } },
      vertexShader: `
        attribute vec4 place;
        attribute vec2 state;
        varying vec2 spot;
        varying float fade;
        void main() {
          vec4 p = viewMatrix * vec4(place.xyz, 1.);
          fade = state.x * smoothstep(1.2, 5., -p.z);
          // One of the four puffs painted for the tyre smoke.
          spot = (position.xy + .5 + vec2(mod(floor(state.y * 4.), 2.), step(.5, state.y))) * .5;
          float a = state.y * 40.;
          p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * place.w;
          p.z += .3;
          gl_Position = fade > .004 ? projectionMatrix * p : vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `
        uniform sampler2D sheet;
        uniform vec3 tone;
        uniform float opacity;
        varying vec2 spot;
        varying float fade;
        void main() {
          vec4 puff = texture2D(sheet, spot);
          gl_FragColor = vec4(tone * (.86 + .2 * puff.g), puff.b * (.45 + .55 * puff.a) * fade * opacity);
        }`,
      transparent: true, depthWrite: false, toneMapped: false,
      blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    })));
    this.mesh.name = 'Água dos pneus';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  hide(): void {
    if (!this.mesh.visible) return;
    this.mesh.visible = false;
    this.age.fill(LIFE);
  }

  private lift(car: Car, dt: number, spacing: number, strength: number): void {
    const speed = Math.hypot(car.vel.x, car.vel.y), power = T.MathUtils.smoothstep(speed, ...LIFT) * strength;
    if (power < .02) return;
    let owed = (this.owed.get(car) ?? 0) + speed * dt;
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle), rear = car.halfLen * .62, half = car.spec.wid * .42;
    while (owed > spacing) {
      owed -= spacing;
      for (const side of [-1, 1]) {
        const i = this.next = (this.next + 1) % PUFFS, back = Math.random() * spacing;
        const x = car.pos.x - sin * rear + cos * half * side - car.vel.x / speed * back;
        const z = car.pos.y - cos * rear - sin * half * side - car.vel.y / speed * back;
        this.place.setXYZW(i, x - renderOrigin.x, car.roadY + .15, z - renderOrigin.z, .3 + .3 * Math.random());
        this.state.setXY(i, power, Math.random());
        // The wake drags the mist along, so it hangs behind the car instead of dropping where it was made.
        const drag = .58 + .28 * Math.random();
        this.speed.set([car.vel.x * drag + cos * side * .7, 1.2 + 2.6 * power * Math.random(), car.vel.y * drag - sin * side * .7], i * 3);
        this.age[i] = 0;
      }
    }
    this.owed.set(car, owed);
  }

  /** @param level slider times how hard it rains, 1 for 100%. */
  update(scene: T.Object3D, camera: T.Vector3, dt: number, level: number, tone: T.Color, player: Car | null, others: readonly (readonly Car[] | undefined)[]): void {
    if (level < .02) return this.hide();
    if (this.mesh.parent !== scene) scene.add(this.mesh);
    this.mesh.material.uniforms['sheet'].value ??= smokePuffs();
    if (player?.alive) this.lift(player, dt, SPACING, 1);
    for (const list of others) {
      for (const car of list ?? []) {
        if (car === player || !car.alive || !car.mesh?.visible) continue;
        if (Math.hypot(car.pos.x - renderOrigin.x - camera.x, car.pos.y - renderOrigin.z - camera.z) < REACH) this.lift(car, dt, SPACING_FAR, .9);
      }
    }
    const { place, state, speed, age } = this;
    for (let i = 0; i < PUFFS; i++) {
      if (age[i] >= LIFE) continue;
      age[i] += dt;
      const slow = Math.exp(-1.5 * dt), v = i * 3;
      speed[v] *= slow;
      speed[v + 1] = speed[v + 1] * slow - 1.8 * dt;
      speed[v + 2] *= slow;
      place.setXYZW(i, place.getX(i) + speed[v] * dt, place.getY(i) + speed[v + 1] * dt, place.getZ(i) + speed[v + 2] * dt, place.getW(i) + 2.1 * dt);
      const left = Math.max(0, 1 - age[i] / LIFE);
      state.setX(i, age[i] >= LIFE ? 0 : state.getX(i) * Math.exp(-1.1 * dt) * Math.min(1, left * 4));
    }
    place.needsUpdate = state.needsUpdate = true;
    this.mesh.material.uniforms['tone'].value.copy(tone);
    this.mesh.material.uniforms['opacity'].value = Math.min(.9, .24 * level);
    this.mesh.visible = true;
  }
}
