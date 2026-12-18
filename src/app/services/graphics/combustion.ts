import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Particle } from './particle-fx';

export const enum Plume { None, Tire, Engine, Flame, Exhaust, Dust, Soot }

const vertexShader = `
  attribute vec4 plume;
  varying vec4 params;
  varying vec2 point;
  void main() {
    params = plume;
    point = uv * 2.0 - 1.0;
    vec4 center = modelViewMatrix * instanceMatrix[3];
    center.xy += position.xy * plume.xy;
    gl_Position = projectionMatrix * center;
  }
`;

const fragmentShader = `
  varying vec4 params;
  varying vec2 point;
  float hash(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
               mix(hash(i+vec2(0,1)), hash(i+vec2(1)), f.x), f.y);
  }
  void main() {
    float age = params.z;
    float kind = floor(params.w);
    float seed = fract(params.w) * 73.;
    vec2 p = point;
    vec2 flow = p * 2.2 + vec2(seed, seed - age * (kind == 3. ? 3. : .85));
    float n = .65 * noise(flow) + .25 * noise(flow * 2.4) + .1 * noise(flow * 5.2);
    float fade = 1. - smoothstep(.15, 1., age);
    if (kind == 3.) {
      float h = p.y * .5 + .5;
      p.x += (n - .5) * h * .8;
      p.x *= .85 + 1.55 * h * h;
      float heat = 1. - length(p) + (n - .5) * .65 - age * .35;
      vec3 color = mix(vec3(1.4,.055,.006), vec3(2.6,.64,.025), smoothstep(.08,.56,heat));
      color = mix(color, vec3(3.,1.9,.55), smoothstep(.58,.95,heat));
      gl_FragColor = vec4(color, smoothstep(.02,.42,heat) * fade * .87);
    } else {
      float density = 1. - smoothstep(.04, .93, length(p) + (n - .5) * .38);
      bool tire = kind < 1.5;
      bool exhaust = kind == 4.;
      vec3 tint = tire ? vec3(.69,.73,.76) : vec3(.17,.16,.15);
      if (exhaust) tint = mix(vec3(.36,.57,.93), vec3(.48,.51,.54), smoothstep(0.,.33,age));
      float opacity = exhaust ? .21 : (tire ? .31 : .39);
      if (kind == 5.) { tint = vec3(.58,.55,.51); opacity = .23; }
      gl_FragColor = vec4(tint * (.69 + n * .58), density * fade * (.45 + n) * opacity);
    }
    gl_FragColor.a *= 1. - smoothstep(.85, 1., max(abs(point.x), abs(point.y)));
  }
`;

export function combustionMesh(): THREE.InstancedMesh {
  const geo = new THREE.PlaneGeometry();
  const capacity = CONFIG.MAX_PARTICLES;
  geo.setAttribute('plume', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.count = 0;
  return mesh;
}

const transform = new THREE.Matrix4();

export function writePlume(mesh: THREE.InstancedMesh, p: Particle): void {
  const i = mesh.count++;
  const age = 1 - p.life / p.maxLife;
  const flame = p.plume === Plume.Flame;
  const width = p.scale * (flame ? 1 - .55 * age : 1);
  mesh.geometry.getAttribute('plume').setXYZW(i, width, p.scale * (flame ? 1.85 : .85), age, p.plume + p.rz * .3);
  mesh.setMatrixAt(i, transform.makeTranslation(p.x, p.y, p.z));
}
