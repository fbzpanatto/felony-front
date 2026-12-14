import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { NitroFlame } from './nitro-flame';

export type WheelSurfaceAt = (x: number, z: number) => { y: number; grass: boolean };

const RUBBER = new THREE.Color(0x1b1918);
const SOIL = new THREE.Color(0x925932);

export interface Particle {
  x: number; y: number; z: number;
  floor: number;
  rx: number; ry: number; rz: number;
  scale: number;
  hex: number;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  grav: number;
  growth: number;
  glow: number;
}

export interface ParticleFxContext {
  geo: Record<string, THREE.BufferGeometry>;
  mat: Record<string, THREE.Material>;
  scene: () => THREE.Scene;
}

export class ParticleFx {
  quality = 1.0;

  private particles: Particle[] = [];
  private freeParticles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particleColors!: Float32Array;
  private particleOpacities!: Float32Array;
  private particleMat!: THREE.ShaderMaterial;
  private readonly _dummyPart = new THREE.Object3D();

  private marksMesh: THREE.InstancedMesh | null = null;
  private readonly _dummyMark = new THREE.Object3D();
  private readonly _markLast = new Float32Array(8).fill(NaN);
  private readonly markHeight = new Float32Array(4);
  private markCursor = 0;
  private maxMarks = 0;
  private shake = 0;
  private readonly flames: NitroFlame[] = [];

  fxY = 0;

  constructor(private readonly ctx: ParticleFxContext) {}

  init(): void {
    this.particles = [];
    this.freeParticles = [];

    this.particleColors = new Float32Array(CONFIG.MAX_PARTICLES * 3);
    this.particleOpacities = new Float32Array(CONFIG.MAX_PARTICLES);

    this.particleMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: `
        attribute vec3 instanceColor;
        attribute float instanceOpacity;
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          vColor = instanceColor;
          vOpacity = instanceOpacity;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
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
    this.ctx.scene().add(this.particleMesh);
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
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) this.marksMesh.setMatrixAt(i, zero);
    this.marksMesh.instanceMatrix.needsUpdate = true;
    this.ctx.scene().add(this.marksMesh);
    this.maxMarks = count;
    this.markCursor = this.markCursor % count;
  }

  reset(): void {
    for (const p of this.particles) {
      this.freeParticles.push(p);
    }

    this.particles.length = 0;

    if (this.marksMesh) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < this.maxMarks; i++) this.marksMesh.setMatrixAt(i, zero);
      this.marksMesh.instanceMatrix.needsUpdate = true;
    }
    this.markCursor = 0;

    this.shake = 0;
    for (const f of this.flames) f.reset();
  }

  fluxFlames(x: number, y: number, z: number, angle: number): void {
    if (Math.random() > this.quality) return;
    const fx = Math.sin(angle);
    const fz = Math.cos(angle);
    const hex = Math.random() > 0.4 ? 0xff2b2b : 0xff4d00;
    const p = this.emitParticle(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, hex);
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
    return { x: 0, y: 0, z: 0, floor: 0, rx: 0, ry: 0, rz: 0, scale: 1, hex: 0xffffff, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, spin: 0, grav: -52, growth: 0, glow: 1 };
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

  private emitParticle(x: number, y: number, z: number, hex: number): Particle {
    const p = this.acquireParticle();
    p.hex = hex;
    p.x = x; p.y = y + this.fxY; p.z = z;
    p.floor = this.fxY;
    p.rx = Math.random() * 3; p.ry = Math.random() * 3; p.rz = Math.random() * 3;
    p.scale = 1;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.grav = -52;
    p.spin = 6;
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
      const sp = 10 + Math.random() * 34;
      const p = this.emitParticle(x, 1.2, z, i % 3 === 0 ? 0xffffff : hex);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 9 + Math.random() * 22;
      p.maxLife = p.life = 0.7 + Math.random() * 0.6;
      p.scale = 0.8 + Math.random() * 1.2;
    }
    for (let i = 0; i < Math.round(5 * this.quality); i++) {
      const p = this.emitParticle(x, 1.6 + i * 0.5, z, 0xffb03a);
      p.vx = (Math.random() - 0.5) * 5; p.vz = (Math.random() - 0.5) * 5; p.vy = 5 + Math.random() * 5;
      p.maxLife = p.life = 0.45;
      p.scale = 2.6 + Math.random() * 2;
      p.grav = 6; p.growth = 5; p.spin = 1;
      p.glow = 2.5;
    }
    this.addShake(1.4);
  }

  sparks(x: number, z: number, hex?: number, power?: number): void {
    const n = Math.round((power || 8) * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 6 + Math.random() * 18;
      const p = this.emitParticle(x, 0.9, z, hex || 0xffd23f);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 4 + Math.random() * 10;
      p.maxLife = p.life = 0.25 + Math.random() * 0.3;
      p.scale = 0.5;
      p.glow = 2.5;
    }
  }

  smoke(x: number, z: number, size = 1, groundY = this.fxY): void {
    if (Math.random() > this.quality) return;
    const p = this.emitParticle(x, 0.5, z, Math.random() > 0.5 ? 0xb3ada0 : 0xa59b8a);
    p.floor = groundY;
    p.y = groundY + .5;
    p.vx = (Math.random() - 0.5) * 3; p.vz = (Math.random() - 0.5) * 3; p.vy = 3.5;
    p.maxLife = p.life = 0.6;
    p.scale = 1.1 * size;
    p.grav = 2; p.growth = 3.2 * size; p.spin = 0.6;
  }

  engineSmoke(x: number, y: number, z: number, isFire: boolean = false): void {
    if (Math.random() > this.quality) return;
    const hex = isFire ? (Math.random() > 0.5 ? 0xe8662a : 0xf0b050) : (Math.random() > 0.5 ? 0x77706a : 0x45403c);
    const life = isFire ? 0.4 : 0.8;
    const p = this.emitParticle(x, y, z, hex);
    p.vx = (Math.random() - 0.5) * 4; p.vz = (Math.random() - 0.5) * 4; p.vy = 4 + Math.random() * 3;
    p.maxLife = p.life = life;
    p.scale = 1.5;
    p.grav = 3; p.growth = 4; p.spin = 1;
    if (isFire) p.glow = 2.5;
  }

  nitroJet(anchor: THREE.Object3D, x: number, y: number, z: number, slot: number): void {
    while (this.flames.length <= slot) this.flames.push(new NitroFlame());
    this.flames[slot].fire(anchor, x, y, z);
  }

  nitroFlame(x: number, y: number, z: number, angle: number, carSpeed = 0, direction?: THREE.Vector3): void {
    const fx = direction?.x ?? Math.sin(angle);
    const fz = direction?.z ?? Math.cos(angle);
    const cvx = -fx * carSpeed;
    const cvz = -fz * carSpeed;
    const plumeScale = direction ? 0.55 : 1;
    if (Math.random() < 0.6) {
      const p = this.emitParticle(x, y, z, 0xffa020);
      const speed = direction ? 4 + Math.random() * 4 : 6;
      p.vx = fx * speed + (direction ? 0 : cvx * 0.6 + (Math.random() - 0.5) * 8);
      p.vz = fz * speed + (direction ? 0 : cvz * 0.6 + (Math.random() - 0.5) * 8);
      p.vy = direction ? direction.y * speed : 1 + Math.random() * 3;
      p.maxLife = p.life = 0.25 + Math.random() * 0.2;
      p.scale = 0.28 * plumeScale;
      p.grav = direction ? 0 : -8; p.spin = 4;
      p.glow = 2.5;
    }
    if (Math.random() < 0.8) {
      const p = this.emitParticle(x, y, z, Math.random() > 0.5 ? 0x6e6a66 : 0x8a8580);
      const speed = direction ? 1 + Math.random() * 2 : 2;
      p.vx = fx * speed + (direction ? 0 : (Math.random() - 0.5) * 2);
      p.vz = fz * speed + (direction ? 0 : (Math.random() - 0.5) * 2);
      p.vy = direction ? direction.y * speed : 1 + Math.random() * 1.5;
      p.maxLife = p.life = 0.8 + Math.random() * 0.4;
      p.scale = 0.9 * plumeScale;
      p.grav = direction ? 0 : 1; p.growth = 3.4 * plumeScale; p.spin = 0.8;
    }
  }

  debris(x: number, z: number, power?: number): void {
    const n = Math.round((power || 5) * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * 12;
      const p = this.emitParticle(x, 1.0 + Math.random(), z, Math.random() > 0.5 ? 0x222222 : 0x555555);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 5 + Math.random() * 15;
      p.maxLife = p.life = 0.5 + Math.random() * 0.7;
      p.scale = 0.5 + Math.random() * 0.8;
      p.grav = -45; p.spin = 12;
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

  wheelMarks(x: number, z: number, angle: number, wheelbase: number, track: number, surfaceAt: WheelSurfaceAt): void {
    if (!this.marksMesh || this.maxMarks === 0) return;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const rx = fz, rz = -fx;
    const last = this._markLast;
    for (let w = 0; w < 4; w++) {
      const along = (w < 2 ? 0.5 : -0.5) * wheelbase;
      const side = (w % 2 === 0 ? -0.5 : 0.5) * track;
      const wx = x + fx * along + rx * side, wz = z + fz * along + rz * side;
      const lx = last[w * 2], lz = last[w * 2 + 1];

      const dx = wx - lx, dz = wz - lz;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) continue;
      last[w * 2] = wx; last[w * 2 + 1] = wz;
      const surface = surfaceAt(wx, wz);
      const previousY = this.markHeight[w];
      this.markHeight[w] = surface.y;
      if (Number.isNaN(lx) || d > 4) continue;
      const rise = surface.y - previousY;
      const mx = (lx + wx) / 2, mz = (lz + wz) / 2;
      if (!surface.grass && Math.random() < 0.6) this.smoke(wx, wz, 0.65, surface.y);
      const i = this.markCursor;
      this.markCursor = (this.markCursor + 1) % this.maxMarks;
      this._dummyMark.position.set(mx, (previousY + surface.y) / 2 + 0.045, mz);
      this._dummyMark.rotation.set(-Math.PI / 2 - Math.atan2(rise,d), Math.atan2(dx,dz), 0, 'YXZ');
      this._dummyMark.scale.set(surface.grass ? 0.34 : 0.26, Math.hypot(d,rise) * 1.04, 1);
      this._dummyMark.updateMatrix();
      this.marksMesh.setMatrixAt(i, this._dummyMark.matrix);
      this.marksMesh.setColorAt(i, surface.grass ? SOIL : RUBBER);
      this.marksMesh.instanceColor!.needsUpdate = true;
    }
    this.marksMesh.instanceMatrix.needsUpdate = true;
  }

  endWheelMarks(): void {
    this._markLast.fill(NaN);
  }

  addShake(v: number): void {
    this.shake = Math.min(2.4, this.shake + v);
  }

  update(dt: number): void {
    for (const f of this.flames) f.update(dt);
    this.shake = Math.max(0, this.shake - CONFIG.CAM_SHAKE_DECAY * dt * (0.5 + this.shake));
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
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor + 0.15) {
        p.y = p.floor + 0.15;
        p.vy = Math.abs(p.vy) * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rx += p.spin * dt;
      p.ry += p.spin * dt;
      if (p.growth) {
        p.scale += p.growth * dt;
      }
      const t = p.life / p.maxLife;

      this._dummyPart.position.set(p.x, p.y, p.z);
      this._dummyPart.rotation.set(p.rx, p.ry, p.rz);
      this._dummyPart.scale.set(p.scale, p.scale, p.scale);
      this._dummyPart.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummyPart.matrix);

      const r = (((p.hex >> 16) & 255) / 255) * p.glow;
      const g = (((p.hex >> 8) & 255) / 255) * p.glow;
      const b = ((p.hex & 255) / 255) * p.glow;
      this.particleColors[i * 3] = r;
      this.particleColors[i * 3 + 1] = g;
      this.particleColors[i * 3 + 2] = b;
      this.particleOpacities[i] = t;
    }
    if (this.particleMesh) {
      this.particleMesh.count = this.particles.length;
      if (this.particles.length > 0) {
        this.particleMesh.instanceMatrix.needsUpdate = true;
        this.particleMesh.geometry.attributes['instanceColor'].needsUpdate = true;
        this.particleMesh.geometry.attributes['instanceOpacity'].needsUpdate = true;
      }
    }
  }
}
