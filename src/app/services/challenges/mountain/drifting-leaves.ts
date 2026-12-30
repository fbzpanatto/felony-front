import * as T from 'three';
import { mulberry32 } from '../../../models/utils';
import { sceneInk } from '../../graphics/anime-light';
import { blades, heading, leafFragment, leafVertex, type Shed } from './leaf-blades';

/** Metres of air around the car that hold the leaves; one that leaves by a side comes back by the other. */
export const AIR = new T.Vector3(112, 16, 112);
const LIFT = 5;
const FALL = .34;
const BREEZE = new T.Vector2(1.9, 1.1);

const vertexShader = `
  attribute vec4 seed;
  uniform vec3 place;
  uniform float fall, clock, size, share;
  ${leafVertex}
  void main() {
    // Whole multiples of the fall keep every leaf continuous when the phase wraps.
    vec3 at = fract(seed.xyz + place - vec3(0., fall * (2. + floor(seed.w * 3.)), 0.)) - .5;
    vec3 border = 1. - smoothstep(.4, .5, abs(at));
    at = at * vec3(${AIR.x}., ${AIR.y}., ${AIR.z}.) + vec3(0., ${LIFT}., 0.);
    float turn = seed.w * 61.;
    at.xz += .8 * vec2(sin(clock * 1.7 + turn), cos(clock * 1.3 + turn * 1.7));
    // The air parts around the car, so no leaf crosses the body or the cabin.
    float gap = length(at);
    at *= sqrt(gap * gap + 7.3) / max(gap, .01);
    float a = clock * (1.6 + 2.2 * seed.x) + turn, b = clock * (1.1 + 1.7 * seed.z) + turn * 2.3;
    mat3 tumble = mat3(cos(a), 0., -sin(a), 0., 1., 0., sin(a), 0., cos(a))
      * mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b));
    float near = smoothstep(2., 6., -(modelViewMatrix * vec4(at, 1.)).z) * clamp((share - seed.w) * 8. + 1., 0., 1.);
    vec3 leaf = tumble * position * size * (.75 + .6 * seed.y) * near * border.x * border.y * border.z;
    dress(at, tumble * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at + leaf, 1.);
  }
`;

const fragmentShader = `
  ${leafFragment}
  void main() {
    gl_FragColor = vec4(leafPaint(1.), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const wrap = (phase: number) => T.MathUtils.euclideanModulo(phase, 1);

/** Leaves on their way down, carried by the breeze. */
export function driftingLeaves(shed: Shed) {
  const place = new T.Vector3(), breeze = new T.Vector2();
  const fall = { value: 0 }, clock = { value: 0 }, share = { value: 1 };
  const geometry = blades(shed.airborne, shed);
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(Float32Array.from({ length: shed.airborne * 4 }, mulberry32(7411)), 4));
  const root = new T.Mesh(geometry, new T.ShaderMaterial({
    name: 'Serra · Folhas no vento', vertexShader, fragmentShader,
    uniforms: { ...sceneInk, heading, place: { value: place }, fall, clock, share, size: { value: shed.size } },
    // Drawn after the solids without depth, or the ink pass would outline each one in black.
    transparent: true, depthWrite: false, side: T.DoubleSide,
  }));
  root.name = 'Folhas no vento';
  root.frustumCulled = false;
  root.renderOrder = 1;

  /** @param amount share of the leaves that fall here, 0 to 1. */
  function advance(dt: number, x: number, y: number, z: number, amount = 1) {
    share.value += (amount - share.value) * (1 - Math.exp(-.8 * dt));
    clock.value += dt;
    fall.value = wrap(fall.value + dt * FALL / AIR.y);
    const gust = dt * (1 + .7 * Math.sin(clock.value * .43));
    breeze.set(wrap(breeze.x + BREEZE.x * gust / AIR.x), wrap(breeze.y + BREEZE.y * gust / AIR.z));
    place.set(wrap(breeze.x - x / AIR.x), wrap(-y / AIR.y), wrap(breeze.y - z / AIR.z));
    root.position.set(x, y, z);
  }
  return { root, advance };
}
