import type { ChassisSuspension } from '../../models/suspension/chassis';
import { emitImpact, type ImpactSite } from './impact-particles';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { Plume, combustionMesh, writePlume } from './combustion';
import { NitroJet } from './nitro-fire';
import { overRain } from './over-rain';
import { TireSmoke } from './tire-smoke';
import { tireSmoke } from '../game/dev-trials';

export type WheelSurfaceAt = (x: number, z: number) => { y: number; grass: boolean; dust?: boolean };

const RUBBER = new THREE.Color(0x1b1918);
const SOIL = new THREE.Color(0x925932);
const DUST = 0xc9a77c;

export interface Particle {
  shape?: 'spark' | 'chip';
  plume: Plume;
  x: number; y: number; z: number;
  floor: number;
  rx: number; ry: number; rz: number;
  scale: number; hex: number;
  life: number; maxLife: number;
  vx: number; vy: number; vz: number;
  spin: number; grav: number; growth: number; glow: number;
}

export interface ParticleFxContext {
  geo: Record<string, THREE.BufferGeometry>;
  mat: Record<string, THREE.Material>;
  scene: () => THREE.Scene;
}

const PUFF_EVERY = .045;

export class ParticleFx {
  quality = 1.0;

  private particles: Particle[] = [];
  private freeParticles: Particle[] = [];
  private readonly plumes = combustionMesh();
  readonly tires = new TireSmoke();
  private particleMesh!: THREE.InstancedMesh;
  private particleColors!: Float32Array;
  private particleOpacities!: Float32Array;
  private particleMat!: THREE.ShaderMaterial;
  private readonly _dummyPart = new THREE.Object3D();

  private marksMesh: THREE.InstancedMesh | null = null;
  private readonly markMatrix = new THREE.Matrix4();
  private readonly _markLast = new Float32Array(16).fill(NaN);
  private readonly markHeight = new Float32Array(8);
  private markCursor = 0;
  private maxMarks = 0;
  private shake = 0;
  private readonly flames: NitroJet[] = [];

  fxY = 0;

  constructor(private readonly ctx: ParticleFxContext) {}

  init(): void {
    this.particles = [];
    this.freeParticles = [];

    this.particleColors = new Float32Array(CONFIG.MAX_PARTICLES * 3);
    this.particleOpacities = new Float32Array(CONFIG.MAX_PARTICLES);

    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 instanceColor;
        attribute float instanceOpacity;
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          vColor = instanceColor;
          vOpacity = abs(instanceOpacity);
          vec3 vertex = position;
          if (instanceOpacity < 0.) {
            float tip = clamp(.5 + position.z / .45, 0., 1.);
            vertex.xy *= .17 + .83 * tip;
            vOpacity *= .04 + .96 * tip;
            vColor *= vec3(.8 + .35*tip, .5 + .62*tip, .25 + .9*tip);
          }
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vertex, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          gl_FragColor = vec4(vColor, vOpacity);
        }
      `,
      transparent: true,
      depthWrite: false
    });

    this.particleMesh = new THREE.InstancedMesh(this.ctx.geo['spark'], this.particleMat, CONFIG.MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.geometry.setAttribute('instanceColor', new THREE.InstancedBufferAttribute(this.particleColors, 3).setUsage(THREE.DynamicDrawUsage));
    this.particleMesh.geometry.setAttribute('instanceOpacity', new THREE.InstancedBufferAttribute(this.particleOpacities, 1).setUsage(THREE.DynamicDrawUsage));
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = this.plumes.count = 0;
    this.ctx.scene().add(overRain(this.particleMesh), overRain(this.plumes));
    this.tires.mount(this.ctx.scene());
    for (const f of this.flames) f.reset();
  }

  setMarkCount(want: number): void {
    if (want === this.maxMarks) return;
    if (want <= 0) {
      if (this.marksMesh) {
        this.ctx.scene().remove(this.marksMesh);
        this.marksMesh.dispose();
        this.marksMesh = null;
      }
      this.maxMarks = 0;
      this.markCursor = 0;
      return;
    }
    this.buildMarks(want);
  }

  private buildMarks(count: number): void {
    if (this.marksMesh) {
      this.ctx.scene().remove(this.marksMesh);
      this.marksMesh.dispose();
    }
    this.marksMesh = new THREE.InstancedMesh(this.ctx.geo['quad'], this.ctx.mat['tireMark'], count);
    this.marksMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.marksMesh.frustumCulled = false;
    // The first skid would otherwise add the colours and need a second shader.
    this.marksMesh.setColorAt(0, new THREE.Color());
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) this.marksMesh.setMatrixAt(i, zero);
    this.marksMesh.instanceMatrix.needsUpdate = true;
    this.ctx.scene().add(this.marksMesh);
    this.maxMarks = count;
    this.markCursor = this.markCursor % count;
  }

  reset(): void {
    this.freeParticles.push(...this.particles);
    this.tires.clear();
    this.particles.length = this.plumes.count = 0;
    if (this.particleMesh) this.particleMesh.count = 0;
    this.endWheelMarks();

    if (this.marksMesh) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < this.maxMarks; i++) this.marksMesh.setMatrixAt(i, zero);
      this.marksMesh.instanceMatrix.needsUpdate = true;
    }
    this.markCursor = 0;

    this.shake = 0;
    for (const f of this.flames) f.reset();
  }

  fluxFlames(x: number, y: number, z: number, angle: number, groundY: number): void {
    if (Math.random() > this.quality) return;
    const fx = Math.sin(angle);
    const fz = Math.cos(angle);
    const hex = Math.random() > 0.4 ? 0xff2b2b : 0xff4d00;
    const p = this.emitParticle(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, hex, groundY);
    p.vx = -fx * 4 + (Math.random() - 0.5) * 3;
    p.vz = -fz * 4 + (Math.random() - 0.5) * 3;
    p.vy = 2 + Math.random() * 4;
    p.maxLife = p.life = 0.3 + Math.random() * 0.2;
    p.scale = 0.9;
    p.grav = -10;
    p.growth = 2;
    p.spin = 8;
  }

  private newParticle(): Particle {
    return { plume: Plume.None, x: 0, y: 0, z: 0, floor: 0, rx: 0, ry: 0, rz: 0, scale: 1, hex: 0xffffff, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, spin: 0, grav: -52, growth: 0, glow: 1 };
  }

  private acquireParticle(): Particle {
    if (this.freeParticles.length) return this.freeParticles.pop()!;
    if (this.particles.length >= CONFIG.MAX_PARTICLES) {
      const old = this.particles[0];
      const last = this.particles.pop()!;
      if (last !== old) this.particles[0] = last;
      return old;
    }
    return this.newParticle();
  }

  private emitParticle(x: number, y: number, z: number, hex: number, groundY = this.fxY): Particle {
    const p = this.acquireParticle();
    p.shape = undefined;
    p.plume = Plume.None;
    p.hex = hex;
    p.x = x; p.y = y + groundY; p.z = z;
    p.floor = groundY;
    p.rx = Math.random() * 3; p.ry = Math.random() * 3; p.rz = Math.random() * 3;
    p.scale = 1;
    p.vx = p.vy = p.vz = 0;
    p.grav = -52; p.spin = 6;
    p.maxLife = p.life = 1;
    p.growth = 0;
    p.glow = 1;
    this.particles.push(p);
    return p;
  }

  explosion(x: number, z: number, hex: number, power?: number): void {
    const n = Math.round((power || 18) * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 6;
      const p = this.emitParticle(x, .8, z, hex);
      p.vx = Math.cos(a) * sp;
      p.vz = Math.sin(a) * sp;
      if (i % 3 === 0) {
        p.shape = 'spark';
        p.hex = 0xffce83;
        p.scale = .022;
        p.vy = 2 + Math.random() * 6;
        p.grav = -9.81;
        p.maxLife = p.life = .22 + Math.random() * .36;
      } else {
        const flame = i % 3 === 1;
        p.plume = flame ? Plume.Flame : Plume.Soot;
        p.scale = flame ? 1.2 : .85;
        p.vy = 1 + Math.random() * 3;
        p.grav = flame ? 1.5 : .35;
        p.growth = flame ? 2.3 : 2.9;
        p.maxLife = p.life = flame ? .24 + Math.random() * .3 : .9 + Math.random() * .65;
      }
    }
    this.addShake(1.4);
  }

  private readonly emit = this.emitParticle.bind(this);

  impact(site: ImpactSite): void {
    emitImpact(site, this.quality, this.emit);
  }

  sparks(x: number, z: number, hex?: number, power?: number): void {
    const n = Math.round((power || 8) * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 6;
      const p = this.emitParticle(x, 0.9, z, hex || 0xffd23f);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = .6 + Math.random() * 3;
      p.shape = 'spark';
      p.grav = -9.81;
      p.maxLife = p.life = .13 + Math.random() * .22;
      p.scale = .018 + Math.random() * .012;
    }
  }

  smoke(x: number, z: number, size = 1, groundY = this.fxY, hex = 0xffffff): void {
    // The small puffs are the front tyres, which hardly smoke.
    if (tireSmoke() && hex !== DUST) return size < .6 ? undefined : this.tires.emit(x, z, groundY, this.quality);
    if (Math.random() > this.quality) return;
    const p = this.emitParticle(x, .18, z, hex, groundY);
    p.plume = Plume.Tire;
    p.vx = (Math.random() - .5) * 1.25;
    p.vz = (Math.random() - .5) * 1.25;
    p.vy = .42 + Math.random() * .46;
    p.maxLife = p.life = .7 + Math.random() * .42;
    p.scale = size * (.65 + .35 * Math.random());
    p.grav = .25;
    p.growth = 2.5 * size;
  }

  engineSmoke(x: number, y: number, z: number, isFire = false, vx = 0, vz = 0): void {
    if (Math.random() > this.quality) return;
    if (!isFire || Math.random() < .4) {
      const p = this.emitParticle(x, y, z, 0x555555);
      p.plume = Plume.Engine;
      p.vx = vx * .25 + Math.random() - .5;
      p.vz = vz * .25 + Math.random() - .5;
      p.vy = .85 + Math.random() * .55;
      p.maxLife = p.life = .52 + Math.random() * .26;
      p.scale = .43;
      p.grav = .22;
      p.growth = 1.45;
    }
    if (!isFire) return;
    const p = this.emitParticle(x + (Math.random() - .5) * .65, y, z + (Math.random() - .5) * .65, 0xff9222);
    p.plume = Plume.Flame;
    p.vx = vx * .89 + Math.random() - .5;
    p.vz = vz * .89 + Math.random() - .5;
    p.vy = 1.7 + Math.random() * 1.2;
    p.maxLife = p.life = .18 + Math.random() * .17;
    p.scale = .41 + Math.random() * .32;
    p.grav = .7;
    p.growth = .4;
  }

  nitroJet(anchor: THREE.Object3D, x: number, y: number, z: number, slot: number, aim?: THREE.Vector3, size = 1): void {
    while (this.flames.length <= slot) this.flames.push(new NitroJet());
    this.flames[slot].fire(anchor, x, y, z, aim, size);
  }

  nitroSmoke(x: number, y: number, z: number, direction: THREE.Vector3, speed: number, scale = 1): void {
    if (Math.random() > this.quality * .85) return;
    const offset = scale * (.42 + Math.random() * .34);
    const p = this.emitParticle(x + offset * direction.x, y - this.fxY + offset * direction.y, z + offset * direction.z, 0xa4afba);
    p.plume = Plume.Exhaust;
    p.floor = p.y - .25;
    const jet = 3 + Math.random() * 2 - speed * .16;
    p.vx = direction.x * jet + (Math.random() - .5) * .75;
    p.vz = direction.z * jet + (Math.random() - .5) * .75;
    p.vy = direction.y * jet + .48 + Math.random() * .45;
    p.maxLife = p.life = .38 + Math.random() * .26;
    p.scale = scale * (.3 + Math.random() * .18);
    p.grav = .5;
    p.growth = 1.9 * scale;
  }

  debris(x: number, z: number, power?: number): void {
    const n = Math.round((power || 5) * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 5;
      const p = this.emitParticle(x, 1.0 + Math.random(), z, Math.random() > 0.5 ? 0x222222 : 0x555555);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = .5 + Math.random() * 3;
      p.maxLife = p.life = 0.5 + Math.random() * 0.7;
      p.shape = 'chip';
      p.scale = .06 + Math.random() * .18;
      p.grav = -9.81; p.spin = 12;
    }
  }

  pickupBurst(x: number, z: number, hex: number): void {
    const n = Math.round(6 * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const p = this.emitParticle(x, 1.5, z, hex);
      p.vx = Math.cos(a) * 7; p.vz = Math.sin(a) * 7; p.vy = 7;
      p.maxLife = p.life = 0.35;
      p.scale = 0.42;
      p.grav = -20;
    }
  }

  wheelMarks(x: number, z: number, angle: number, wheelbase: number, track: number, surfaceAt: WheelSurfaceAt, rig?: ChassisSuspension, lit?: (front: boolean) => boolean): void {
    if (!this.marksMesh || this.maxMarks === 0) return;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const rx = fz, rz = -fx;
    this.tires.heading.set(fx, fz);
    const last = this._markLast;
    const puff = !!lit && this.sincePuff >= PUFF_EVERY;
    if (puff) this.sincePuff = 0;
    for (let w = 0; w < (rig?.corners.length ?? 4); w++) {
      const corner = rig?.corners[w];
      const front = corner?.front ?? w < 2;
      if ((corner && !corner.wheel.normalForce) || (lit && !lit(front))) {
        last[w * 2] = last[w * 2 + 1] = NaN;
        continue;
      }
      const along = corner?.z ?? (front ? .5 : -.5) * wheelbase;
      const side = corner?.x ?? (w % 2 === 0 ? -.5 : .5) * track;
      const wx = x + fx * along + rx * side, wz = z + fz * along + rz * side;
      const lx = last[w * 2], lz = last[w * 2 + 1];
      this.tires.step.set(0, 0);
      this.tires.roll(w, wx, wz, side, corner?.r);
      if (puff) {
        const { y, grass, dust } = surfaceAt(wx, wz);
        if (!grass || dust) this.smoke(wx, wz, dust ? 1.6 : 1, y, dust ? DUST : 0xffffff);
      }

      const dx = wx - lx, dz = wz - lz;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) continue;
      last[w * 2] = wx; last[w * 2 + 1] = wz;
      const surface = surfaceAt(wx, wz), previousY = this.markHeight[w];
      this.markHeight[w] = surface.y;
      if (Number.isNaN(lx) || d > 4) continue;
      this.tires.step.set(dx, dz);
      const rise = surface.y - previousY;
      const mx = (lx + wx) / 2, mz = (lz + wz) / 2;
      if ((!surface.grass || surface.dust) && Math.random() < (front ? .28 : .85)) {
        this.smoke(wx, wz, (front ? .55 : .9) * (surface.dust ? 1.6 : 1), surface.y, surface.dust ? DUST : 0xffffff);
      }
      const i = this.markCursor;
      this.markCursor = (this.markCursor + 1) % this.maxMarks;
      const width = surface.grass ? .34 : .26;
      const sx = dz / d * width, sz = -dx / d * width;
      const cross = surfaceAt(mx + sx / 2, mz + sz / 2).y - surfaceAt(mx - sx / 2, mz - sz / 2).y;
      this.markMatrix.set(
        sx, -dx * 1.04, 0, mx,
        cross, -rise * 1.04, 1, (previousY + surface.y) / 2 + .045,
        sz, -dz * 1.04, 0, mz,
        0, 0, 0, 1,
      );
      this.marksMesh.setMatrixAt(i, this.markMatrix);
      this.marksMesh.setColorAt(i, surface.grass ? SOIL : RUBBER);
      this.marksMesh.instanceColor!.needsUpdate = true;
    }
    this.marksMesh.instanceMatrix.needsUpdate = true;
  }

  /** Seconds since a tyre spinning in place last puffed; distance alone would leave a launch without smoke. */
  private sincePuff = 0;

  endWheelMarks(): void {
    this._markLast.fill(NaN);
  }

  /** How hard the last blows still shake the car. */
  get shaking(): number {
    return this.shake;
  }

  addShake(v: number): void {
    this.shake = Math.min(2.4, this.shake + v);
  }

  update(dt: number): void {
    this.sincePuff += dt;
    this.tires.update(dt);
    for (const f of this.flames) f.update(dt);
    this.shake = Math.max(0, this.shake - CONFIG.CAM_SHAKE_DECAY * dt * (0.5 + this.shake));
    const exhaustDrag = Math.exp(-4 * dt);
    this.plumes.count = 0;
    let solids = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        const last = this.particles[this.particles.length - 1];
        this.particles[i] = last;
        this.particles.pop();
        this.freeParticles.push(p);
        continue;
      }
      if (p.plume === Plume.Exhaust || p.plume === Plume.Soot) {
        p.vx *= exhaustDrag;
        p.vz *= exhaustDrag;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const floor = p.floor + (p.shape ? .015 : .15);
      if (p.y < floor) {
        p.y = floor;
        p.vy = Math.abs(p.vy) * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rx += p.spin * dt;
      p.ry += p.spin * dt;
      if (p.growth) {
        p.scale += p.growth * dt;
      }
      if (p.plume !== Plume.None) {
        writePlume(this.plumes, p);
        continue;
      }
      const index = solids++;
      const t = p.life / p.maxLife;

      this._dummyPart.position.set(p.x, p.y, p.z);
      if (p.shape === 'spark') {
        const horizontal = Math.hypot(p.vx, p.vz);
        const length = Math.min(Math.max(.53, p.scale * 14), Math.hypot(horizontal, p.vy) * Math.max(.039, p.scale));
        this._dummyPart.rotation.set(-Math.atan2(p.vy, horizontal), Math.atan2(p.vx, p.vz), 0, 'YXZ');
        this._dummyPart.scale.set(p.scale, p.scale, Math.max(p.scale, length));
      } else {
        this._dummyPart.rotation.set(p.rx, p.ry, p.rz, 'XYZ');
        this._dummyPart.scale.set(p.scale, p.shape === 'chip' ? p.scale * .16 : p.scale, p.shape === 'chip' ? p.scale * .6 : p.scale);
      }
      this._dummyPart.updateMatrix();
      this.particleMesh.setMatrixAt(index, this._dummyPart.matrix);

      const r = (((p.hex >> 16) & 255) / 255) * p.glow;
      const g = (((p.hex >> 8) & 255) / 255) * p.glow;
      const b = ((p.hex & 255) / 255) * p.glow;
      this.particleColors[index * 3] = r;
      const hot = p.shape === 'spark';
      this.particleColors[index * 3 + 1] = hot ? g * (.38 + .8 * t) : g;
      this.particleColors[index * 3 + 2] = hot ? b * t * t : b;
      const opacity = p.shape ? Math.min(1, t * 3) : t;
      this.particleOpacities[index] = hot ? -opacity : opacity;
    }
    if (this.plumes.count) {
      this.plumes.instanceMatrix.needsUpdate = true;
      this.plumes.geometry.attributes['plume'].needsUpdate = true;
    }
    if (this.particleMesh) {
      this.particleMesh.count = solids;
      if (solids > 0) {
        this.particleMesh.instanceMatrix.needsUpdate = true;
        this.particleMesh.geometry.attributes['instanceColor'].needsUpdate = true;
        this.particleMesh.geometry.attributes['instanceOpacity'].needsUpdate = true;
      }
    }
  }
}
