import * as T from 'three';
import { mulberry32 } from '../../../models/utils';

const CAPACITY = 320;

function foldedBlade() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -.12, 0, 0, .12, 0, 0, -.17, .52, .1, .04, .48, .19, .18, .49, .06, .25, 1, -.05,
  ], 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute([
    .17,.28,.2, .36,.48,.21, .37,.58,.32, 1,1,.84, .66,.82,.46, 1,1,.94,
  ], 3));
  geometry.setIndex([0,1,3, 0,3,2, 3,1,4, 2,3,5, 3,4,5]);
  return geometry;
}

function dustMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec4 puff;
      varying vec2 point;
      varying vec4 data;
      void main() {
        point = uv * 2. - 1.;
        data = puff;
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.xy += position.xy * puff.x * vec2(1.35, .88);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 point;
      varying vec4 data;
      float cloud(vec2 p) {
        float a = atan(p.y, p.x + .00001);
        return length(p) + .078*sin(5.*a+data.z) + .042*sin(8.*a-data.z);
      }
      void main() {
        float age = data.y;
        float d = cloud(point);
        float edge = .80 - .14*age*age;
        float aa = clamp(fwidth(d),.008,.13);
        float coverage = 1. - smoothstep(edge-aa,edge+aa,d);
        if (coverage < .01) discard;
        float light = 1.-smoothstep(.68-aa,.68+aa,cloud(point-vec2(.09,.21)));
        float rim = smoothstep(edge-.065-aa,edge-.065+aa,d);
        vec3 shade = mix(vec3(.21,.20,.064),vec3(.36,.177,.083),data.w);
        vec3 sun = mix(vec3(.64,.65,.26),vec3(.94,.62,.32),data.w);
        vec3 tint = mix(shade,sun,light);
        tint = mix(tint,vec3(1.,.85,.55),rim*light*.83);
        tint *= 1. - .31*rim*(1.-light);
        gl_FragColor = vec4(tint,coverage*(1.-smoothstep(.18,1.,age))*mix(.25,.73,data.w));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function batch(geo: T.BufferGeometry, mat: T.Material, name: string) {
  const mesh = new T.InstancedMesh(geo, mat, CAPACITY);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

const greens = [0xc3ed55, 0x87cf34, 0x579c20, 0xa0d839, 0x459832];
const browns = [0x713c23, 0xca8347, 0x9d532e, 0xe8a757];

export class CircuitSpray {
  readonly group = new T.Group();
  private readonly blades = batch(foldedBlade(), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), 'Cut grass');
  private readonly grit = batch(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), 'Earth chips');
  private readonly cloud = batch(new T.PlaneGeometry(), dustMaterial(), 'Dust');
  private readonly puff = new T.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(T.DynamicDrawUsage);
  private readonly transform = new T.Object3D();
  private readonly color = new T.Color();
  private readonly random = mulberry32(5722);
  private cursor = 0;
  private readonly particles = Array.from({ length: CAPACITY }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floor: 0, life: 0, duration: 0,
    size: 0, angle: 0, spin: 0, color: 0, soil: false, dust: false,
  }));

  constructor(private readonly mode: 'circuit' | 'rally' = 'circuit') {
    this.group.name = mode === 'rally' ? 'Fafe · Terra e grama' : 'Interlagos · Tyre spray';
    this.cloud.geometry.setAttribute('puff', this.puff);
    for (const mesh of [this.blades, this.grit]) mesh.setColorAt(0, this.color);
    this.group.add(this.blades, this.grit, this.cloud);
    this.reset();
  }

  reset(): void {
    for (const p of this.particles) p.life = 0;
    this.cursor = 0;
    this.blades.count = this.grit.count = this.cloud.count = 0;
    this.group.visible = false;
  }

  emit(x: number, y: number, z: number, vx: number, vz: number, side: number, soil: boolean, power: number): void {
    const rnd = this.random;
    const count = soil ? 3 : this.mode === 'rally' ? 6 : 4;
    const speed = Math.max(1, Math.hypot(vx, vz));
    const colors = soil ? browns : greens;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % CAPACITY;
      const dust = i === 0;
      const kick = (.5 + power) * (.45 + .6 * rnd());
      const spread = (side * 1.45 + rnd() * 4.2 - 2.1) * kick;
      const trail = (dust ? .5 : 1.7) * kick;
      p.soil = soil;
      p.dust = dust;
      p.x = x + (rnd() - .5) * .16;
      p.z = z + (rnd() - .5) * .16;
      p.floor = y;
      p.y = y + (dust ? .105 : .04);
      p.vx = (vz * spread - vx * trail) / speed;
      p.vz = (-vx * spread - vz * trail) / speed;
      p.vy = dust ? .65 + .92 * kick : 1 + (soil ? 2.4 : 2.65) * kick;
      p.spin = (rnd() - .5) * 28;
      p.angle = rnd() * Math.PI * 2;
      p.duration = p.life = dust ? .38 + .38 * kick : .32 + .32 * kick;
      p.size = dust ? (soil ? .83 : .39) * kick : (soil ? .024 + .043 * rnd() : .065 + .105 * rnd()) * kick;
      if (this.mode === 'rally') {
        if (dust && soil) {
          p.size *= 1.15 + .48 * power;
          p.vy += .52 * power;
        } else if (!soil && !dust) {
          p.size *= 1.4;
          p.vy += .74 * power;
        }
      }
      p.color = colors[Math.floor(rnd() * colors.length)];
    }
    this.group.visible = true;
  }

  advance(dt: number): void {
    if (!this.group.visible) return;
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= (p.dust ? .9 : p.soil ? 15 : 11) * dt;
      p.y += p.vy * dt;
      if (p.y <= p.floor) p.life = 0;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.angle += p.spin * dt * (p.dust ? .12 : 1);
    }
  }

  draw(): void {
    if (!this.group.visible) return;
    const { blades, grit, cloud, transform } = this;
    blades.count = grit.count = cloud.count = 0;
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      const age = 1 - p.life / p.duration;
      if (p.dust) {
        const i = cloud.count++;
        this.puff.setXYZW(i, p.size * (.34 + 2 * age), age, p.angle, Number(p.soil));
        cloud.setMatrixAt(i, transform.matrix.makeTranslation(p.x, p.y, p.z));
        continue;
      }
      const mesh = p.soil ? grit : blades;
      const size = p.size * Math.min(1, (1 - age) * 3);
      transform.position.set(p.x, p.y, p.z);
      transform.rotation.set(p.angle, p.angle * .62, p.spin);
      transform.scale.set(size, size, p.soil ? size * .65 : size);
      transform.updateMatrix();
      mesh.setMatrixAt(mesh.count, transform.matrix);
      mesh.setColorAt(mesh.count++, this.color.setHex(p.color));
    }
    this.group.visible = blades.count + grit.count + cloud.count > 0;
    for (const mesh of [blades, grit, cloud]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (cloud.count) this.puff.needsUpdate = true;
  }
}
