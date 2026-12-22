import * as T from 'three';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import type { TyreContact } from '../tyre-contact';
import { Ground } from './circuit-pack';
import type { CircuitStage } from './circuit-stage';

type Pavement = Pick<CircuitStage['pavement'], 'height'>;
type Wheel = TyreContact['wheels'][number];
const SEGMENTS = 320;
const LIFE = 18;

function imprintMaterial() {
  return new T.ShaderMaterial({
    ...ROAD_DEPTH, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    uniforms: { clock: { value: 0 } },
    vertexShader: `
      attribute vec4 tread;
      attribute float born;
      uniform float clock;
      varying vec4 printData;
      void main() {
        printData = tread;
        printData.z *= 1. - smoothstep(10., ${LIFE}.0, clock-born);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec4 printData;
      float grain(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      void main() {
        float u = abs(printData.x), v = printData.y;
        float grit = grain(floor(printData.xy * vec2(9.,20.)));
        float mottling = grain(floor(printData.xy * vec2(3.,4.)));
        float edge = 1. - smoothstep(.74,1.,u + .16*grit);
        float grooves = smoothstep(.035,.08,abs(u-.46));
        float blocks = smoothstep(.03,.16,fract(v*6. + u*.6));
        float load = printData.z;
        float coverage = smoothstep(.08,.44,load + .34*grit + .25*mottling - .43);
        float alpha = load * edge * coverage * (.32 + .68*grooves*blocks);
        if (alpha < .01) discard;
        float soil = smoothstep(.06,.67,printData.w + .3*(mottling-.5));
        vec3 ink = mix(vec3(.035,.076,.012),vec3(.15,.052,.017),soil);
        vec3 sun = mix(vec3(.184,.29,.036),vec3(.4,.155,.045),soil);
        gl_FragColor = vec4(mix(ink,sun,step(.68,grit)) * (.65+.48*mottling),alpha*.93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function buffer(width: number) {
  return new T.BufferAttribute(new Float32Array(SEGMENTS * 4 * width), width).setUsage(T.DynamicDrawUsage);
}

function anchor() {
  return { x: NaN, z: NaN, along: 0, amount: 0, left: new T.Vector3(), right: new T.Vector3() };
}

export class CircuitImprints {
  private readonly position = buffer(3);
  private readonly tread = buffer(4);
  private readonly born = buffer(1);
  private readonly ends: ReturnType<typeof anchor>[] = [];
  private cursor = 0;
  private last = -Infinity;
  readonly mesh = new T.Mesh(new T.BufferGeometry(), imprintMaterial());

  constructor() {
    const { geometry } = this.mesh;
    const indices: number[] = [];
    for (let i = 0; i < SEGMENTS * 4; i += 4) indices.push(i, i+1, i+2, i+2, i+1, i+3);
    geometry.setIndex(indices);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('tread', this.tread);
    geometry.setAttribute('born', this.born);
    this.mesh.name = 'Interlagos · Tyre imprints';
    this.mesh.frustumCulled = false;
    this.reset();
  }

  reset(): void {
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
    this.mesh.material.uniforms['clock'].value = 0;
    this.last = -Infinity;
    this.cursor = 0;
    for (const end of this.ends) end.x = NaN;
  }

  step(dt: number, wheels: readonly Wheel[], pavement: Pavement): void {
    const clock = this.mesh.material.uniforms['clock'];
    clock.value += dt;
    for (let i = 0; i < wheels.length; i++) {
      const end = this.ends[i] ??= anchor();
      const { residue, patch, point } = wheels[i];
      const { x, z, finish } = point;
      const { grass, soil } = residue;
      const amount = grass + soil;
      if (!Number.isFinite(x) || !amount || (finish !== Ground.Asphalt && finish !== Ground.Paved)) {
        end.x = NaN;
        continue;
      }
      const dx = x - end.x, dz = z - end.z, distance = Math.hypot(dx, dz);
      if (distance < .28) continue;
      if (!(distance < 4)) {
        end.along = 0;
      } else {
        const nx = dz * patch / distance, nz = -dx * patch / distance;
        if (!end.along) this.edge(end, pavement, end.x, end.z, nx, nz);
        const k = this.cursor * 4;
        this.write(k, end, soil / amount, clock.value);
        this.edge(end, pavement, x, z, nx, nz);
        end.along += distance;
        end.amount = amount;
        this.write(k + 2, end, soil / amount, clock.value);
        this.cursor = (this.cursor + 1) % SEGMENTS;
        this.mesh.geometry.drawRange.count = Math.min(SEGMENTS * 6, this.mesh.geometry.drawRange.count + 6);
        this.last = clock.value;
      }
      end.x = x;
      end.z = z;
      end.amount = amount;
    }
    if (this.last === clock.value) this.position.needsUpdate = this.tread.needsUpdate = this.born.needsUpdate = true;
    this.mesh.visible = clock.value - this.last < LIFE;
  }

  private edge(end: ReturnType<typeof anchor>, road: Pavement, x: number, z: number, nx: number, nz: number) {
    end.left.set(x+nx, road.height(x+nx, z+nz) + .008, z+nz);
    end.right.set(x-nx, road.height(x-nx, z-nz) + .008, z-nz);
  }

  private write(i: number, end: ReturnType<typeof anchor>, soil: number, time: number) {
    const { left, right, along, amount } = end;
    this.position.setXYZ(i, left.x, left.y, left.z);
    this.position.setXYZ(i+1, right.x, right.y, right.z);
    this.tread.setXYZW(i, -1, along, amount, soil);
    this.tread.setXYZW(i+1, 1, along, amount, soil);
    this.born.setX(i, time);
    this.born.setX(i+1, time);
  }
}
