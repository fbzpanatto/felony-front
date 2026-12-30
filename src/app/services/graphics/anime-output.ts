import { Camera, OrthographicCamera, PerspectiveCamera, ShaderMaterial, WebGLRenderTarget } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { sceneInk } from './anime-light';
import { panelTag } from './pixel-coat';

const fragment = `
uniform sampler2D tDiffuse;
uniform sampler2D depthMap;
uniform float night;
uniform float lowSun;
uniform float cameraNear;
uniform float cameraFar;
uniform bool ortho;
uniform float seatMark, rainMark;
varying vec2 vUv;
#include <packing>
#include <tonemapping_pars_fragment>

float distanceAt(float d) {
  return -(ortho ? orthographicDepthToViewZ(d, cameraNear, cameraFar)
                 : perspectiveDepthToViewZ(d, cameraNear, cameraFar));
}

float tone(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

float steps(float y, float count) {
  float x = y * count;
  float aa = clamp(.45 * fwidth(x), .055, .43);
  return (floor(x) + smoothstep(.5 - aa, .5 + aa, fract(x))) / count;
}

vec3 skyPaint(vec3 rgb, float y, float band) {
  float blue = smoothstep(.015, .24, rgb.b - rgb.r);
  float cloud = smoothstep(.7, .84, y) * (1. - blue) * (1. - rainMark);
  vec3 sky = mix(rgb, vec3(y), -.22);
  sky += blue * vec3(-.24, .07, .098) * (1. - y);
  sky += vec3(1., .98, .92) * (band - y) * .38;
  vec3 cotton = mix(vec3(.73, .81, .91), vec3(1., .955, .842), smoothstep(.815, .838, y));
  sky = mix(sky, cotton, cloud * .76 * (1. - smoothstep(.08, .25, rgb.r - rgb.b)));
  return mix(sky, rgb * vec3(.8, .89, 1.14), night);
}

vec3 celPaint(vec3 rgb, float y, float band, float car) {
  float lit = mix(smoothstep(.32, .77, y), smoothstep(.4, .58, y), .39);
  float green = smoothstep(.025, .21, rgb.g - max(rgb.r, rgb.b));
  float light = smoothstep(.46, .65, y);
  vec3 hue = rgb - y;
  float contrast = smoothstep(.04, .25, y);
  vec3 color = vec3(mix(y, band, mix(.5, .72, car) * contrast)) + hue * (1.14 + .1 * car);
  vec3 shade = mix(vec3(.018, .043, .097), vec3(.059, .036, .109), lowSun) * (1. - lit);
  vec3 sun = mix(vec3(.084, .045, -.027), vec3(.158, .053, -.063), lowSun) * lit;
  float bounce = smoothstep(.06, .33, y) * (1. - lit);
  shade += vec3(.037, .018, .004) * bounce * lowSun;
  color += (color - .36) * .065 * contrast;
  color += (shade + sun) * (1. - .59 * car) * (1. - .81 * smoothstep(.78, .99, y));
  color += green * mix(vec3(-.012, .035, .014), vec3(.089, .064, -.05), light) * (1. - car);
  vec3 midnight = rgb * vec3(.91, .98, 1.11) + .33 * (band - y);
  midnight += vec3(.009, .017, .042) * (1. - lit);
  return mix(color, midnight, night);
}

void main() {
  vec2 dx = vec2(1. / float(textureSize(tDiffuse, 0).x), 0.);
  vec2 dy = vec2(0., 1. / float(textureSize(tDiffuse, 0).y));
  vec4 source = texture2D(tDiffuse, vUv);
  vec3 rgb = sRGBTransferOETF(vec4(ACESFilmicToneMapping(max(source.rgb, 0.)), 1.)).rgb;
  float y = tone(rgb);
  float depth = texture2D(depthMap, vUv).r;
  // Each panel tag reserves its lower half for the traffic reflection fade.
  float glass = step(${panelTag * 1.5}., source.a);
  float car = clamp((source.a - glass * ${panelTag}. - ${panelTag / 2}.) / ${panelTag / 2}.,0.,1.);
  glass *= car;
  float band = steps(y, mix(9., 7., car));
  // Mirrors carry a picture this pass has already painted.
  if (source.a < 0.) {
    gl_FragColor = vec4(clamp(source.rgb, 0., 1.), 1. + seatMark);
    return;
  }
  if (depth >= 1.) {
    // Lightning keeps its own white: the night paint would turn it blue.
    float bolt = rainMark * smoothstep(.55, 1.7, source.g);
    gl_FragColor = vec4(clamp(mix(skyPaint(rgb, y, band), rgb, bolt), 0., 1.), 1.);
    return;
  }

  vec4 left = texture2D(tDiffuse, vUv - dx);
  vec4 right = texture2D(tDiffuse, vUv + dx);
  vec4 up = texture2D(tDiffuse, vUv + dy);
  vec4 down = texture2D(tDiffuse, vUv - dy);
  float center = distanceAt(depth);
  float l = distanceAt(texture2D(depthMap, vUv - dx).r);
  float r = distanceAt(texture2D(depthMap, vUv + dx).r);
  float u = distanceAt(texture2D(depthMap, vUv + dy).r);
  float d = distanceAt(texture2D(depthMap, vUv - dy).r);
  float span = max(l + r, u + d) - 2. * center;
  float limit = ortho ? .38 : max(.035, .018 * center);
  float outline = smoothstep(limit, 3. * limit, span);
  float tag = min(min(left.a, right.a), min(up.a, down.a));
  float seam = car * step(tag + ${panelTag / 2}., source.a);
  float change = tone(max(max(left.rgb, right.rgb), max(up.rgb, down.rgb)) - source.rgb);
  float detail = smoothstep(.095, .33, change / (.35 + tone(source.rgb)));
  float strength = ortho ? .68 : 1. - .70 * smoothstep(24., 118., center);
  float pen = mix(.32, .14, smoothstep(35., 110., center) * (1. - car));
  float ink = max(outline * (.78 + .13 * car), detail * (pen + .07 * car - .19 * glass)) * strength;
  ink = max(ink, seam * (.91 - .26 * smoothstep(28., 90., center)));
  float lamp = smoothstep(.84, 2.4, max(max(source.r, source.g), source.b));
  vec3 color = celPaint(rgb, y, band, car);
  vec3 stroke = mix(vec3(.021, .038, .093), vec3(.011, .018, .049), car);
  // Tyre smoke eats the tag of what it hides: 1 for the scene, never under ${panelTag / 2} for a clear car.
  float seen = source.a > 1.02 ? smoothstep(2.2, ${panelTag / 2}., source.a) : min(1., source.a * source.a);
  color = mix(color, min(color, stroke), ink * (1. - lamp) * seen);
  color = mix(color, rgb, lamp * .68);
  gl_FragColor = vec4(clamp(color, 0., 1.), 1. + seatMark * step(.5, car) * step(center, 4.5));
}
`;

/** At 1 the car you sit in leaves this pass with alpha 2, so the speed effects can spare it. */
export const seatMark = { value: 0 };
/** 1 under rain clouds, where no bright patch of sky is a sunlit cloud. */
export const rainMark = { value: 0 };

export class AnimeOutput extends ShaderPass {
  constructor() {
    super(new ShaderMaterial({
      name: 'AnimeOutput',
      toneMapped: false, depthTest: false, depthWrite: false,
      uniforms: {
        tDiffuse: { value: null }, depthMap: { value: null }, night: { value: 0 },
        cameraNear: { value: 0 }, cameraFar: { value: 1 }, ortho: { value: false },
        toneMappingExposure: { value: 1 }, seatMark, rainMark, lowSun: sceneInk.inkLowSun,
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: fragment,
    }));
    this.enabled = false;
  }

  prepare(camera: Camera, source: WebGLRenderTarget, night: number, exposure: number): void {
    const lens = camera as PerspectiveCamera | OrthographicCamera;
    this.uniforms['cameraNear'].value = lens.near;
    this.uniforms['cameraFar'].value = lens.far;
    this.uniforms['ortho'].value = camera instanceof OrthographicCamera;
    this.uniforms['depthMap'].value = source.depthTexture;
    this.uniforms['night'].value = night;
    this.uniforms['toneMappingExposure'].value = exposure;
  }
}
