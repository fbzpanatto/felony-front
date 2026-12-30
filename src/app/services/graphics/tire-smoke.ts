import * as THREE from 'three';
import { tireSmoke } from '../game/dev-trials';
import { rainMark } from './anime-output';
import { overRain } from './over-rain';
import { renderOrigin } from './render-origin';
import { PUFFS, smokePuffs } from './smoke-puffs';

const CAPACITY = 560;
/** Road between two puffs of the same tyre, m. Closer than their size, so they merge into one trail at any speed or frame rate. */
const SPACING = .4;
/** How much a puff grows while it billows, m. */
const SWELL = 2.1, BILLOW = 1.9;
/** Most puffs burn out fast; one in four stays as the haze that hangs over the road, s. */
const BRIEF = 1.4, LONG = 3.6;
/** Opacity of a wisp on the rubber and of a puff in the air: the car must read through both. */
const THREAD = .45, VEIL = .12;
/** Seconds of sliding until the rubber is hot enough for the full cloud. */
const WARM = .55, COOL = 1.2;
/** The contact patch kicks its smoke backwards, m/s, and the air stops it. */
const THROW = 3.6, DRAG = 2.4;
const RISE = 1.1;
const WIND = { x: .45, z: .2 };
/** The tread drags a layer of smoke around with it: curls per second and tyre, turn rate in rad/s. */
const CURLS = 90, SWIRL = 13;
/** How fast a loose eddy stops turning and moving, per second, and how hard the torn air behind the car pushes it, m/s. */
const UNWIND = 2.2, TORN = 1.1;
/** Angles on the tyre, from the road up its back, where the smoke starts to wear off and is gone. The hub is at 1.57: any higher and it draws over the body. */
const WEAR = 1.05, GONE = 1.7;

/** A tyre that smokes: contact point, sideways axle direction pointing out of the car, speed over the ground. */
interface Tyre {
  x: number; z: number; floor: number; radius: number;
  outX: number; outZ: number;
  px: number; pz: number; vx: number; vz: number;
  fed: number; owed: number;
  /** Rubber smokes in gusts: strength now and wanted, time to the next one, how far up it carries and how fast. */
  gust: number; aim: number; hold: number; climb: number; pace: number;
}

const worn = (angle: number) => 1 - THREE.MathUtils.smoothstep(angle, WEAR, GONE);
const rand = (from: number, to: number) => from + (to - from) * Math.random();

interface Puff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  floor: number; age: number; life: number; heat: number; swell: number; far: number;
  /** The tyre that still holds it, its angle around the hub from the road backwards and up, and where it lets go. */
  tyre?: Tyre;
  angle: number; until: number; shift: number;
  /** Size when it leaves, drawing, roll on screen, and the spin the tyre gave it around its axle. */
  born: number; kind: number; roll: number; turn: number; whirl: number; axisX: number; axisZ: number;
  /** What makes it unlike its neighbours: size, density, pull along its way and speed around the tyre. */
  bulk: number; thick: number; strand: number; pace: number;
}

const vertexShader = `
  attribute vec4 puff;
  attribute vec4 state;
  attribute vec3 flow;
  varying vec2 spot, cell, spin;
  varying vec3 fade;
  varying float height, tall;
  void main() {
    float size = puff.w, look = floor(state.y), roll = 6.2832 * fract(state.y);
    vec4 center = viewMatrix * vec4(puff.xyz, 1.0);
    // The chase camera drives through this smoke. Close to the lens it thins out, so the road ahead stays in sight.
    float clear = smoothstep(1.3, 4.6, -center.z);
    if (projectionMatrix[3][3] == 1.0) clear = 1.0;
    spin = vec2(cos(roll), sin(roll));
    tall = size;
    vec2 corner = position.xy;
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    spot = mat2(spin.x, -spin.y, spin.y, spin.x) * corner;
    vec2 pull = (viewMatrix * vec4(flow, 0.0)).xy;
    corner = (corner + pull * dot(corner, pull)) / (1.0 + .3 * dot(pull, pull));
    height = puff.y + up.y * corner.y * size - state.w;
    cell = vec2(mod(look, 2.0), floor(look * .5));
    fade = vec3(state.x, state.z, clear);
    center.xy += corner * size * step(.01, clear);
    center.z += min(.35, size * .3);
    gl_Position = projectionMatrix * center;
  }
`;

const fragmentShader = `
  uniform sampler2D sheet;
  uniform vec3 sunDir, sunLight, skyLight;
  uniform float rain;
  varying vec2 spot, cell, spin;
  varying vec3 fade;
  varying float height, tall;
  void main() {
    float age = fade.x;
    vec4 drawn = texture2D(sheet, (clamp(spot, -1.0, 1.0) * .5 + .5 + cell) * .5);
    float body = drawn.b * mix(1.0, .35 + 1.15 * drawn.a, smoothstep(.1, .75, age));
    // Hard edges on thin smoke read as paper discs.
    float edge = mix(.08, .3, age);
    float cover = smoothstep(edge, edge + mix(.7, .9, smoothstep(0.0, .12, age)), body);
    cover *= mix(1.0, .6, smoothstep(.05, .5, age)) * (1.0 - smoothstep(.45, 1.0, age));
    cover *= fade.y * fade.z * smoothstep(-.05, .15 + .45 * tall, height + (drawn.a - .5) * tall);
    // A wet tyre smokes less.
    cover *= 1.0 - .4 * rain;
    if (cover < .004) discard;
    vec2 face = mat2(spin.x, spin.y, -spin.y, spin.x) * (drawn.rg * 2.0 - 1.0) * mix(.62, .4, age);
    vec3 normal = vec3(face, sqrt(max(.05, 1.0 - dot(face, face))));
    float lit = smoothstep(-.35, .85, dot(normal, mat3(viewMatrix) * sunDir));
    lit = mix(lit, smoothstep(.4, .62, lit), .45);
    vec3 up = vec3(viewMatrix[1].xyz);
    float open = .72 + .28 * dot(normal, up);
    float base = mix(.74, 1.0, smoothstep(.1, 1.7, height));
    vec3 color = vec3(.95, .94, .92) * base * (skyLight * open + sunLight * (.34 + .66 * lit));
    gl_FragColor = vec4(color, cover);
  }
`;

/**
 * Smoke of the driven tyres in a slide. The tread drags it from the road up the back of the tyre and over the top, and it
 * curls out of the arch. In the air it billows into a see-through cloud that hangs where it was made and thins out.
 */
export class TireSmoke {
  /** Way the car points and how far the tyre went since its last smoke, set by whoever rolls the wheels. */
  readonly heading = new THREE.Vector2(0, 1);
  readonly step = new THREE.Vector2();
  private readonly tyres: Tyre[] = [];
  private tyre!: Tyre;
  private readonly puffs: Puff[] = [];
  private readonly spare: Puff[] = [];
  private readonly eye = new THREE.Vector3();
  private readonly puff = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly state = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly flow = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private made = 0;
  private gale = 0;
  private heat = 0;
  private owed = 0;
  private share = 1;
  /** How much of the usual smoke the sliding car makes: fewer puffs, and thinner ones. */
  feed = 1;

  readonly mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    // Coverage also eats the alpha tag, which tells AnimeOutput to draw no ink over what the smoke hides.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      sheet: { value: null },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunLight: { value: new THREE.Color(1, 1, 1) },
      skyLight: { value: new THREE.Color(.3, .3, .3) },
      rain: rainMark,
    },
  }));

  constructor() {
    const { geometry } = this.mesh;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('puff', this.puff);
    geometry.setAttribute('state', this.state);
    geometry.setAttribute('flow', this.flow);
    this.mesh.geometry.instanceCount = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'tire-smoke';
    overRain(this.mesh);
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); };
  }

  mount(scene: THREE.Scene): void {
    if (tireSmoke()) this.mesh.material.uniforms['sheet'].value = smokePuffs();
    this.clear();
    scene.add(this.mesh);
  }

  clear(): void {
    this.spare.push(...this.puffs.splice(0));
    this.tyres.length = 0;
    this.heat = 0;
    this.mesh.geometry.instanceCount = 0;
  }

  /** Same sun and sky as the road under it. */
  light(sun: THREE.DirectionalLight, sky: THREE.HemisphereLight): void {
    const u = this.mesh.material.uniforms;
    u['sunDir'].value.subVectors(sun.position, sun.target.position).normalize();
    u['sunLight'].value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    u['skyLight'].value.copy(sky.color).multiplyScalar(sky.intensity / Math.PI);
  }

  /** Where tyre `wheel` touches the road now; `side` is positive on the left of the car. Called every tick, so its curls ride along. */
  roll(wheel: number, x: number, z: number, side: number, radius = .34): void {
    const out = Math.sign(side);
    this.tyre = this.tyres[wheel] ??= {
      x, z, floor: 0, radius, outX: 0, outZ: 0, px: x, pz: z, vx: 0, vz: 0, fed: 0, owed: 0, gust: .8, aim: .8, hold: 0, climb: 3, pace: 1,
    };
    this.tyre.x = x;
    this.tyre.z = z;
    this.tyre.radius = radius;
    if (this.tyre.fed <= 0) Object.assign(this.tyre, { px: x, pz: z });
    this.tyre.outX = this.heading.y * out;
    this.tyre.outZ = -this.heading.x * out;
  }

  /** @param quality lower settings space the puffs out evenly; dropping them at random would open holes in the cloud. */
  emit(x: number, z: number, floor: number, quality = 1): void {
    this.mesh.material.uniforms['sheet'].value ??= smokePuffs();
    if (!this.tyre) this.roll(0, x, z, 1);
    this.tyre.floor = floor;
    this.tyre.fed = .12;
    this.share = (.4 + .6 * quality) * this.feed;
    this.owed += (this.step.length() / SPACING || .5) * this.share;
    const count = Math.floor(this.owed);
    this.owed -= count;
    for (let i = 0; i < count; i++) this.kick(x - this.step.x * i / count, z - this.step.y * i / count, floor);
  }

  private birth(floor: number, swell: number): Puff {
    const p = this.puffs.length < CAPACITY ? this.spare.pop() ?? {} as Puff : this.puffs.shift()!;
    p.floor = floor;
    p.age = 0;
    p.life = (this.made % 4 ? BRIEF : LONG) * (.85 + .3 * Math.random());
    p.heat = (.3 + .7 * this.heat) * this.feed;
    p.swell = swell * (.75 + .5 * Math.random()) * (.55 + .45 * this.heat);
    p.kind = this.made++ % PUFFS;
    p.roll = Math.random();
    p.axisX = this.heading.y;
    p.axisZ = -this.heading.x;
    p.bulk = p.pace = 1;
    p.until = 0;
    p.thick = rand(.7, 1);
    p.strand = rand(0, .7);
    this.puffs.push(p);
    return p;
  }

  /** Straight off the contact patch, backwards along the road. */
  private kick(x: number, z: number, floor: number): void {
    const p = this.birth(floor, SWELL), spray = THROW * (.6 + .6 * Math.random());
    p.tyre = undefined;
    p.x = x + (Math.random() - .5) * .3;
    p.z = z + (Math.random() - .5) * .3;
    p.y = floor + .12;
    p.vx = -this.heading.x * spray + (Math.random() - .5) * 1.5;
    p.vz = -this.heading.y * spray + (Math.random() - .5) * 1.5;
    p.vy = .4 + .9 * Math.random();
    p.born = rand(.28, .44);
    p.thick = rand(.8, 1);
    p.angle = .2 * Math.random();
    p.turn = SWIRL * .4;
    p.whirl = 1.6 * Math.random();
  }

  /** Caught by the tread. How far it climbs follows the gust, so a whole tongue of smoke goes over the top while the next one tears off early. */
  private curl(tyre: Tyre, late: number): void {
    const p = this.birth(tyre.floor, SWELL * rand(.35, .85));
    if (this.made % 3) p.life *= rand(.4, .8);
    p.tyre = tyre;
    p.pace = tyre.pace * rand(.7, 1.25);
    p.angle = Math.max(0, late * SWIRL * p.pace + rand(-.25, .5));
    p.until = Math.min(GONE, tyre.climb * rand(.45, 1.3));
    p.shift = Math.random();
    p.bulk = rand(.6, 1.7);
    p.thick = rand(.3, 1);
    p.strand = rand(.8, 2.4);
    p.turn = SWIRL * p.pace;
    p.whirl = 0;
    this.ride(p, tyre);
  }

  private ride(p: Puff, tyre: Tyre): void {
    const up = p.angle / Math.PI, loose = Math.sin(this.gale + p.shift * 9 + p.angle * 1.7);
    const reach = tyre.radius + .01 + (.02 + .06 * p.shift + .025 * loose) * up;
    const back = Math.sin(p.angle) * reach;
    const out = .03 + .15 * p.shift + .03 * loose;
    p.x = tyre.x - this.heading.x * back + tyre.outX * out;
    p.z = tyre.z - this.heading.y * back + tyre.outZ * out;
    p.y = tyre.floor + tyre.radius - Math.cos(p.angle) * reach;
    p.floor = tyre.floor;
    p.born = (.1 + .05 * up) * p.bulk;
  }

  /** Torn off behind the tyre it keeps turning on its own in a widening curl, each at its own tilt, and a few are knocked the other way. */
  private release(p: Puff, tyre: Tyre): void {
    const tilt = rand(-.8, .8), c = Math.cos(tilt), s = Math.sin(tilt), carry = rand(.25, .6);
    p.tyre = undefined;
    p.thick *= worn(p.angle);
    if (p.thick < .05) p.age = p.life;
    p.whirl = p.turn * tyre.radius * rand(.3, 1.1);
    p.turn *= Math.random() < .2 ? rand(-.8, -.3) : rand(.35, 1.15);
    [p.axisX, p.axisZ] = [p.axisX * c - p.axisZ * s, p.axisX * s + p.axisZ * c];
    p.vx = tyre.vx * carry + tyre.outX * rand(.1, 1.3);
    p.vz = tyre.vz * carry + tyre.outZ * rand(.1, 1.3);
    p.vy = rand(0, 1);
  }

  private blow(t: Tyre, dt: number): void {
    t.hold -= dt;
    if (t.hold <= 0) {
      t.hold = .05 + .3 * Math.random() ** 2;
      t.aim = Math.random() < .25 ? .08 : rand(.4, 2);
      t.climb = rand(.7, 2.8);
      t.pace = rand(.65, 1.15);
    }
    t.gust += (t.aim - t.gust) * (1 - Math.exp(-14 * dt));
    t.owed += CURLS * this.share * t.gust * dt;
  }

  update(dt: number): void {
    let hot = false;
    this.gale = (this.gale + 7 * dt) % 6283.2;
    for (const t of this.tyres) {
      if (!t) continue;
      t.fed -= dt;
      if (dt > 0) {
        t.vx = (t.x - t.px) / dt;
        t.vz = (t.z - t.pz) / dt;
        t.px = t.x;
        t.pz = t.z;
      }
      if (t.fed <= 0) continue;
      hot = true;
      this.blow(t, dt);
      for (; t.owed >= 1; t.owed--) this.curl(t, Math.min(dt, (t.owed - 1) / (CURLS * this.share)));
    }
    this.heat = THREE.MathUtils.clamp(this.heat + (hot ? dt / WARM : -dt / COOL), 0, 1);
    const calm = 1 - Math.exp(-DRAG * dt), slow = Math.exp(-UNWIND * dt);
    const ex = this.eye.x + renderOrigin.x, ez = this.eye.z + renderOrigin.z;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      if (p.tyre) {
        p.angle += SWIRL * p.pace * (1 - .06 * p.angle) * dt;
        if (p.angle < p.until && p.tyre.fed > 0) this.ride(p, p.tyre);
        else this.release(p, p.tyre);
      } else p.age += dt;
      if (p.age >= p.life) {
        this.spare.push(...this.puffs.splice(i, 1));
        continue;
      }
      if (!p.tyre) {
        // Neighbours feel the same eddy, so the cloud folds instead of shaking.
        const torn = TORN * Math.exp(-1.3 * p.age), g = this.gale;
        p.vx += (WIND.x + torn * Math.sin(2.1 * p.z + 1.7 * p.y + g) - p.vx) * calm;
        p.vz += (WIND.z + torn * Math.sin(2.3 * p.x - 1.9 * p.y - .8 * g) - p.vz) * calm;
        p.vy += (RISE + .7 * torn * Math.sin(1.6 * p.x + 2.7 * p.z + .6 * g) - p.vy) * calm;
        p.angle += p.turn * dt;
        const along = -Math.cos(p.angle) * p.whirl;
        p.x += (p.vx - p.axisZ * along) * dt;
        p.y += (p.vy + Math.sin(p.angle) * p.whirl) * dt;
        p.z += (p.vz + p.axisX * along) * dt;
        p.turn *= slow;
        p.whirl *= slow;
      }
      const dx = ex - p.x, dy = this.eye.y - p.y, dz = ez - p.z;
      p.far = Math.hypot(dx, dy, dz);
      // Seen from the left the wheel turns one way, from the right the other, and end-on not at all.
      p.roll += p.turn * dt * (dx * p.axisX + dz * p.axisZ) / (6.2832 * Math.max(.1, p.far));
    }
    this.draw();
  }

  private draw(): void {
    const { geometry } = this.mesh;
    geometry.instanceCount = this.puffs.length;
    if (!this.puffs.length) return;
    const order = [...this.puffs].sort((a, b) => b.far - a.far);
    order.forEach((p, i) => {
      const radius = p.born + p.swell * (1 - Math.exp(-BILLOW * p.age));
      const cover = p.thick * (p.tyre ? THREAD * Math.min(1, p.angle * 1.5) * worn(p.angle) : VEIL + (THREAD - VEIL) * Math.exp(-12 * p.age));
      const along = -Math.cos(p.angle), pull = Math.sqrt(p.strand) * Math.exp(-9 * p.age);
      this.puff.setXYZW(i, p.x - renderOrigin.x, Math.max(p.y, p.floor + .5 * radius), p.z - renderOrigin.z, radius);
      this.state.setXYZW(i, p.age / p.life, p.kind + .999 * (p.roll - Math.floor(p.roll)), p.heat * cover, p.floor);
      this.flow.setXYZ(i, -p.axisZ * along * pull, Math.sin(p.angle) * pull, p.axisX * along * pull);
    });
    this.puff.needsUpdate = this.flow.needsUpdate = this.state.needsUpdate = true;
  }
}
