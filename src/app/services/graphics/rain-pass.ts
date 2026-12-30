import {
  Color, CustomBlending, HalfFloatType, Matrix4, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
  type Camera, type WebGLRenderer,
} from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { feel } from '../game/speed-feel';
import { litLamps } from './lamp-halo';
import { BOLT_GLSL, paintBolts } from './lightning';
import { nitroGlare } from './nitro-fire';
import { drawOverRain } from './over-rain';
import { renderOrigin } from './render-origin';
import { storm } from './storm';

/** World pattern of the puddles repeats after this many metres, so the shader never sees huge numbers. */
const WRAP = 512;
const FOG = .0042;
/** Lamps that draw a streak on the wet road. The last place is for the nitro. */
const LAMPS = 9;

const fragment = `
uniform sampler2D tDiffuse, depthMap;
uniform mat4 unproject, project;
uniform vec3 eye, cloud;
uniform vec3 origin;
uniform float wet, veil, time, flash, lift, pixel, stand;
uniform vec4 gaze;
uniform vec3 strike;
uniform vec4 bolt;
uniform vec3 lampAt[${LAMPS}];
uniform vec4 lampTone[${LAMPS}];
varying vec2 vUv;

vec3 placeAt(vec2 uv) {
  vec4 p = unproject * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2. - 1., 1.);
  return p.xyz / p.w;
}
vec3 shorter(vec3 a, vec3 b) { return dot(a, a) < dot(b, b) ? a : b; }
float hash(vec2 p) { p = mod(p, 512.); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}

${BOLT_GLSL}
/** Long soft streaks of the lamps on a rough wet mirror: narrow sideways, stretched towards the eye. */
vec3 streaks(vec3 place, vec3 look, float climb, vec2 slope) {
  vec2 ahead = normalize(look.xz);
  vec3 light = vec3(0.);
  for (int i = 0; i < ${LAMPS}; i++) {
    if (lampTone[i].a <= 0.) continue;
    vec3 to = lampAt[i] - place;
    float along = dot(to.xz, ahead);
    if (along < .05) continue;
    float side = (ahead.x * to.z - ahead.y * to.x + slope.x * along * 2.2) / (.16 + .035 * along), high = (climb * along - to.y) / (.3 + .3 * along);
    light += lampTone[i].rgb * lampTone[i].a * exp(-side * side - high * high - along * .1);
  }
  return light;
}

/** Rings of the drops that hit standing water: slope of the surface. */
vec2 rings(vec2 at) {
  vec2 slope = vec2(0.);
  for (float k = 0.; k < 2.; k++) {
    vec2 p = at * (2.1 + 1.3 * k) + k * 17., id = floor(p);
    float seed = hash(id + k * 31.), life = fract(time * 1.4 + seed);
    vec2 from = fract(p) - .5 - (vec2(hash(id + 3.), hash(id + 8.)) - .5) * .5;
    float far = length(from), ring = far - life * .45;
    slope += from / max(far, .02) * sin(ring * 46.) * exp(-ring * ring * 260.) * (1. - life);
  }
  return slope;
}

void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  float depth = texture2D(depthMap, vUv).r;
  if (depth >= 1.) {
    // Low cloud over the whole sky, a little uneven, thinner overhead.
    vec3 way = normalize(placeAt(vUv) - eye);
    vec2 high = way.xz / (abs(way.y) + .16);
    float shape = noise(high * 1.7 + time * .012) * .6 + noise(high * 4.1 - time * .02) * .4;
    vec3 sky = cloud * (.8 + .34 * shape);
    if (flash > 0.) {
      // The strike lights the cloud from inside, most around itself.
      float near = max(0., dot(way, strike)), rise = way.y / (length(way.xz) * bolt.y), heap = 0., part = .5;
      vec2 at = high * vec2(1.6) + bolt.z * 3.1;
      for (int i = 0; i < 5; i++) {
        heap += part * noise(at);
        at = mat2(1.6, 1.2, -1.2, 1.6) * at + 7.3;
        part *= .5;
      }
      // Heavy dark cloud lies over the place the bolt comes from, torn at its lower edge.
      float cover = smoothstep(.44, .66, heap + .13 * smoothstep(.6, 1.1, rise) - .1 * smoothstep(.5, .1, rise));
      sky = mix(sky, sky * .45, cover * min(1., flash * 2.));
      sky += vec3(.5, .52, .66) * flash * (.1 + .8 * pow(near, 9.)) * (.35 + 1.3 * heap * heap) * (1. - .82 * cover);
      sky += boltAt(way, cover, heap);
    }
    gl_FragColor = vec4(sky, .94) * min(1., veil);
    return;
  }
  vec3 place = placeAt(vUv), look = place - eye;
  // From high above, the air between the lens and the car stays clear.
  float range = length(look), far = max(0., range - stand), haze = 1. - exp(-far * ${FOG} * veil);
  look = gaze.w > .5 ? gaze.xyz : look / range;
  // The anime pass lifts and warms lit surfaces but not the sky, so mist on land starts darker to end the same.
  vec3 mist = (cloud + vec3(.1, .115, .16) * flash) * vec3(.56, .64, .76);
  vec4 water = vec4(0.);
  vec3 burn = vec3(0.);
  // Cars carry a tag above 1 in the alpha: paint is not wet ground.
  bool ground = wet > 0. && source.a >= 0. && source.a < 1.5 && far < 160.;
  if (ground || flash > 0.) {
    vec2 texel = (1. + floor(far / 15.)) / vec2(textureSize(depthMap, 0));
    vec3 across = shorter(placeAt(vUv + vec2(texel.x, 0.)) - place, place - placeAt(vUv - vec2(texel.x, 0.)));
    vec3 upward = shorter(placeAt(vUv + vec2(0., texel.y)) - place, place - placeAt(vUv - vec2(0., texel.y)));
    vec3 normal = normalize(cross(across, upward) + 1e-9);
    if (normal.y < 0.) normal = -normal;
    // Whatever faces the strike shows its paint for a moment. Far away and right at the lens the slope is only noise.
    float top = max(source.r, max(source.g, source.b)) + 1e-4;
    // What already shines, as a gate, a lit road or a drop at the lens, takes no more light than white paint, or it burns out to a white block.
    if (source.a >= 0.) burn = source.rgb * min(1., .5 / (lift * top)) * vec3(1., .96, .98) * flash * lift
      * (.38 + .85 * mix(max(0., dot(normal, strike)), .5, max(smoothstep(60., 160., far), 1. - smoothstep(3., 7., range)))) * mix(.6, 1., smoothstep(2., 6., range));
    // Seen whole from above, the bare paint of a dark night is a carpet of colours.
    if (stand > 0.) burn = .62 * mix(burn, vec3(dot(burn, vec3(.2126, .7152, .0722))) * vec3(.94, 1., 1.1), .6);
    // Grass and bare soil drink the water. Only grey ground keeps a film.
    float paved = (1. - smoothstep(.04, .16, (source.g - max(source.r, source.b)) / top)) * (1. - smoothstep(.03, .2, (source.r - source.b) / top))
      * (1. - smoothstep(.24, .36, (source.g - source.r) / top));
    // From above, the grey patches of the land show too. They lean to red and a road leans to blue.
    if (stand > 0.) paved *= smoothstep(.06, .2, (source.b - source.r) / top);
    float level = ground ? smoothstep(.9, .985, normal.y) * paved : 0.;
    if (level > .01) {
      vec2 at = mod(place.xz + origin.xy, ${WRAP}.);
      float pool = smoothstep(.5, .68, noise(at * .33) * .7 + noise(at * 1.1) * .3);
      vec2 slope = rings(at) * pool * .05 * (1. - smoothstep(8., 34., far));
      slope += (vec2(noise(at * 5.3), noise(at * 5.3 + 40.)) - .5) * mix(.05, .008, pool);
      vec3 mirror = normalize(vec3(slope.x, 1., slope.y) + normal * .6);
      vec3 ray = reflect(look, mirror);
      ray.y = max(ray.y, .015);
      vec3 seen = mist * (1.05 + .3 * ray.y) + vec3(.5, .56, .8) * flash * .6 * pow(max(0., dot(ray, strike)), 5.);
      float reach = .35, step_ = .45;
      for (int i = 0; i < STEPS; i++) {
        if (gaze.w > .5) break;
        reach += step_;
        step_ *= 1.42;
        vec4 clip = project * vec4(place + ray * reach, 1.);
        vec2 uv = clip.xy / clip.w * .5 + .5;
        if (clip.w <= 0. || uv != clamp(uv, 0., 1.)) break;
        float there = texture2D(depthMap, uv).r;
        if (there >= 1.) continue;
        vec4 hit = project * vec4(placeAt(uv), 1.);
        float behind = clip.w - hit.w;
        if (behind > 0. && behind < .5 + step_ * 1.3) {
          // Close in on the surface, or each pixel hits another spot and a lamp breaks up into red grain.
          float near = reach - step_ / 1.42, past = reach;
          for (int j = 0; j < 5; j++) {
            float mid = .5 * (near + past);
            clip = project * vec4(place + ray * mid, 1.);
            vec2 spot = clip.xy / clip.w * .5 + .5;
            if (clip.w > (project * vec4(placeAt(spot), 1.)).w) { past = mid; uv = spot; } else near = mid;
          }
          vec2 edge = smoothstep(vec2(0.), vec2(.08), uv) * smoothstep(vec2(0.), vec2(.08), 1. - uv);
          seen = mix(seen, min(texture2D(tDiffuse, uv).rgb, vec3(.5)), edge.x * edge.y * (1. - smoothstep(30., 70., reach)));
          break;
        }
      }
      float glance = pow(1. - max(0., dot(-look, normal)), 3.2);
      float shine = level * wet * mix(.12 + .52 * glance, .24 + .66 * glance, pool) * (1. - smoothstep(110., 160., far));
      seen += streaks(place, look, max(.02, reflect(look, normal).y / length(look.xz)), slope + (vec2(noise(at * 9.), noise(at * 9. + 70.)) - .5) * .12) * (.7 + .3 * pool);
      // Wet ground is darker than dry ground before it shines.
      water = vec4(seen * shine, min(.93, shine * .8 + level * min(1., wet) * mix(.3, .42, pool)));
    }
  }
  gl_FragColor = vec4(mix(water.rgb + burn, mist, haze), 1. - (1. - water.a) * (1. - haze));
}`;

/** Turns the finished scene into a rainy one: grey sky, haze and wet ground that mirrors what is on screen. */
export class RainPass extends Pass {
  private readonly layer = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly quad = new FullScreenQuad(new ShaderMaterial({
    name: 'RainPass', toneMapped: false, depthTest: false, depthWrite: false, defines: { STEPS: 11 },
    uniforms: {
      tDiffuse: { value: null }, depthMap: { value: null }, unproject: { value: new Matrix4() }, project: { value: new Matrix4() },
      eye: { value: new Vector3() }, cloud: { value: new Color() }, origin: { value: new Vector3() }, wet: { value: 0 }, veil: { value: 0 }, time: { value: 0 },
      flash: { value: 0 }, lift: { value: 1 }, pixel: { value: .001 }, stand: { value: 0 }, gaze: { value: new Vector4() }, strike: { value: storm.toward }, bolt: { value: new Vector4() }, bolts: { value: null },
      lampAt: { value: Array.from({ length: LAMPS }, () => new Vector3()) }, lampTone: { value: Array.from({ length: LAMPS }, () => new Vector4()) },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: fragment,
  }));
  /** Lays the rain over the picture and leaves its alpha tags alone. */
  private readonly lay = new FullScreenQuad(new ShaderMaterial({
    name: 'RainLay', toneMapped: false, depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    uniforms: { layer: { value: this.layer.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D layer; varying vec2 vUv; void main() { gl_FragColor = texture2D(layer, vUv); }',
  }));

  private camera?: Camera;

  constructor() {
    super();
    this.enabled = false;
    // The scene depth belongs to the buffer of the picture, so this pass draws apart and never swaps.
    this.needsSwap = false;
  }

  get uniforms(): ShaderMaterial['uniforms'] {
    return (this.quad.material as ShaderMaterial).uniforms;
  }

  override setSize(width: number, height: number): void {
    this.layer.setSize(width, height);
  }

  /** @param rain how hard it rains here, 0 to 1. @param night 0 by day, 1 at night. @param heavy 1 in a downpour, which closes the view. @param stand metres of clear air in front of a high camera. */
  prepare(camera: Camera, rain: number, night: number, time: number, heavy = 0, stand = 0): void {
    const { rainWet, rainSky, flash } = feel(), u = this.uniforms;
    u['wet'].value = Math.min(1.6, rainWet * rain * (1 + .25 * heavy));
    u['veil'].value = Math.min(1.6 + heavy, rainSky * rain * (1 + 1.1 * heavy));
    u['flash'].value = flash * rain * storm.flash;
    this.enabled = u['wet'].value > .01 || u['veil'].value > .01 || u['flash'].value > .003;
    this.camera = camera;
    if (!this.enabled) return;
    u['bolts'].value ??= paintBolts();
    camera.updateWorldMatrix(true, false);
    u['project'].value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
    u['unproject'].value.copy(u['project'].value).invert();
    u['eye'].value.setFromMatrixPosition(camera.matrixWorld);
    u['stand'].value = stand;
    camera.getWorldDirection(gaze);
    u['gaze'].value.set(gaze.x, gaze.y, gaze.z, Number(camera instanceof OrthographicCamera));
    u['origin'].value.set(renderOrigin.x % WRAP, renderOrigin.z % WRAP, 0);
    u['cloud'].value.setRGB(.42, .47, .54).multiplyScalar(1 - .3 * heavy).lerp(NIGHT, night).multiplyScalar(1 + .9 * heavy * night);
    // The night picture is dark blue, so it takes far more light than the day to show its paint.
    u['lift'].value = .7 + 10 * night;
    u['pixel'].value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, this.layer.height));
    u['bolt'].value.set(storm.bearing, storm.tall, storm.seed, Math.min(1.5, flash) * storm.bolt);
    u['time'].value = time % 600;
  }

  override render(renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget): void {
    this.uniforms['tDiffuse'].value = readBuffer.texture;
    this.uniforms['depthMap'].value = readBuffer.depthTexture;
    this.mirrorLamps();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.layer);
    this.quad.render(renderer);
    renderer.setRenderTarget(readBuffer);
    this.lay.render(renderer);
    if (this.camera) drawOverRain(renderer, this.camera);
    renderer.autoClear = autoClear;
  }

  private mirrorLamps(): void {
    const at: Vector3[] = this.uniforms['lampAt'].value, tone: Vector4[] = this.uniforms['lampTone'].value, { count, centers, colors } = litLamps, last = LAMPS - 1;
    for (let i = 0; i < last; i++) {
      if (!centers || !colors || i >= count) {
        tone[i].w = 0;
        continue;
      }
      at[i].fromBufferAttribute(centers, i);
      tone[i].fromBufferAttribute(colors, i);
    }
    tone[last].set(1, .42, .12, 2.4 * nitroGlare(at[last]));
  }

  override dispose(): void {
    this.uniforms['bolts'].value?.dispose();
    this.layer.dispose();
    for (const quad of [this.quad, this.lay]) {
      quad.material.dispose();
      quad.dispose();
    }
  }
}

const NIGHT = new Color(.013, .025, .056), gaze = new Vector3();
