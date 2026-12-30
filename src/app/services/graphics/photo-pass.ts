import { HalfFloatType, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { PhotoLook } from './photo-look';

/** Widest blur, as a share of the screen height. */
const WIDEST = 0.02;
/** Metres around the focus that stay sharp: a whole car, or just the thing the player picked. */
const CAR_DEPTH = 2, SPOT_DEPTH = 0.3;

const screen = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Blurs what is out of focus like a lens does. After the gather of Dennis Gustafsson's "Bokeh depth of field in a single pass". */
const lens = `
#include <packing>
uniform sampler2D tDiffuse, depthMap;
uniform float near, far, focus, keep, strength, step_, aspect;
uniform vec2 spot;
varying vec2 vUv;

float away(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(depthMap, uv).r, near, far); }
/** Size of the blur at a distance, 0 to 1. */
float soft(float d, float sharp) { return strength * clamp((abs(d - sharp) - keep) / d, 0., 1.); }

void main() {
  float sharp = spot.x < 0. ? focus : away(spot);
  float here = away(vUv), mine = soft(here, sharp);
  vec4 source = texture2D(tDiffuse, vUv), sum = vec4(source.rgb, 1.);
  float radius = 1., angle = 0.;
  for (int i = 0; i < 140; i++) {
    radius += step_ / radius;
    if (radius > 20.) break;
    angle += 2.39996;
    float reach = radius / 20.;
    vec2 uv = vUv + vec2(cos(angle) / aspect, sin(angle)) * reach * ${WIDEST};
    float there = away(uv), size = soft(there, sharp);
    // What lies behind never spills over something sharp in front of it.
    if (there > here) size = min(size, 2. * mine);
    float share = smoothstep(reach - .05, reach + .05, size);
    vec3 color = texture2D(tDiffuse, uv).rgb;
    // Lamps grow into discs of light instead of fading into grey.
    float lamp = 1. + 5. * share * smoothstep(.82, 1.05, max(color.r, max(color.g, color.b)));
    sum += vec4(mix(sum.rgb / sum.a, color, share), 1.) * lamp;
  }
  gl_FragColor = vec4(sum.rgb / sum.a, source.a);
}`;

const finish = `
uniform sampler2D tDiffuse;
uniform float light, contrast, color, heat, edges, aspect;
varying vec2 vUv;
void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  vec3 c = pow(clamp(source.rgb, 0., 1.), vec3(2.2));
  c *= exp2(1.6 * light) * vec3(1. + .35 * heat, 1. + .06 * heat, 1. - .35 * heat);
  // Bright parts bend towards white instead of being cut flat.
  c = min(c, c / (.6 + .4 * max(1., max(c.r, max(c.g, c.b)))));
  c = pow(c, vec3(1. / 2.2));
  c = mix(c, contrast > 0. ? c * c * (3. - 2. * c) : vec3(.5), abs(contrast) * (contrast > 0. ? .9 : .6));
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1. + color);
  vec2 side = (vUv - .5) * vec2(mix(1., aspect, .35), 1.);
  c *= 1. - .85 * edges * smoothstep(.3, .85, length(side));
  gl_FragColor = vec4(clamp(c, 0., 1.), source.a);
}`;

/** Needs the depth of the scene, so it must run before any pass that draws over that buffer. */
class LensPass extends Pass {
  private readonly blur = new FullScreenQuad(new ShaderMaterial({
    name: 'PhotoLens', toneMapped: false, depthTest: false, depthWrite: false, vertexShader: screen, fragmentShader: lens,
    uniforms: {
      tDiffuse: { value: null }, depthMap: { value: null }, near: { value: 1 }, far: { value: 100 }, focus: { value: 5 }, keep: { value: 0 },
      strength: { value: 0 }, step_: { value: 1.5 }, aspect: { value: 1 }, spot: { value: new Vector2(-1, -1) },
    },
  }));
  /** The depth hangs on one of the two buffers of the composer, and a buffer cannot be read and drawn at once. */
  private readonly layer = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly copy = new FullScreenQuad(new ShaderMaterial({
    name: 'PhotoCopy', toneMapped: false, depthTest: false, depthWrite: false, vertexShader: screen,
    fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }',
    uniforms: { tDiffuse: { value: this.layer.texture } },
  }));

  get uniforms(): ShaderMaterial['uniforms'] { return (this.blur.material as ShaderMaterial).uniforms; }

  override setSize(width: number, height: number): void { this.layer.setSize(width, height); }

  override render(renderer: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    this.uniforms['tDiffuse'].value = read.texture;
    renderer.setRenderTarget(this.layer);
    this.blur.render(renderer);
    renderer.setRenderTarget(write);
    this.copy.render(renderer);
  }

  override dispose(): void {
    this.layer.dispose();
    for (const quad of [this.blur, this.copy]) {
      (quad.material as ShaderMaterial).dispose();
      quad.dispose();
    }
  }
}

const middle = new Vector3();

/** What the photo mode does to the picture. Both passes rest outside of it. */
export class PhotoPass {
  readonly lens = new LensPass();
  readonly finish = new ShaderPass({
    name: 'PhotoFinish', vertexShader: screen, fragmentShader: finish,
    uniforms: { tDiffuse: { value: null }, light: { value: 0 }, contrast: { value: 0 }, color: { value: 0 }, heat: { value: 0 }, edges: { value: 0 }, aspect: { value: 1 } },
  });

  constructor() { this.rest(); }

  get on(): boolean { return this.finish.enabled; }

  rest(): void { this.lens.enabled = this.finish.enabled = false; }

  /**
   * @param car its centre in the space of the camera's scene.
   * @param spot the point of the screen in focus, 0 to 1 from the lower left corner, or null for the car.
   * @param quick fewer samples, while the camera moves.
   */
  set(look: PhotoLook, camera: PerspectiveCamera, car: Vector3, spot: Vector2 | null, quick: boolean): void {
    this.lens.enabled = look.blur > 0;
    this.finish.enabled = true;
    const { near, far, aspect } = camera, l = this.lens.uniforms, f = this.finish.uniforms;
    Object.entries({
      near, far, aspect, focus: Math.max(1, -middle.copy(car).applyMatrix4(camera.matrixWorldInverse).z),
      keep: spot ? SPOT_DEPTH : CAR_DEPTH, strength: look.blur / 100, step_: quick ? 5 : 1.5,
    }).forEach(([key, value]) => l[key].value = value);
    if (spot) l['spot'].value.copy(spot);
    else l['spot'].value.set(-1, -1);
    for (const key of ['light', 'contrast', 'color', 'heat', 'edges'] as const) f[key].value = look[key] / 100;
    f['aspect'].value = aspect;
  }

  dispose(): void {
    this.lens.dispose();
    this.finish.dispose();
  }
}
