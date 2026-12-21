import * as THREE from 'three';
import { pixelClock } from './pixel-coat';
import { waterLight } from './pixel-water';
import { renderOrigin } from './render-origin';

const BIRDS = 21;
const LEAVES = 48;
const FIREFLIES = 40;

const vertexShader = `
  attribute vec4 seed;
  attribute vec2 role;
  uniform vec3 focus;
  uniform vec2 origin;
  uniform float clock;
  uniform vec4 sunLight;
  varying vec4 vSeed;
  varying float vKind;
  varying float vShow;

  vec2 anchored(vec2 offset, float span) {
    return focus.xz + (fract((offset * span - focus.xz) / span) - .5) * span;
  }

  void main() {
    float kind = role.x;
    float day = 1. - sunLight.w;
    vec3 world;
    float size = 2.;
    vShow = 1.;
    if (kind < .5) {
      float flock = floor(role.y / 7.);
      float member = mod(role.y, 7.);
      float turn = clock * (.05 + .015 * flock) + flock * 2.1;
      float radius = 45. + 14. * flock;
      vec3 center = vec3(focus.x + cos(turn) * radius, focus.y + 30. + 5. * flock, focus.z + sin(turn) * radius);
      vec3 ahead = vec3(-sin(turn), 0., cos(turn));
      vec3 side = vec3(ahead.z, 0., -ahead.x);
      float rank = ceil(member / 2.);
      float wing = mod(member, 2.) * 2. - 1.;
      world = center - ahead * rank * 2.2 + side * wing * rank * 1.8 + vec3(0., sin(clock * 1.3 + member) * .4, 0.);
      size = 6.;
      vShow = smoothstep(.15, .45, day);
    } else if (kind < 1.5) {
      vec2 at = anchored(seed.xy, 80.);
      float fall = mod(clock * (1.1 + seed.w) + seed.z * 12., 12.);
      world = vec3(at.x + sin(clock * 1.3 + seed.z * 6.3) * 1.5, focus.y + 12. - fall, at.y + cos(clock * .9 + seed.w * 6.3) * 1.2);
      vShow = .35 + .65 * day;
    } else {
      vec2 at = anchored(seed.xy, 60.);
      world = vec3(at.x + sin(clock * .7 + seed.z * 9.) * 1.2, focus.y + .6 + 1.4 * seed.z + sin(clock * 1.9 + seed.w * 6.3) * .3, at.y + cos(clock * .6 + seed.w * 9.) * 1.2);
      vShow = smoothstep(.6, .9, sunLight.w) * step(.35, sin(clock * (1.4 + seed.w) + seed.z * 20.));
    }
    vSeed = seed;
    vKind = kind;
    gl_PointSize = vShow > .01 ? size : 0.;
    gl_Position = projectionMatrix * viewMatrix * vec4(world - vec3(origin.x, 0., origin.y), 1.);
  }
`;

const fragmentShader = `
  uniform float clock;
  varying vec4 vSeed;
  varying float vKind;
  varying float vShow;

  void main() {
    if (vShow < .01) discard;
    vec2 c = floor(gl_PointCoord * 6.);
    if (vKind < .5) {
      float up = step(.5, fract(clock * 3. + vSeed.x));
      float x = abs(c.x - 2.5) - .5;
      float y = up > .5 ? 3. - x : 2. + step(1.5, x);
      if (abs(c.y - y) > .5 || x > 2.) discard;
      gl_FragColor = vec4(.11, .1, .18, 1.);
      return;
    }
    if (vKind < 1.5) {
      vec3 leaf = mix(vec3(.85, .42, .12), vec3(.86, .72, .2), step(.5, vSeed.z));
      leaf = mix(leaf, vec3(.42, .58, .16), step(.8, vSeed.w));
      gl_FragColor = vec4(leaf * vShow, 1.);
      return;
    }
    gl_FragColor = vec4(vec3(.9, 1., .45) * 3., 1.);
  }
`;

export class PixelLife {
  readonly points: THREE.Points;
  private readonly focus = new THREE.Vector3();
  private readonly origin = new THREE.Vector2();

  constructor() {
    const count = BIRDS + LEAVES + FIREFLIES;
    const geometry = new THREE.BufferGeometry();
    const seeds = new Float32Array(count * 4);
    const roles = new Float32Array(count * 2);
    let state = 7;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) seeds[i * 4 + k] = random();
      roles[i * 2] = i < BIRDS ? 0 : i < BIRDS + LEAVES ? 1 : 2;
      roles[i * 2 + 1] = i < BIRDS ? i : 0;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    geometry.setAttribute('role', new THREE.BufferAttribute(roles, 2));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        focus: { value: this.focus },
        origin: { value: this.origin },
        clock: pixelClock,
        sunLight: waterLight,
      },
      vertexShader,
      fragmentShader,
      depthWrite: false,
      fog: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.points.visible = false;
  }

  update(active: boolean, focus: THREE.Vector3): void {
    this.points.visible = active;
    if (!active) return;
    this.focus.copy(focus);
    this.origin.set(renderOrigin.x, renderOrigin.z);
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
