import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { pixelCoat } from './pixel-coat';
import { pixelPalette } from './pixel-palette';
import { SPEED_BLUR_REACH, SPEED_BLUR_SAMPLES } from './post-shaders';
import { renderOrigin } from './render-origin';

export function pixelScale(width: number, height: number): number {
  return Math.max(2, Math.round(Math.max(width, height) / 640));
}

export class PixelArtPass {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  private readonly crop = new THREE.Vector4();
  private readonly grid = new THREE.Vector2();
  private readonly night = { value: 0 };
  private readonly bodyInk = { value: .74 };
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
      bodyInk: this.bodyInk,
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

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, night = 0): void {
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
    let dx = 0, dy = 0;
    if (camera instanceof THREE.OrthographicCamera) {
      const pixelsPerMeter = w * this.projection.elements[0] * .5;
      this.bodyInk.value = .28 + .46 * THREE.MathUtils.smoothstep(pixelsPerMeter, 6.5, 15);
      camera.updateMatrixWorld();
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
    try {
      camera.projectionMatrix.premultiply(this.transform);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.setRenderTarget(target);
      pixelCoat.value = true;
      renderer.render(scene, camera);
      renderer.setRenderTarget(this.graded);
      this.colorQuad.render(renderer);
    } finally {
      pixelCoat.value = previousCoat;
      camera.projectionMatrix.copy(this.projection);
      camera.projectionMatrixInverse.copy(this.inverse);
      renderer.setRenderTarget(previous);
    }
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.dispose();
    this.graded.dispose();
    this.palette.dispose();
    this.colorQuad.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
