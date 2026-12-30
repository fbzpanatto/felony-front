import {
  CustomBlending, HalfFloatType, Matrix4, OneFactor, Object3D, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
  type Camera, type WebGLRenderer,
} from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { realHeadlights } from '../game/dev-trials';
import { beamSpread, CAR_HEADS } from '../vehicles/car-heads';
import { afterfire } from './afterfire';
import { nitroGlare } from './nitro-fire';

type Car = Pick<Vehicle, 'type' | 'role' | 'isStored' | 'mesh' | 'body'>;

/** The driven car and how strong its lamps burn, 0 to 1. `ready` is false while the picture skips this pass, as in Pixel. */
export const headlights = { car: null as Car | null, level: 0, ready: false };

/** True when the pass lights the road for this car, so the flat beam stays off. */
export function castHeadlights(car: Car, level: number): boolean {
  const cast = headlights.ready && realHeadlights() && level > 0 && car.role === 'player' && !car.isStored;
  headlights.car = cast ? car : null;
  headlights.level = level;
  return cast;
}

const fragment = `
uniform sampler2D tDiffuse, depthMap;
uniform mat4 unproject, project;
uniform vec3 lamps[2];
uniform vec3 right, up, ahead, eye;
uniform float power, spread, tall, nose;
uniform vec4 fire;
uniform vec3 fireTone;
varying vec2 vUv;

vec3 placeAt(vec2 uv) {
  vec4 p = unproject * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2. - 1., 1.);
  return p.xyz / p.w;
}

vec3 shorter(vec3 a, vec3 b) { return dot(a, a) < dot(b, b) ? a : b; }

vec3 normalAt(vec3 place) {
  // From far away one pixel of depth is too coarse to tell the slope of the ground, so the neighbours stand further apart.
  vec2 texel = (1. + floor(length(place - eye) / 15.)) / vec2(textureSize(depthMap, 0));
  // The nearer neighbour on each axis keeps the edge of one object from bending into the next.
  vec3 across = shorter(placeAt(vUv + vec2(texel.x, 0.)) - place, place - placeAt(vUv - vec2(texel.x, 0.)));
  vec3 upward = shorter(placeAt(vUv + vec2(0., texel.y)) - place, place - placeAt(vUv - vec2(0., texel.y)));
  return normalize(cross(across, upward) + 1e-9);
}

/** Flash of a backfire: it lights what is near the pipes, and the car keeps it from the road ahead. */
float flashAt(vec3 place) {
  vec3 way = fire.xyz - place;
  float far = length(way);
  if (far > 9.) return 0.;
  return fire.w * max(0., .3 + .7 * dot(normalAt(place), way) / far) * (1. - smoothstep(5., 9., far)) * (1. - smoothstep(0., 2.4, -dot(way, ahead))) / (1. + .9 * far * far);
}

/** Beam of one lamp by the tangent of the angle off its axis. It fades upwards over many degrees: any edge narrower than that cuts the light in two where the road waves. */
float beam(vec2 angle, float along) {
  float low = 1. - smoothstep(-.02, .3, angle.y);
  angle.x /= spread;
  float wide = exp(-angle.x * angle.x * 3.4) * smoothstep(1., 4.5, along);
  float hot = exp(-angle.x * angle.x * 34.) * smoothstep(2., 16., along);
  return low * (.34 * wide + .8 * hot);
}

float beamAt(vec3 place, vec3 normal, vec3 lamp) {
  vec3 ray = place - lamp;
  float along = dot(ray, ahead);
  if (along < .15) return 0.;
  float reach = length(ray);
  // Rough ground throws grazing light back to the driver, and a crest turns away from the lamps little by little instead of going dark at once.
  float facing = pow(max(0., .1 - dot(normal, ray) / reach) / 1.1, .7);
  return beam(vec2(dot(ray, right), dot(ray, up)) / along, along) * facing * (1. - smoothstep(55., 90., along)) / (1. + reach * reach / 260.);
}

/** Share of the light that reaches the place past what stands on the way to the lamps, as far as the camera sees it. */
float clearWay(vec3 place, vec3 normal, vec3 lamp) {
  vec3 from = place + normal * .06, way = lamp - from;
  // Each pixel samples other points of the way, so a thin rail leaves a soft shade and not stripes.
  float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  // How far a wave strays from the straight line grows with the length of that line.
  float clear = 1., wave = min(.2 + .02 * length(way), .8);
  for (int i = 0; i < SHADOW_STEPS; i++) {
    float done = (float(i) + shift) / float(SHADOW_STEPS);
    vec4 clip = project * vec4(from + way * done, 1.);
    vec2 uv = clip.xy / clip.w * .5 + .5;
    if (clip.w <= 0. || uv != clamp(uv, 0., 1.)) break;
    vec3 seen = placeAt(uv);
    // The car that carries the lamps never shades them, and flat ground never shades itself, or a distant camera speckles it.
    if (dot(seen - lamp, ahead) < nose || dot(seen - place, normal) < .05 + .012 * length(seen - place)) continue;
    float behind = clip.w - (project * vec4(seen, 1.)).w;
    float shade = smoothstep(.12, .4, behind) * (1. - smoothstep(3.2, 5., behind));
    if (shade > 0.) {
      // A wave of the road never blocks the beam, or it draws a hard line across the light. Unlike a car, it lies flat and stays close to the straight line from the wheels to the place.
      vec2 texel = 1. / vec2(textureSize(depthMap, 0));
      vec3 lie = normalize(cross(placeAt(uv + vec2(texel.x, 0.)) - seen, placeAt(uv + vec2(0., texel.y)) - seen) + 1e-9);
      float rise = dot(seen - mix(place, lamp - up * tall, done), up);
      shade *= 1. - smoothstep(.6, .85, abs(dot(lie, up))) * (1. - smoothstep(wave, wave + .15, rise));
    }
    clear = min(clear, 1. - .9 * shade);
    if (clear < .15) break;
  }
  return clear;
}

void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  vec3 place = placeAt(vUv), middle = .5 * (lamps[0] + lamps[1]), ray = place - middle;
  float along = dot(ray, ahead), light = 0., clear = 1.;
  if (source.a >= 0. && texture2D(depthMap, vUv).r < 1. && along > .15 && along < 90. && abs(dot(ray, right)) < 1.6 * along + 1.) {
    vec3 normal = normalAt(place);
    light = power * (beamAt(place, normal, lamps[0]) + beamAt(place, normal, lamps[1]));
    if (light > .015) clear = clearWay(place, normal, middle);
  }
  // Averages the shade of each block of four pixels, which hides the sampling pattern.
  vec2 corner = mod(floor(gl_FragCoord.xy), 2.) - .5;
  clear -= dFdx(clear) * corner.x;
  clear -= dFdy(clear) * corner.y;
  light *= clamp(clear, 0., 1.);
  // A car or a wall right ahead catches the light head-on. The eye closes a little instead of seeing plain white.
  light /= 1. + .22 * light;
  // The night picture still holds the paint of each surface under its blue tint. What already shines gains little.
  vec3 paint = clamp(source.rgb, 0., 100.) * DYE;
  paint /= 1. + max(paint.r, max(paint.g, paint.b));
  vec3 burn = fire.w > 0. && source.a >= 0. && texture2D(depthMap, vUv).r < 1. ? flashAt(place) * fireTone : vec3(0.);
  gl_FragColor = vec4((light * vec3(1., .88, .68) + burn) * (paint + .012), 0.);
}`;

/** Strength of the lamps over the moonlight. */
const GAIN = 18;
const FLASH = 5.5;
/** Light of a backfire and of the nitro, which mixes blue and orange. */
const POP = new Vector3(1, .44, .12), JET = new Vector3(.82, .5, .42);
const point = new Vector3(), heart = new Vector3();

/** Lights the scene from the lamps of the driven car, point by point from its depth, so the beam climbs, drops and folds over whatever it hits. */
export class HeadlightPass extends Pass {
  private readonly quad = new FullScreenQuad(new ShaderMaterial({
    name: 'HeadlightPass',
    toneMapped: false, depthTest: false, depthWrite: false,
    defines: { SHADOW_STEPS: 20, DYE: 'vec3(12., 7., 3.4)' },
    uniforms: {
      tDiffuse: { value: null }, depthMap: { value: null }, unproject: { value: new Matrix4() }, project: { value: new Matrix4() },
      lamps: { value: [new Vector3(), new Vector3()] },
      right: { value: new Vector3() }, up: { value: new Vector3() }, ahead: { value: new Vector3() }, eye: { value: new Vector3() }, power: { value: 0 },
      spread: { value: 1 }, tall: { value: 0 }, nose: { value: 0 }, fire: { value: new Vector4() }, fireTone: { value: new Vector3() },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: fragment,
  }));

  private readonly light = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  /** Adds the light to the picture and leaves its alpha tags alone. */
  private readonly add = new FullScreenQuad(new ShaderMaterial({
    name: 'HeadlightAdd',
    toneMapped: false, depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    uniforms: { light: { value: this.light.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D light; varying vec2 vUv; void main() { gl_FragColor = texture2D(light, vUv); }',
  }));

  constructor() {
    super();
    this.enabled = false;
    // A swap would hand the scene depth to the next pass as its own target. The GPU refuses that draw and the screen goes black.
    this.needsSwap = false;
  }

  override setSize(width: number, height: number): void {
    this.light.setSize(width, height);
  }

  get uniforms(): ShaderMaterial['uniforms'] {
    return (this.quad.material as ShaderMaterial).uniforms;
  }

  /** Takes the lamps where this frame draws them. The pass stays off while no lamp burns in `scene`. */
  prepare(scene: Object3D, camera: Camera): void {
    headlights.ready = true;
    const { car, level } = headlights;
    this.enabled = !!car && level > 0 && car.mesh.visible && car.mesh.parent === scene;
    if (!this.enabled || !car) return;
    const { body, type } = car, lens = CAR_HEADS[type], { x, y, z } = lens, { len, cls } = CONFIG.VEHICLES[type], u = this.uniforms;
    body.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    [x, -x].forEach((side, i) => (u['lamps'].value[i] as Vector3).copy(point.set(side, y, z)).applyMatrix4(body.matrixWorld));
    body.matrixWorld.extractBasis(u['right'].value, u['up'].value, u['ahead'].value);
    u['ahead'].value.normalize();
    // A motorcycle leans far into a bend. Its beam stays level, or half of it leaves the road.
    if (cls === 'bike') u['up'].value.crossVectors(u['ahead'].value, u['right'].value.crossVectors(Object3D.DEFAULT_UP, u['ahead'].value));
    u['right'].value.normalize().negate();
    u['up'].value.normalize();
    u['project'].value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
    u['unproject'].value.copy(u['project'].value).invert();
    u['eye'].value.setFromMatrixPosition(camera.matrixWorld);
    const glare = afterfire.glare(point), jet = nitroGlare(heart);
    if (jet > glare) point.copy(heart);
    u['fire'].value.set(point.x, point.y, point.z, FLASH * Math.max(glare, jet));
    u['fireTone'].value.copy(jet > glare ? JET : POP);
    u['spread'].value = beamSpread(lens);
    u['tall'].value = y;
    // A lamp set back in the body never throws the shade of its own nose.
    u['nose'].value = Math.max(.3, len / 2 - z + .05);
    // The same light over a wider sheet is weaker.
    u['power'].value = GAIN * level / Math.sqrt(u['spread'].value);
  }

  override render(renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    this.uniforms['tDiffuse'].value = readBuffer.texture;
    this.uniforms['depthMap'].value = readBuffer.depthTexture;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.light);
    this.quad.render(renderer);
    renderer.setRenderTarget(readBuffer);
    this.add.render(renderer);
    renderer.autoClear = autoClear;
  }

  override dispose(): void {
    this.light.dispose();
    for (const quad of [this.quad, this.add]) {
      quad.material.dispose();
      quad.dispose();
    }
  }
}
