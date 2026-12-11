import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSRPass } from 'three/examples/jsm/postprocessing/SSRPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { QualityLevel } from '../models/types';
import { perfBegin, perfEnd } from '../models/perf-probe';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const BLOOM = { threshold: 1.9, radius: 0.25, strength: { low: 0, medium: 0.08, high: 0.12 } } as const;
/** Fração da força de bloom mantida de dia; o resto só aparece com a noite. */
const BLOOM_DAY_FACTOR = 0.25;
const BLOOM_TEXEL_READ = 'vec4 texel = texture2D( tDiffuse, vUv );';

/** One NaN pixel (a zero-length normal is enough) reaching the blur turns the whole frame black. */
export function guardBloomInput(pass: UnrealBloomPass): void {
  const material = pass.materialHighPassFilter;
  material.fragmentShader = material.fragmentShader.replace(
    BLOOM_TEXEL_READ,
    `${BLOOM_TEXEL_READ}\n\t\t\tif ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 );`,
  );
}

const SPEED_BLUR_ENABLED = false;
const SPEED_BLUR_SAMPLES = 8;
const SPEED_BLUR_RISE = 1.5;
const SPEED_BLUR_FALL = 2.5;

const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    center: { value: new THREE.Vector2(0.5, 0.5) },
    aspect: { value: 1 },
    amount: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 center;
    uniform float aspect;
    uniform float amount;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 dir = vUv - center;
      float edge = smoothstep(0.22, 0.62, length(dir * vec2(aspect, 1.0))) * amount;
      if (edge < 0.002) { gl_FragColor = texel; return; }
      vec2 stepUv = dir * edge * 0.045 / float(${SPEED_BLUR_SAMPLES});
      vec3 acc = texel.rgb;
      for (int i = 1; i < ${SPEED_BLUR_SAMPLES}; i++) acc += texture2D(tDiffuse, vUv - stepUv * float(i)).rgb;
      gl_FragColor = vec4(acc / float(${SPEED_BLUR_SAMPLES}), texel.a);
    }
  `
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    contrast: { value: 0 },
    saturation: { value: 0 },
    grain: { value: 0 },
    warmth: { value: 0 },
    seed: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform float grain;
    uniform float warmth;
    uniform float seed;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.0 + saturation);
      c *= vec3(1.0 + warmth, 1.0 + warmth * 0.35, 1.0 - warmth);
      float n = fract(sin(dot(vUv * 1000.0 + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c += n * grain * (1.0 - l * 0.6);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), texel.a);
    }
  `
};

export interface PostFx {
  bloom: number;
  contrast: number;
  saturation: number;
  grain: number;
}

@Injectable({ providedIn: 'root' })
export class PostProcessingService {
  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private bloomPass!: UnrealBloomPass;
  private smaaPass!: SMAAPass;
  private ssrPass: SSRPass | null = null;
  private speedBlurPass!: ShaderPass;
  private speedBlur = 0;
  private gradePass!: ShaderPass;
  public readonly fx: PostFx = { bloom: 1, contrast: 0, saturation: 0, grain: 0 };
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.Camera;
  private tier: QualityLevel = 'medium';
  private night = 0;
  private active = false;
  private readonly _size = new THREE.Vector2();

  get enabled(): boolean {
    return this.active;
  }

  init(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getSize(this._size);
    const pixelRatio = renderer.getPixelRatio();
    const bufW = size.x * pixelRatio;
    const bufH = size.y * pixelRatio;

    const target = new THREE.WebGLRenderTarget(bufW, bufH, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(bufW, bufH, THREE.UnsignedInt248Type),
    });

    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(size.x, size.y);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.profilePass(this.renderPass, 'post.scene');

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.15, 0.4, BLOOM.threshold);
    guardBloomInput(this.bloomPass);
    this.composer.addPass(this.bloomPass);

    this.speedBlurPass = new ShaderPass(SpeedBlurShader);
    this.composer.addPass(this.speedBlurPass);
    this.profilePass(this.speedBlurPass, 'post.speedBlur');

    this.composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.smaaPass = new SMAAPass();
    this.composer.addPass(this.smaaPass);

    this.active = true;
    this.setCamera(camera);
    this.setQuality(this.tier);
  }

  setCamera(camera: THREE.Camera): void {
    if (!this.active) return;
    this.camera = camera;
    this.renderPass.camera = camera;
    if (this.ssrPass) this.ssrPass.camera = camera;
    this.applyTier();
  }

  setQuality(tier: QualityLevel): void {
    this.tier = tier;
    if (!this.active) return;
    this.applyTier();
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (!this.active) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width / 2, height / 2);
    this.ssrPass?.setSize(width, height);
    this.smaaPass.setSize(width, height);
  }

  render(delta: number): void {
    if (!this.active || !this.hasActivePasses()) {
      const start = perfBegin();
      this.renderer.render(this.scene, this.camera);
      perfEnd('post.scene', start);
      return;
    }
    this.gradePass.uniforms['seed'].value = (this.gradePass.uniforms['seed'].value + 1) % 997;
    this.composer.render(delta);
  }

  /** Blur radial nas bordas: sobe devagar e cai rápido, para toques curtos no nitro não piscarem. */
  setSpeedBlur(target: number, dt: number, centerX: number, centerY: number): void {
    if (!this.active) return;
    const rate = target > this.speedBlur ? SPEED_BLUR_RISE : SPEED_BLUR_FALL;
    this.speedBlur += Math.sign(target - this.speedBlur) * Math.min(Math.abs(target - this.speedBlur), rate * dt);
    const on = SPEED_BLUR_ENABLED && this.tier !== 'low' && this.speedBlur > 0.01;
    this.speedBlurPass.enabled = on;
    if (!on) return;
    const u = this.speedBlurPass.uniforms;
    u['amount'].value = this.speedBlur;
    u['center'].value.set(centerX, centerY);
    u['aspect'].value = this.renderer.domElement.width / Math.max(1, this.renderer.domElement.height);
  }

  /** Noite (0…1) escala o bloom: quase apagado de dia, cheio à noite. */
  setNight(night: number): void {
    this.night = night;
    if (this.bloomPass) this.bloomPass.strength = this.bloomStrength();
  }

  private bloomStrength(): number {
    return BLOOM.strength[this.tier] * this.fx.bloom * (BLOOM_DAY_FACTOR + (1 - BLOOM_DAY_FACTOR) * this.night);
  }

  private hasActivePasses(): boolean {
    return this.bloomPass.enabled
      || this.smaaPass.enabled
      || (this.ssrPass?.enabled ?? false)
      || this.speedBlurPass.enabled
      || this.gradePass.enabled;
  }

  private applyTier(): void {
    this.renderPass.enabled = true;

    this.bloomPass.enabled = this.tier !== 'low';
    this.bloomPass.strength = this.bloomStrength();
    this.bloomPass.threshold = BLOOM.threshold;
    this.bloomPass.radius = BLOOM.radius;

    this.smaaPass.enabled = this.tier !== 'low';
    this.speedBlurPass.enabled = false;
    const grade = this.gradePass.uniforms;
    grade['contrast'].value = this.fx.contrast;
    grade['saturation'].value = this.fx.saturation;
    grade['grain'].value = this.fx.grain;
    grade['warmth'].value = 0;
    this.gradePass.enabled = grade['contrast'].value !== 0 || grade['saturation'].value !== 0 || this.fx.grain !== 0 || grade['warmth'].value !== 0;

    const wantSsr = false;
    if (wantSsr && !this.ssrPass) this.createSsr();
    if (this.ssrPass) this.ssrPass.enabled = wantSsr;
  }

  private profilePass(pass: Pass, name: string): void {
    const original = pass.render.bind(pass);
    pass.render = (
      renderer: THREE.WebGLRenderer,
      writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget,
      deltaTime: number,
      maskActive: boolean
    ): void => {
      const t0 = perfBegin();
      try {
        original(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        perfEnd(name, t0);
      }
    };
  }

  private createSsr(): void {
    const size = this.renderer.getSize(this._size);
    this.ssrPass = new SSRPass({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width: size.x,
      height: size.y,
      groundReflector: null,
      selects: null,
      isPerspectiveCamera: true,
    });
    this.ssrPass.thickness = 0.3;
    this.ssrPass.maxDistance = 12;
    this.ssrPass.opacity = 0.15;
    this.composer.insertPass(this.ssrPass, 1);
  }

  dispose(): void {
    if (!this.active) return;
    this.bloomPass?.dispose();
    this.smaaPass?.dispose();
    this.ssrPass?.dispose();
    this.speedBlurPass?.dispose();
    this.gradePass?.dispose();
    this.composer.dispose();
    this.active = false;
  }
}
