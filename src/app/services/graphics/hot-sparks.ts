import * as T from 'three';
import type { ImpactSite } from './impact-particles';
import { overRain } from './over-rain';

const MOST = 2400;
/** Time a camera would leave its shutter open: how long a streak a moving spark draws, s. */
const EXPOSURE = 1 / 30;
const GRAVITY = 9.81;
/** Sparks a scraping car tears off, per second: always, and more for each m/s along the wall. */
const TORN = 500, TORN_PER_MPS = 70;
const TICK = 1 / 60;

const rnd = (from: number, to: number) => from + (to - from) * Math.random();
/** Mostly near `from`, seldom near `to`, as in a real shower. */
const rare = (from: number, to: number) => from + (to - from) * Math.random() ** 2.6;

/** Burning crumbs of metal: thin streaks that fly, cool from white to dark red, bounce on the road and burst. Drawn only. */
export class HotSparks {
  /** Levels of the DEV panel, 1 for 100%. Zero keeps the old sparks. */
  level = 0;
  glow = 1;
  reach = 1;
  private readonly at = new Float32Array(MOST * 3);
  private readonly fly = new Float32Array(MOST * 3);
  private readonly left = new Float32Array(MOST);
  private readonly life = new Float32Array(MOST);
  private readonly size = new Float32Array(MOST);
  private readonly drag = new Float32Array(MOST);
  private readonly floor = new Float32Array(MOST);
  private readonly head = new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(T.DynamicDrawUsage);
  private readonly tail = new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(T.DynamicDrawUsage);
  private next = 0;
  private alive = 0;
  private owed = 0;
  private gust = 1;
  private gustLeft = 0;
  private spot = 0;
  private spotY = .5;
  private mesh?: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;

  private add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, drag: number, floor: number): void {
    let i = (this.next + 1) % MOST;
    // Prefers a burnt-out place, or a dense jet would eat its own long sparks.
    for (let tries = 0; tries < 40 && this.left[i] > 0; tries++) i = (i + 1) % MOST;
    this.next = i;
    this.at.set([x, y, z], i * 3);
    this.fly.set([vx, vy, vz], i * 3);
    this.left[i] = this.life[i] = life;
    this.size[i] = size;
    this.drag[i] = drag;
    this.floor[i] = floor;
    this.alive = Math.max(this.alive, 1);
  }

  /** A hit throws one shower off the wall. */
  burst({ x, z, floor, nx, nz, speed, slide, wall }: ImpactSite, quality: number): void {
    const energy = Math.min(1, speed / 24), count = Math.round(this.level * quality * (24 + 170 * energy) * (wall ? 1 : .6)), height = rnd(.35, .6);
    const { reach } = this;
    for (let i = 0; i < count; i++) {
      const out = (wall ? rare(.3, 5 + 7 * energy) : rare(-6, 6) * (Math.random() < .5 ? -1 : 1)) * reach, along = slide * rnd(.15, .85) + rnd(-1, 1) * (2 + 7 * energy) * reach;
      this.add(x + rnd(-.12, .12), floor + height + rnd(-.12, .12), z + rnd(-.12, .12),
        nx * out - nz * along, rare(-.5, 3 + 6 * energy) * reach, nz * out + nx * along, rare(.2, 1.2), rnd(.009, .021), rnd(.6, 2.6), floor);
    }
    this.flash(x, floor + height, z, .16 + .22 * energy, floor);
  }

  /** Metal dragged along metal: a jet from the few points that touch, in uneven gusts. Called once per tick of the game. */
  scrape({ x, z, floor, nx, nz, slide, grind = 0 }: ImpactSite, quality: number): void {
    const pace = Math.abs(slide), { reach } = this;
    this.gustLeft -= TICK;
    if (this.gustLeft <= 0) {
      this.gustLeft = rnd(.04, .22);
      this.gust = rare(.25, 2.4);
      this.spot = rnd(-.5, .5) * grind;
      this.spotY = rnd(.32, .72);
    }
    this.owed += this.level * quality * this.gust * (TORN + TORN_PER_MPS * pace) * TICK;
    const px = x - nz * this.spot + nx * .04, pz = z + nx * this.spot + nz * .04;
    while (this.owed >= 1) {
      this.owed--;
      // Torn off at part of the speed of the car, so the jet trails behind it.
      const along = slide * rnd(.3, .95), out = rare(.15, 3 + .16 * pace) * reach, back = -slide * TICK * Math.random();
      this.add(px - nz * back, floor + this.spotY + rnd(-.03, .03), pz + nx * back,
        nx * out - nz * along, (Math.random() < .3 ? rnd(1, 3.4 + .16 * pace) : rare(-.8, 2.4 + .16 * pace)) * reach, nz * out + nx * along, rare(.2, 1.2), rnd(.009, .022), rnd(.8, 3.2), floor);
    }
    if (Math.random() < .5 * this.gust) this.flash(px, floor + this.spotY, pz, .12 + .05 * this.gust, floor);
  }

  /** Glowing soot that a backfire blows out of a pipe. */
  spit(from: T.Vector3, aim: T.Vector3, vx: number, vz: number, power: number, count: number, floor: number): void {
    for (let i = 0; i < count; i++) {
      const push = rare(2, 13) * (.5 + .5 * power), wide = .22 * push;
      this.add(from.x, from.y, from.z, vx * rnd(.7, .95) + aim.x * push + rnd(-wide, wide), aim.y * push + rnd(-.3, 1) * wide, vz * rnd(.7, .95) + aim.z * push + rnd(-wide, wide),
        rare(.1, .6), rnd(.007, .014), rnd(1.2, 3), floor);
    }
  }

  /** The glare of the point that touches. */
  private flash(x: number, y: number, z: number, size: number, floor: number): void {
    this.add(x, y, z, 0, 0, 0, .05, size, 0, floor);
  }

  update(scene: T.Object3D, dt: number): void {
    if (!this.alive) return;
    const { mesh = this.build(), at, fly, left, life, size, head, tail, floor } = this;
    if (mesh.parent !== scene) scene.add(mesh);
    let count = 0;
    for (let i = 0; i < MOST; i++) {
      if (left[i] <= 0) continue;
      left[i] -= dt;
      if (left[i] <= 0) continue;
      const v = i * 3, flash = size[i] > .1;
      if (!flash) {
        const slow = Math.exp(-this.drag[i] * dt);
        fly[v] *= slow;
        fly[v + 1] = fly[v + 1] * slow - GRAVITY * dt;
        fly[v + 2] *= slow;
        for (let k = 0; k < 3; k++) at[v + k] += fly[v + k] * dt;
        if (at[v + 1] < floor[i] + .012 && fly[v + 1] < 0) this.bounce(i);
      }
      const heat = left[i] / life[i], bright = flash ? .55 : (.75 + .5 * Math.random()) * Math.min(1, 6 * heat);
      head.setXYZW(count, at[v], at[v + 1], at[v + 2], size[i]);
      tail.setXYZW(count++, fly[v], fly[v + 1], fly[v + 2], (flash ? -1 : 1) * (Math.floor(Math.min(.999, heat) * 100) + Math.min(.99, bright * .5)));
    }
    this.alive = count;
    mesh.geometry.instanceCount = count;
    mesh.visible = count > 0;
    mesh.material.uniforms['glow'].value = this.glow;
    head.needsUpdate = tail.needsUpdate = true;
  }

  /** A hot crumb that hits the road hops on, and now and then breaks into smaller ones. */
  private bounce(i: number): void {
    const v = i * 3, { at, fly } = this, hard = -fly[v + 1];
    at[v + 1] = this.floor[i] + .012;
    fly[v] = fly[v] * rnd(.5, .85) + rnd(-.5, .5) * hard * .5;
    fly[v + 1] = hard * rnd(.2, .5);
    fly[v + 2] = fly[v + 2] * rnd(.5, .85) + rnd(-.5, .5) * hard * .5;
    if (this.size[i] < .01 || Math.random() > .3) return;
    for (let n = 0; n < 3; n++) {
      this.add(at[v], at[v + 1], at[v + 2], fly[v] * rnd(.4, 1) + rnd(-1.4, 1.4), rnd(.6, 2.4), fly[v + 2] * rnd(.4, 1) + rnd(-1.4, 1.4), rnd(.1, .26), .008, 3, this.floor[i]);
    }
  }

  private build(): T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial> {
    const quad = new T.PlaneGeometry(1, 1), geometry = new T.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('head', this.head);
    geometry.setAttribute('tail', this.tail);
    const material = new T.ShaderMaterial({
      name: 'Faíscas',
      uniforms: { glow: { value: 1 } },
      vertexShader: `
        attribute vec4 head, tail;
        varying vec2 spot;
        varying vec2 fire;
        varying float round;
        void main() {
          vec4 near = modelViewMatrix * vec4(head.xyz, 1.);
          round = step(tail.w, 0.);
          float packed = abs(tail.w);
          fire = vec2(floor(packed) / 100., fract(packed) * 2.);
          vec3 way = (modelViewMatrix * vec4(tail.xyz, 0.)).xyz * ${EXPOSURE.toFixed(5)};
          vec4 far = near - vec4(way, 0.);
          // Never thinner than about a pixel, or distant sparks twinkle in and out.
          float wide = max(head.w, -near.z * .0011);
          vec2 line = near.xy / max(.05, -near.z) - far.xy / max(.05, -far.z);
          vec2 dir = length(line) > 1e-5 ? normalize(line) : vec2(0., 1.);
          spot = position.xy * 2.;
          vec4 p = round > .5 ? near : mix(far, near, position.y + .5);
          p.xy += vec2(-dir.y, dir.x) * position.x * wide * 2.4 + dir * position.y * wide * (round > .5 ? 2.4 : 1.5);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform float glow;
        varying vec2 spot;
        varying vec2 fire;
        varying float round;
        void main() {
          float heat = fire.x;
          // Colours of cooling iron.
          vec3 tone = mix(vec3(.6, .03, .002), vec3(1., .17, .012), smoothstep(0., .3, heat));
          tone = mix(tone, vec3(1., .36, .05), smoothstep(.25, .6, heat));
          tone = mix(tone, vec3(1., .6, .19), smoothstep(.6, .95, heat));
          float across = exp(-spot.x * spot.x * 5.), along = smoothstep(-1., .7, spot.y) * smoothstep(1., .8, spot.y);
          float light = round > .5 ? exp(-dot(spot, spot) * 5.) * .8 : across * along * (2. + 3.6 * heat);
          tone = mix(tone, vec3(1., .86, .6), round > .5 ? 0. : .6 * across * across * heat * heat);
          gl_FragColor = vec4(tone * light * fire.y * glow, 1.);
        }`,
      transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    });
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.name = 'Faíscas';
    overRain(this.mesh);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    return this.mesh;
  }
}

export const hotSparks = new HotSparks();
