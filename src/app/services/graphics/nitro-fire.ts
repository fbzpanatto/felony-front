import * as T from 'three';
import { realNitro } from '../game/dev-trials';
import { sceneInk } from './anime-light';
import { NitroFlame } from './nitro-flame';
import { overRain } from './over-rain';
import { renderOrigin } from './render-origin';

/** Pipe whose lip is as wide as the root of the flame, m. */
const PIPE = .085;
/** Seconds the gas burns, how fast it leaves the pipe (m/s) and how quickly the air stops it, 1/s. */
const BURN = .14, JET = 36, DRAG = 30;
/** The rush of a fast car burns the gas sooner: it never hangs further behind the pipe than this, m. */
const BEHIND = 3.3;
/** Widest the fire gets around its middle line, in pipes. */
const WIDE = 4.2;
/** Points taken along the gas to find its middle line. */
const POINTS = 8;
/** A pipe that moves further than this in one frame was placed there: respawn, reset, another car. */
const LEAP = 12;

const place = `
  uniform vec3 uLow, uHigh;
  varying vec3 at, eye;
  varying vec4 high;
  void main() {
    at = mix(uLow, uHigh, position + .5);
    eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
    high = vec4(modelMatrix[0].y, modelMatrix[1].y, modelMatrix[2].y, modelMatrix[3].y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
  }`;

/**
 * Burning gas as a small cloud: the view ray walks through it and gathers light. A tight blue jet at the pipe, torn orange fire behind it.
 * The middle line bends with the way the gas went. The fire must burn out by itself before the borders of its box, or the box shows.
 */
const fire = `
  uniform vec3 uLow, uHigh;
  uniform vec2 uBend, uTwist;
  uniform float uTime, uFlow, uPower, uBurst, uSeed, uPipe, uFloor, uJet;
  varying vec3 at, eye;
  varying vec4 high;
  float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1., 0., 0.)), f.x), mix(hash(i + vec3(0., 1., 0.)), hash(i + vec3(1., 1., 0.)), f.x), f.y),
      mix(mix(hash(i + vec3(0., 0., 1.)), hash(i + vec3(1., 0., 1.)), f.x), mix(hash(i + vec3(0., 1., 1.)), hash(i + 1.), f.x), f.y), f.z);
  }
  void main() {
    vec3 way = normalize(at - eye), a = (uLow - eye) / way, b = (uHigh - eye) / way, near = min(a, b), far = max(a, b);
    float from = max(0., max(near.x, max(near.y, near.z))), to = min(far.x, min(far.y, far.z)), pace = (to - from) / float(STEPS);
    if (pace <= 0.) discard;
    float t = from + pace * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), clear = 1.;
    float thick = pace / uPipe, reach = .55 + .45 * min(1., uPower);
    vec3 light = vec3(0.);
    for (int i = 0; i < STEPS; i++, t += pace) {
      vec3 p = eye + way * t;
      float s = p.z / uHigh.z, z = s / reach;
      vec3 q = vec3(p.xy - s * (1. - s) * (uBend + uTwist * s), p.z) / uPipe;
      if (z <= 0. || z >= 1. || dot(q.xy, q.xy) > ${(WIDE * WIDE).toFixed(2)}) continue;
      // The gas carries its folds along: big ones shake the fire sideways, small ones tear it open.
      float run = q.z - uFlow;
      float fold = noise(vec3(q.xy * .42 + uTime, run * .3) + uSeed), fold2 = noise(vec3(q.yx * .42 - uTime, run * .3) + uSeed + 37.);
      float fine = noise(vec3(q.xy * 1.25, run * .55) + uSeed);
      float r = length(q.xy + (vec2(fold, fold2) - .5) * (.25 + 2.6 * z));
      float swell = mix(.85, 2.05 + .7 * uBurst, smoothstep(0., .34, z)) * (1. - .7 * smoothstep(.3, 1., z));
      float body = smoothstep(swell, swell * .25, r) * smoothstep(.36, .84, .85 * fine + .42 * fold + .46 * (1. - z) - .95 * smoothstep(.3, 1., z) - (1. - uJet) * (.9 - .5 * smoothstep(0., .35, z)));
      float blue = uJet * (1. - smoothstep(.08, .27 + .1 * uBurst, z + .2 * (fine - .5)));
      float core = uJet * exp(-2.6 * r * r) * (1. - smoothstep(.1, .4, z));
      // Gas faster than sound squeezes and swells: a row of bright knots that fades down the jet.
      float knots = uJet * exp(-4.5 * r * r) * pow(.5 + .5 * cos(q.z * 1.9 - .8), 5.) * (1. - smoothstep(.06, .38, z));
      vec3 hot = mix(vec3(1.25, .13, .008), vec3(1.9, .5, .045), smoothstep(.12, .55, body));
      hot = mix(hot, vec3(2.6, 1.3, .3), smoothstep(.62, 1.05, body * (1.3 - .7 * z)));
      vec3 glow = body * mix(hot * 1.15, vec3(.05, .26, 2.1), blue) + core * vec3(.12, .4, 1.9) + knots * vec3(1.5, 1.9, 3.2);
      float air = smoothstep(.0, .07, dot(high.xyz, p) + high.w - uFloor) * smoothstep(0., .02, p.z);
      light += clear * glow * air * thick * .33;
      // Soot in the orange part hides what is behind it, or the fire would vanish against a bright road.
      clear *= exp(-body * (1. - .8 * blue) * air * thick * .55);
    }
    gl_FragColor = vec4(light * uPower, (1. - clear) * min(1., uPower));
  }`;

const box = new T.BoxGeometry(1, 1, 1);
const UP = new T.Vector3(0, 1, 0), BACK = new T.Vector3(0, 0, -1);
const across = new T.Vector3(), over = new T.Vector3(), along = new T.Vector3(), basis = new T.Matrix4();
const line = Array.from({ length: POINTS + 1 }, () => new T.Vector3());

/** Where the pipe was, where it pointed and how fast it went when a puff of gas left it, in world metres. */
interface Puff { at: T.Vector3; aim: T.Vector3; speed: T.Vector3; born: number }

/** Height of the road under the driven car, so the fire licks along it and never sinks into it. */
export const nitroFloor = { value: 0 };

/** Fire of one pipe while the nitro runs. The gas leaves with the car, the air stops it, and it burns out where the car has been. */
class NitroFire {
  private readonly low = new T.Vector3();
  private readonly high = new T.Vector3();
  private readonly bend = new T.Vector2();
  private readonly twist = new T.Vector2();
  private readonly pipe = new T.Vector3();
  private readonly aim = new T.Vector3();
  private readonly gas: Puff[] = [];
  private size = 1;
  private readonly mesh = new T.Mesh(box, new T.ShaderMaterial({
    name: 'Fogo do nitro', vertexShader: place, fragmentShader: fire, defines: { STEPS: 24 },
    uniforms: {
      uLow: { value: this.low }, uHigh: { value: this.high }, uBend: { value: this.bend }, uTwist: { value: this.twist }, uJet: { value: 1 }, uFlow: { value: 0 },
      uTime: { value: 0 }, uPower: { value: 0 }, uBurst: { value: 0 }, uSeed: { value: 60 * Math.random() }, uPipe: { value: PIPE }, uFloor: nitroFloor,
    },
    transparent: true, depthWrite: false, toneMapped: false,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
  }));
  private hold = 0;
  private burst = 0;
  private clock = 0;
  /** How bright it burns now, 0 to about 1.6. */
  power = 0;

  constructor() {
    this.mesh.name = 'Fogo do nitro';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    overRain(this.mesh);
    this.mesh.visible = false;
  }

  fire(anchor: T.Object3D, x: number, y: number, z: number, aim: T.Vector3 | undefined, size: number): void {
    const { mesh } = this;
    if (mesh.parent !== anchor) {
      anchor.add(mesh);
      this.gas.length = 0;
    }
    this.pipe.set(x, y, z);
    this.aim.copy(aim ?? BACK);
    // The valve opens with a bang: a ball of fire first, the steady jet after it.
    if (this.power < .1 && this.hold <= 0) this.burst = 1;
    this.hold = .1;
    this.size = size;
    mesh.material.uniforms['uPipe'].value = PIPE * size;
  }

  reset(): void {
    this.hold = this.power = this.burst = this.gas.length = 0;
    this.mesh.visible = false;
    this.mesh.removeFromParent();
  }

  update(dt: number): void {
    // A slow frame must still show the jet fired during its physics steps.
    const on = this.hold > 0;
    this.hold = Math.max(0, this.hold - dt);
    this.power += (Number(on) - this.power) * Math.min(1, dt * (on ? 26 : 11));
    this.burst *= Math.exp(-dt / .16);
    if (this.power < .02) {
      if (this.mesh.parent) this.reset();
      return;
    }
    this.clock += dt;
    const { clock } = this, u = this.mesh.material.uniforms;
    this.mesh.parent!.updateWorldMatrix(true, false);
    if (on && dt > 0) this.breathe(dt);
    // The fire breathes: a slow surge with a quick flutter on it.
    const breath = 1 + .11 * Math.sin(clock * 31 + u['uSeed'].value) + .08 * Math.sin(clock * 73) + .1 * (Math.random() - .5);
    u['uTime'].value = clock * 2.2 % 60;
    u['uFlow'].value = (u['uFlow'].value + dt * (7 + .3 * (this.gas[0]?.speed.length() ?? 0)) / PIPE) % 2e4;
    u['uBurst'].value = this.burst;
    u['uPower'].value = this.power * breath * (1 + .35 * this.burst);
    this.mesh.visible = this.follow();
  }

  /** Lets one more puff out of the pipe, with the speed the car has. */
  private breathe(dt: number): void {
    const { gas } = this, { matrixWorld } = this.mesh.parent!, head = gas[0];
    const at = over.copy(this.pipe).applyMatrix4(matrixWorld);
    at.x += renderOrigin.x;
    at.z += renderOrigin.z;
    if (head && head.at.distanceTo(at) > LEAP) gas.length = 0;
    // The first puff brings a slightly older one along, so the fire shows from the first frame.
    const first = !gas.length;
    const spare = gas.length > 2 && this.clock - gas[gas.length - 2].born > BURN ? gas.pop()! : { at: new T.Vector3(), aim: new T.Vector3(), speed: new T.Vector3(), born: 0 };
    spare.speed.set(0, 0, 0);
    if (gas.length) spare.speed.subVectors(at, gas[0].at).divideScalar(dt);
    if (gas.length > 2) spare.speed.lerp(gas[0].speed, .5);
    spare.at.copy(at);
    spare.aim.copy(this.aim).transformDirection(matrixWorld);
    spare.born = this.clock;
    gas.unshift(spare);
    if (first) gas.push({ at: at.clone(), aim: spare.aim.clone(), speed: new T.Vector3(), born: this.clock - Math.min(dt, BURN / 3) });
  }

  /** Lays the box around the gas in the air now and bends the fire along it. Returns false with nothing left to show. */
  private follow(): boolean {
    const { gas, clock, mesh, low, high, bend, twist } = this, u = mesh.material.uniforms;
    if (gas.length < 2) return false;
    // The exhaust of a motorcycle is drawn smaller, and its fire with it.
    const share = (.4 + .65 * this.size) * across.setFromMatrixColumn(mesh.parent!.matrixWorld, 2).length(), young = clock - gas[0].born, old = Math.min(BURN * share, BEHIND * share / Math.max(1, gas[0].speed.length()), clock - gas[gas.length - 1].born);
    if (old - young < .004) return false;
    let k = 0;
    line.forEach((point, n) => {
      const age = young + (old - young) * n / POINTS;
      while (k < gas.length - 2 && clock - gas[k + 1].born < age) k++;
      const a = gas[k], b = gas[k + 1], mix = T.MathUtils.clamp((clock - a.born - age) / (b.born - a.born), 0, 1), gone = (1 - Math.exp(-DRAG * age)) / DRAG;
      point.lerpVectors(a.at, b.at, mix).addScaledVector(across.lerpVectors(a.speed, b.speed, mix), gone).addScaledVector(across.lerpVectors(a.aim, b.aim, mix), gone * JET * share);
      point.x -= renderOrigin.x;
      point.z -= renderOrigin.z;
      mesh.parent!.worldToLocal(point);
    });
    const root = line[0], long = along.subVectors(line[POINTS], root).length();
    if (long < .05) return false;
    along.divideScalar(long);
    across.crossVectors(UP, along).normalize();
    over.crossVectors(along, across);
    mesh.position.copy(root);
    mesh.quaternion.setFromRotationMatrix(basis.makeBasis(across, over, along));
    // How far the gas strays from the straight line at one and at two thirds of it fixes the whole curve.
    const stray = (share: number): [number, number] => {
      let n = 1;
      while (n < POINTS && this.part(n, root, along) < share * long) n++;
      const from = this.part(n - 1, root, along), to = this.part(n, root, along), mix = T.MathUtils.clamp((share * long - from) / (to - from || 1), 0, 1);
      const side = (axis: T.Vector3) => T.MathUtils.lerp(this.part(n - 1, root, axis), this.part(n, root, axis), mix);
      return [side(across), side(over)];
    };
    const [x1, y1] = stray(1 / 3), [x2, y2] = stray(2 / 3);
    twist.set(13.5 * (x2 - x1), 13.5 * (y2 - y1));
    bend.set(4.5 * x1 - twist.x / 3, 4.5 * y1 - twist.y / 3);
    const wide = WIDE * PIPE * this.size;
    low.set(1.2 * Math.min(0, x1, x2) - wide, 1.2 * Math.min(0, y1, y2) - wide, 0);
    high.set(1.2 * Math.max(0, x1, x2) + wide, 1.2 * Math.max(0, y1, y2) + wide, long);
    // With the valve shut the last gas drifts off without the blue jet.
    u['uJet'].value = Math.max(0, 1 - 25 * young);
    return true;
  }

  private part(n: number, root: T.Vector3, axis: T.Vector3): number {
    const { x, y, z } = line[n];
    return (x - root.x) * axis.x + (y - root.y) * axis.y + (z - root.z) * axis.z;
  }

  /** Middle of the bright part, as the scene draws it. */
  heart(target: T.Vector3): T.Vector3 {
    const { bend, twist } = this, s = .3, off = s * (1 - s);
    return this.mesh.localToWorld(target.set(off * (bend.x + twist.x * s), off * (bend.y + twist.y * s), s * this.high.z));
  }
}

const lit = new Set<NitroFire>();
const point = new T.Vector3();
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Puts the middle of the nitro fire in `target` and returns how bright it lights the road and the tail of the car. */
export function nitroGlare(target: T.Vector3): number {
  let most = 0;
  target.set(0, 0, 0);
  for (const fire of lit) {
    target.addScaledVector(fire.heart(point), 1 / lit.size);
    most = Math.max(most, fire.power);
  }
  // Daylight drowns it.
  return most * (calm.matches ? .3 : .34 + .1 * Math.random()) * (.12 + .88 * sceneInk.inkNight.value);
}

/** The jet of one pipe, painted or burning. */
export class NitroJet {
  private readonly flame = new NitroFlame();
  private readonly fires = new NitroFire();

  fire(anchor: T.Object3D, x: number, y: number, z: number, aim?: T.Vector3, size = 1): void {
    if (!realNitro()) return this.flame.fire(anchor, x, y, z, aim, size);
    this.fires.fire(anchor, x, y, z, aim, size);
    lit.add(this.fires);
  }

  reset(): void {
    this.flame.reset();
    this.fires.reset();
    lit.delete(this.fires);
  }

  update(dt: number): void {
    this.flame.update(dt);
    this.fires.update(dt);
    if (!this.fires.power) lit.delete(this.fires);
  }
}
