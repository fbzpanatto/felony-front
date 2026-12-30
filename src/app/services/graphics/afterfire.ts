import * as T from 'three';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { exhaustOf } from '../game/nitro-exhaust';
import { jetDirection } from '../vehicles/exhaust-pipes';
import { hotSparks } from './hot-sparks';
import { overRain } from './over-rain';
import { renderOrigin } from './render-origin';

/** Pops weaker than this stay inside the pipe. */
const FAINT = .16;
/** Pipe whose lip is as wide as the root of the flame, m. */
const PIPE = .085;

/** A card that faces the camera and stretches along the pipe: a tongue from the side, a ball from behind. */
const TONGUE_PLACE = `
  uniform vec3 uAim;
  uniform vec2 uSize;
  varying vec2 spot;
  varying float side, high;
  void main() {
    vec4 root = modelViewMatrix * vec4(0., 0., 0., 1.), far = modelViewMatrix * vec4(uAim * uSize.x, 1.);
    vec2 run = far.xy / max(.05, -far.z) * -root.z - root.xy;
    float reach = length(run);
    vec2 dir = reach > .02 ? run / reach : vec2(0., -1.);
    side = reach / (reach + uSize.y);
    spot = position.xy * 2.;
    vec4 p = root;
    p.xy += dir * (.5 * reach + spot.y * (.5 * reach + uSize.y)) + vec2(-dir.y, dir.x) * spot.x * uSize.y * 1.25;
    p.z += .12;
    high = dot(viewMatrix[1].xyz, p.xyz) + cameraPosition.y;
    gl_Position = projectionMatrix * p;
  }`;
/** Painted fire: ragged tongues in four flat tones, eaten away from the edge as it burns out. */
const TONGUE = `
  uniform float uAge, uSeed, uFloor;
  varying vec2 spot;
  varying float side, high;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
  }
  void main() {
    float along = spot.y * .5 + .5, turn = atan(spot.x, spot.y);
    // From the side the root is as thin as the pipe, the belly swells and the end tears into tongues.
    float belly = mix(.3, 1., smoothstep(0., .42, along)) * mix(1., .55, smoothstep(.5, 1., along));
    vec2 shape = vec2(spot.x / mix(1., belly, side), spot.y);
    float ragged = mix(noise(vec2(3.2 * cos(turn), 3.2 * sin(turn)) + uSeed + 1.6 * uAge), noise(vec2(spot.x * 3.4 + uSeed, along * 2.6 - uAge * 3.)), side);
    float fine = noise(spot * 5.5 + vec2(uSeed, -4. * uAge));
    float heat = 1. - length(shape) + (ragged - .62) * .95 + (fine - .5) * .32 - .85 * uAge * uAge;
    // It licks along the road and never sinks into it in a straight line.
    heat -= .7 * (1. - smoothstep(.01, .16, high - uFloor));
    float edge = fwidth(heat) + .012;
    float cover = smoothstep(0., edge, heat);
    if (cover < .01) discard;
    vec3 tone = vec3(1.1, .1, .012);
    tone = mix(tone, vec3(1.9, .44, .04), smoothstep(.1, .1 + edge + .03, heat));
    tone = mix(tone, vec3(2.4, 1.15, .22), smoothstep(.3, .3 + edge + .03, heat));
    tone = mix(tone, vec3(2.9, 2.4, 1.5), smoothstep(.55, .55 + edge + .04, heat + .12 * (1. - uAge)));
    gl_FragColor = vec4(tone * cover, .9 * cover);
  }`;

const GLOW_PLACE = `
  uniform float uSize;
  varying vec2 spot;
  varying float high;
  void main() {
    spot = position.xy * 2.;
    vec4 root = modelMatrix * vec4(0., 0., 0., 1.), p = viewMatrix * root;
    p.xy += spot * uSize;
    // The card would end in a straight line where it sinks into the road.
    high = root.y + dot(vec3(viewMatrix[1][0], viewMatrix[1][1], 0.), vec3(spot * uSize, 0.));
    p.z += .3;
    gl_Position = projectionMatrix * p;
  }`;
const GLOW = `
  uniform float uPower, uFloor;
  varying vec2 spot;
  varying float high;
  void main() {
    float r = dot(spot, spot);
    gl_FragColor = vec4(vec3(1., .36, .07) * uPower * exp(-4. * r) * (1. - smoothstep(.5, 1., r)) * smoothstep(0., .3, high - uFloor), 1.);
  }`;

const card = new T.PlaneGeometry(1, 1);

function paint(name: string, vertexShader: string, fragmentShader: string, uniforms: Record<string, unknown>, over: boolean): T.ShaderMaterial {
  return new T.ShaderMaterial({
    name, vertexShader, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }])),
    transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: over ? T.OneMinusSrcAlphaFactor : T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
  });
}

/** One ball of burning fuel at the mouth of one pipe: it leaps out, swells and falls apart. */
class Burst {
  private readonly group = new T.Group();
  private readonly aim = new T.Vector3(0, 0, -1);
  private readonly size = new T.Vector2();
  private readonly tongue = new T.Mesh(card, paint('Fogo do escape', TONGUE_PLACE, TONGUE, { uAim: this.aim, uSize: this.size, uAge: 1, uSeed: 0, uFloor: 0 }, true));
  private readonly glow = new T.Mesh(card, paint('Brilho do escape', GLOW_PLACE, GLOW, { uPower: 0, uSize: 0, uFloor: 0 }, false));
  private life = 0;
  private left = 0;
  private power = 0;
  private scale = 1;
  /** How bright it burns now, 0 to about 1. */
  light = 0;

  constructor() {
    this.group.name = 'Fogo do escape';
    this.group.add(this.glow, this.tongue);
    for (const part of this.group.children) {
      part.frustumCulled = false;
      part.renderOrder = 6;
      overRain(part);
    }
  }

  fire(mouth: T.Vector3, aim: T.Vector3, power: number, scale: number, seconds: number, floor: number): void {
    this.group.position.copy(mouth);
    this.aim.copy(aim);
    this.power = power;
    this.scale = scale;
    this.life = this.left = seconds;
    this.tongue.material.uniforms['uSeed'].value = 40 * Math.random();
    for (const { material } of [this.tongue, this.glow]) material.uniforms['uFloor'].value = floor;
  }

  /** Draws nothing for one frame, so the graphics card has the shaders ready before the first pop. */
  warm(body: T.Object3D): void {
    body.add(this.group);
    this.size.setScalar(0);
    this.group.visible = true;
  }

  update(dt: number): void {
    this.group.visible = this.left > 0;
    if (!this.group.visible) {
      this.light = 0;
      return;
    }
    const age = 1 - this.left / this.life, grown = 1 - (1 - age) ** 3, { power, scale } = this;
    this.left -= dt;
    this.light = power * (1 - age) * (.85 + .3 * Math.random());
    this.size.set(scale * (.35 + .8 * power) * (.5 + .5 * grown), scale * (.13 + .15 * power) * (.75 + .5 * grown));
    this.tongue.material.uniforms['uAge'].value = age;
    this.glow.material.uniforms['uPower'].value = .55 * this.light;
    this.glow.material.uniforms['uSize'].value = scale * (.45 + .45 * power);
  }

  hide(): void {
    this.left = this.light = 0;
    this.group.visible = false;
    this.group.removeFromParent();
  }
}

type Car = Pick<Vehicle, 'body' | 'type' | 'mesh' | 'vel' | 'roadY'>;
const mouth = new T.Vector3(), aim = new T.Vector3();

/** Unburnt fuel that goes off in the exhaust of the driven car. The sound of the engine calls `pop`, so fire and bang never part. Drawn only. */
export class Afterfire {
  /** Levels of the DEV panel, 1 for 100%. Zero keeps the fire inside. */
  level = 0;
  time = 1;
  sparks = 1;
  flash = 1;
  private waiting = 0;
  private body?: T.Object3D;
  private bursts: Burst[] = [];
  private readonly middle = new T.Vector3();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');

  pop(power: number): void {
    if (this.level > 0) this.waiting = Math.max(this.waiting, power);
  }

  /** Call once the car has its place for this frame. */
  update(car: Car | null, dt: number, quality = 1): void {
    const power = Math.min(1.2, this.waiting);
    this.waiting = 0;
    if (!car?.mesh.visible || !this.level) {
      if (this.body) this.bursts.forEach(burst => burst.hide());
      this.body = undefined;
      return;
    }
    const { body, type } = car, exhaust = exhaustOf({ body, type });
    if (this.body !== body) {
      this.bursts.forEach(burst => burst.hide());
      this.body = body;
      while (this.bursts.length < exhaust.tips.length) this.bursts.push(new Burst());
      this.middle.set(0, 0, 0);
      exhaust.tips.forEach(([x, y, z], i) => {
        this.middle.add(mouth.set(x, y, z - .3).divideScalar(exhaust.tips.length));
        this.bursts[i].warm(body);
      });
      return;
    }
    if (power > FAINT) {
      // A strong pop fills every pipe, a weak one finds its way out of some.
      const sure = Math.floor(Math.random() * exhaust.tips.length);
      body.updateWorldMatrix(true, false);
      exhaust.tips.forEach((tip, i) => {
        if (i !== sure && Math.random() > .25 + power) return;
        const own = clamp(power * (.75 + .5 * Math.random()), 0, 1.2), [x, y, z, r] = tip;
        jetDirection(exhaust, tip, aim);
        this.bursts[i].fire(mouth.set(x, y, z), aim, own, this.level * clamp(r / PIPE, .65, 1), (.09 + .09 * own) * this.time, car.roadY);
        if (own < .35 || !this.sparks) return;
        body.localToWorld(mouth);
        aim.transformDirection(body.matrixWorld);
        mouth.x += renderOrigin.x;
        mouth.z += renderOrigin.z;
        hotSparks.spit(mouth, aim, car.vel.x, car.vel.y, own, Math.round(this.sparks * quality * 12 * own), car.roadY);
      });
    }
    this.bursts.forEach(burst => burst.update(dt));
  }

  /** Puts the middle of the fire in `target`, as the scene draws it, and returns how bright it lights its surroundings. */
  glare(target: T.Vector3): number {
    if (!this.body || this.calm.matches) return 0;
    const light = this.flash * this.bursts.reduce((most, burst) => Math.max(most, burst.light), 0);
    if (light > 0) this.body.localToWorld(target.copy(this.middle));
    return light;
  }
}

export const afterfire = new Afterfire();
