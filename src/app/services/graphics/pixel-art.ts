import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ORIGINAL, type PixelArtSettings } from './pixel-art-settings';
import { asphaltReduction, foliageReduction } from './pixel-surface';
import { pixelClock, pixelCoat } from './pixel-coat';
import { pixelPalette } from './pixel-palette';
import { PixelSwatches } from './pixel-swatches';
import { waterLight } from './pixel-water';
import { rimLight } from './drive-sky';
import { SPEED_BLUR_REACH, SPEED_BLUR_SAMPLES } from './post-shaders';
import { renderOrigin } from './render-origin';

export function pixelScale(width: number, height: number): number {
  return Math.max(2, Math.round(Math.max(width, height) / 960));
}

export class PixelArtPass {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType),
  });
  private readonly crop = new THREE.Vector4();
  private readonly grid = new THREE.Vector2();
  private readonly night = { value: 0 };
  private readonly bodyInk = { value: .74 };
  private readonly sceneInk = { value: .7 };
  private readonly swatches = new PixelSwatches();
  private readonly edge = new THREE.Vector3();
  private readonly sunStep = new THREE.Vector3();
  private readonly sunView = new THREE.Vector3();
  private readonly lens = { near: { value: 0 }, far: { value: 1 }, ortho: { value: true } };
  private readonly projInverse = new THREE.Matrix4();
  private readonly viewToWorld = new THREE.Matrix4();
  private readonly worldShift = new THREE.Vector2();
  private readonly graded = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  private readonly palette = new THREE.ShaderMaterial({
    uniforms: {
      frame: { value: this.target.texture },
      grid: { value: this.grid },
      night: this.night,
      ditherStrength: { value: 1 },
      bodyInk: this.bodyInk,
      sceneInk: this.sceneInk,
      depthMap: { value: this.target.depthTexture },
      cameraNear: this.lens.near,
      cameraFar: this.lens.far,
      ortho: this.lens.ortho,
      projInverse: { value: this.projInverse },
      viewToWorld: { value: this.viewToWorld },
      worldShift: { value: this.worldShift },
      sunLight: waterLight,
      sunStep: { value: this.sunStep },
      clock: pixelClock,
      edge: { value: this.edge },
      swatch: { value: this.swatches.colors },
      swatchLab: { value: this.swatches.lab },
    },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: pixelPalette,
  });
  private readonly colorQuad = new FullScreenQuad(this.palette);
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      frame: { value: this.graded.texture }, crop: { value: this.crop }, cells: { value: new THREE.Vector2(1, 1) },
      blur: { value: 0 }, blurCenter: { value: new THREE.Vector2(.5, .5) }, aspect: { value: 1 },
    },
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      uniform vec4 crop;
      varying vec2 texel;
      void main() {
        texel = uv * crop.xy + crop.zw;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      uniform vec4 crop;
      uniform vec2 cells;
      uniform float blur;
      uniform vec2 blurCenter;
      uniform float aspect;
      varying vec2 texel;
      void main() {
        vec4 color = texture2D(frame, texel);
        if (blur < .002) { gl_FragColor = color; return; }
        // Same radial blur as the regular pass, solved per art pixel so it smears in blocks.
        vec2 cell = floor(texel * cells);
        vec2 at = (cell + .5) / cells;
        vec2 dir = (at - crop.zw) / crop.xy - blurCenter;
        float edge = smoothstep(.08, .55, length(dir * vec2(aspect, 1.))) * blur;
        if (edge < .002) { gl_FragColor = color; return; }
        float jitter = fract(52.9829189 * fract(dot(cell, vec2(.06711056, .00583715))));
        vec2 stepAt = dir * crop.xy * edge * ${SPEED_BLUR_REACH} / float(${SPEED_BLUR_SAMPLES});
        vec3 acc = vec3(0.);
        for (int i = 0; i < ${SPEED_BLUR_SAMPLES}; i++) acc += texture2D(frame, at - stepAt * (float(i) + jitter)).rgb;
        gl_FragColor = vec4(acc / float(${SPEED_BLUR_SAMPLES}), color.a);
      }`,
  });
  private readonly quad = new FullScreenQuad(this.material);
  private readonly projection = new THREE.Matrix4();
  private readonly inverse = new THREE.Matrix4();
  private readonly transform = new THREE.Matrix4();
  private readonly anchor = new THREE.Vector3();

  /** Speed blur level (0…1) and its screen centre, shared with the regular post pass. */
  speedBlur(amount: number, center: THREE.Vector2): void {
    const u = this.material.uniforms;
    u['blur'].value = amount;
    u['blurCenter'].value.copy(center);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, night = 0, settings: PixelArtSettings = ORIGINAL): void {
    const { width, height } = renderer.domElement;
    if (!width || !height) return;
    const scale = pixelScale(width, height);
    const w = width / scale, h = height / scale;
    const target = this.target;
    target.setSize(Math.ceil(w) + 2, Math.ceil(h) + 2);
    this.graded.setSize(target.width, target.height);
    this.material.uniforms['cells'].value.set(target.width, target.height);
    this.material.uniforms['aspect'].value = width / height;
    this.projection.copy(camera.projectionMatrix);
    this.inverse.copy(camera.projectionMatrixInverse);
    this.night.value = THREE.MathUtils.clamp(night, 0, 1);
    this.grid.set(0, 0);
    this.bodyInk.value = .74;
    this.sceneInk.value = .72;
    this.swatches.update(this.night.value);
    const ortho = camera instanceof THREE.OrthographicCamera;
    camera.updateMatrixWorld();
    this.lens.ortho.value = ortho;
    this.lens.near.value = (camera as THREE.PerspectiveCamera).near;
    this.lens.far.value = (camera as THREE.PerspectiveCamera).far;
    this.edge.set(.5, .035, .0003);
    this.worldShift.set(renderOrigin.x, renderOrigin.z);
    const sun = this.sunView.set(rimLight.x, rimLight.y, rimLight.z).transformDirection(camera.matrixWorldInverse);
    const reach = Math.hypot(sun.x, sun.y);
    const axis = (v: number) => reach > .05 && Math.abs(v) > .38 * reach ? Math.sign(v) : 0;
    this.sunStep.set(axis(sun.x), axis(sun.y), rimLight.w);
    let dx = 0, dy = 0;
    if (ortho) {
      const pixelsPerMeter = w * this.projection.elements[0] * .5;
      this.bodyInk.value = .28 + .46 * THREE.MathUtils.smoothstep(pixelsPerMeter, 6.5, 15);
      this.sceneInk.value = .45 + .3 * THREE.MathUtils.smoothstep(pixelsPerMeter, 5, 14);
      this.edge.set(Math.max(.6, 3 / pixelsPerMeter), 0, 0);
      const p = this.anchor.set(-renderOrigin.x, 0, -renderOrigin.z).project(camera);
      const x = (p.x + 1) * w / 2, y = (p.y + 1) * h / 2;
      // Keep the pattern attached to the snapped world grid during isometric pans.
      this.grid.set(Math.round(x) % 4, Math.round(y) % 4);
      dx = Math.round(x) - x;
      dy = Math.round(y) - y;
    }

    // One guard pixel on each side lets the final blit undo the camera snap.
    this.crop.set(w / target.width, h / target.height, (1 + dx) / target.width, (1 + dy) / target.height);
    this.transform.makeScale(this.crop.x, this.crop.y, 1)
      .setPosition(this.crop.x + 2 * this.crop.z - 1, this.crop.y + 2 * this.crop.w - 1, 0);
    const previous = renderer.getRenderTarget();
    const previousCoat = pixelCoat.value;
    const previousAsphalt = asphaltReduction.value;
    const previousFoliage = foliageReduction.value;
    this.palette.uniforms['ditherStrength'].value = settings.general / 100;
    try {
      camera.projectionMatrix.premultiply(this.transform);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      this.projInverse.copy(camera.projectionMatrixInverse);
      this.viewToWorld.copy(camera.matrixWorld);
      renderer.setRenderTarget(target);
      pixelCoat.value = true;
      asphaltReduction.value = 1 - settings.asphalt / 100;
      foliageReduction.value = 1 - settings.foliage / 100;
      renderer.render(scene, camera);
      renderer.setRenderTarget(this.graded);
      this.colorQuad.render(renderer);
    } finally {
      pixelCoat.value = previousCoat;
      asphaltReduction.value = previousAsphalt;
      foliageReduction.value = previousFoliage;
      camera.projectionMatrix.copy(this.projection);
      camera.projectionMatrixInverse.copy(this.inverse);
      renderer.setRenderTarget(previous);
    }
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.graded.dispose();
    this.palette.dispose();
    this.colorQuad.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
