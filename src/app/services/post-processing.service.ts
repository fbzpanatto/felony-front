import { camposAnime, camposWeight } from './graphics/campos-anime';
import { cappedPixelRatio } from './graphics/render-scale';
import { ORIGINAL } from './graphics/pixel-art-settings';
import { PixelArtPass } from './graphics/pixel-art';
import { computed, Injectable, signal } from '@angular/core';
import { AnimeOutput } from './graphics/anime-output';
import { HeadlightPass, headlights } from './graphics/headlight-pass';
import { animeCoat } from './graphics/anime-coat';
import { setCharacterStyle } from './graphics/anime-character';
import { sceneDepth } from './graphics/ground-light';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSRPass } from 'three/examples/jsm/postprocessing/SSRPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { sceneOutput } from './graphics/scene-color';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { QualityLevel } from '../models/types';
import { perfBegin, perfEnd } from '../models/perf-probe';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { GradeShader, SpeedBlurShader } from './graphics/post-shaders';
import { holdBack } from './graphics/over-rain';
import { RainPass } from './graphics/rain-pass';
import { PhotoPass } from './graphics/photo-pass';
import { SpeedScreen } from './graphics/speed-screen';
import { loadingFrame } from './game/loading-frame';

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

const SPEED_BLUR_RISE = 1.5;
const SPEED_BLUR_FALL = 2.5;

export interface PostFx {
  bloom: number;
  contrast: number;
  saturation: number;
  grain: number;
}

@Injectable({ providedIn: 'root' })
export class PostProcessingService {
  readonly visualStyle = signal<'natural' | 'pixel' | 'anime'>('anime');
  readonly pixelArt = Object.assign(computed(() => this.visualStyle() === 'pixel'), {
    set: (enabled: boolean) => this.visualStyle.set(enabled ? 'pixel' : 'natural'),
  });
  readonly pixelSettings = signal(ORIGINAL);
  private pixels?: PixelArtPass;
  private regularRatio?: number;
  private regularFiltering = '';
  private composer!: EffectComposer;
  private renderPass!: RenderPass;
  private headlightPass!: HeadlightPass;
  private bloomPass!: UnrealBloomPass;
  private smaaPass!: SMAAPass;
  private ssrPass: SSRPass | null = null;
  private speedBlurPass!: ShaderPass;
  private speedBlur = 0;
  readonly rainPass = new RainPass();
  readonly speedScreen = new SpeedScreen();
  readonly photo = new PhotoPass();
  private outputPass?: ReturnType<typeof sceneOutput>;
  private animePass!: AnimeOutput;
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

  get lowTier(): boolean {
    return this.tier === 'low';
  }

  get aspect(): number {
    const { width, height } = this.renderer.domElement;
    return width / Math.max(1, height);
  }

  async precompile(root: THREE.Object3D, camera: THREE.Camera): Promise<void> {
    if (!this.renderer) return;
    const previous = this.renderer.getRenderTarget();
    const anime = this.active && this.visualStyle() === 'anime';
    setCharacterStyle(this.scene, anime);
    const offscreen = anime || (this.active && (this.pixelArt() || this.hasActivePasses()));
    try {
      const programs = this.renderer.info.programs;
      const first = programs?.length ?? 0;
      let ready: Promise<THREE.Object3D>;
      try {
        // The output color space and tone mapping are part of the program key.
        this.renderer.setRenderTarget(offscreen ? this.composer.readBuffer : null);
        ready = this.renderer.compileAsync(root, camera, this.scene);
      } finally {
        this.renderer.setRenderTarget(previous);
      }
      const added = programs?.slice(first) ?? [];
      // Never freed: a town whose last tile unloads would build its shaders again on every return.
      for (const program of added) program.usedTimes++;
      await ready;
      // Three defers uniform and attribute lookups until the first draw.
      let start = performance.now();
      for (const program of added) {
        if (!program.program) continue;
        program.getUniforms();
        program.getAttributes();
        if (performance.now() - start < 10) continue;
        await loadingFrame();
        start = performance.now();
      }
    } catch (error) {
      console.warn('[PostProcessing] Shader precompile failed', error);
    }
  }

  init(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getSize(this._size);
    const pixelRatio = renderer.getPixelRatio();
    const bufW = Math.floor(size.x * pixelRatio);
    const bufH = Math.floor(size.y * pixelRatio);

    const target = new THREE.WebGLRenderTarget(bufW, bufH, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: true,
      depthTexture: sceneDepth(bufW, bufH),
    });

    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(1);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.profilePass(this.renderPass, 'post.scene');
    this.headlightPass = new HeadlightPass();
    this.composer.addPass(this.headlightPass);
    this.composer.addPass(this.rainPass);
    this.profilePass(this.rainPass, 'post.rain');

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(bufW / 2, bufH / 2), 0.15, 0.4, BLOOM.threshold);
    guardBloomInput(this.bloomPass);
    const { renderTargetBright, renderTargetsHorizontal, renderTargetsVertical } = this.bloomPass;
    for (const target of [renderTargetBright, ...renderTargetsHorizontal, ...renderTargetsVertical]) {
      target.depthBuffer = false;
    }
    // Anime stores material and distance tags in HDR alpha. Only add bloom to RGB.
    const blend = this.bloomPass.blendMaterial;
    blend.blendSrc = blend.blendDst = THREE.OneFactor;
    blend.blendSrcAlpha = THREE.ZeroFactor;
    blend.blendDstAlpha = THREE.OneFactor;
    this.composer.addPass(this.bloomPass);
    this.bloomPass.setSize(bufW / 2, bufH / 2);

    // Read the scene depth before speed blur swaps the composer's buffers.
    this.animePass = new AnimeOutput();
    this.composer.addPass(this.animePass);
    this.composer.addPass(this.photo.lens);

    this.speedBlurPass = new ShaderPass(SpeedBlurShader);
    this.composer.addPass(this.speedBlurPass);
    this.profilePass(this.speedBlurPass, 'post.speedBlur');

    this.composer.addPass(this.speedScreen);
    this.profilePass(this.speedScreen, 'post.speedScreen');

    this.outputPass = sceneOutput();
    this.composer.addPass(this.outputPass);
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(this.photo.finish);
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
    const bufW = Math.floor(width * pixelRatio);
    const bufH = Math.floor(height * pixelRatio);
    this.composer.setSize(bufW, bufH);
    this.bloomPass.setSize(bufW / 2, bufH / 2);
    if (this.regularRatio !== undefined) this.sizePixelOutput(width, height, pixelRatio);
  }

  private sizePixelOutput(width: number, height: number, regularRatio: number): void {
    this.regularRatio = regularRatio;
    const ratio = cappedPixelRatio(width, height, 1);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setDrawingBufferSize(width, height, ratio);
  }

  private restoreOutput(): void {
    if (this.regularRatio === undefined) return;
    this.renderer.domElement.style.imageRendering = this.regularFiltering;
    if (this.renderer.getPixelRatio() !== this.regularRatio) this.renderer.setPixelRatio(this.regularRatio);
    this.regularRatio = undefined;
  }

  /** `after` runs once the picture is done, with the materials still in the same style. */
  render(delta: number, after?: () => void): void {
    setCharacterStyle(this.scene, this.active && this.visualStyle() === 'anime');
    headlights.ready = false;
    if (this.active && this.pixelArt()) {
      if (this.regularRatio === undefined) {
        const size = this.renderer.getSize(this._size);
        this.regularFiltering = this.renderer.domElement.style.imageRendering;
        this.renderer.domElement.style.imageRendering = 'pixelated';
        this.sizePixelOutput(size.x, size.y, this.renderer.getPixelRatio());
      }
      const start = perfBegin();
      const pixels = this.pixels ??= new PixelArtPass();
      pixels.speedBlur(this.speedBlurLevel(), this.speedBlurPass.uniforms['center'].value);
      pixels.render(this.renderer, this.scene, this.camera, this.night, this.pixelSettings());
      after?.();
      perfEnd('post.scene', start);
      return;
    }
    if (this.regularRatio !== undefined) this.restoreOutput();
    const anime = this.visualStyle() === 'anime';
    if (!this.active || (!anime && !this.hasActivePasses())) {
      const start = perfBegin();
      this.renderer.render(this.scene, this.camera);
      after?.();
      perfEnd('post.scene', start);
      return;
    }
    this.headlightPass.prepare(this.scene, this.camera);
    if (this.rainPass.enabled) holdBack(this.scene);
    if (this.photo.on) this.speedScreen.still();
    this.photo.lens.uniforms['depthMap'].value = this.composer.readBuffer.depthTexture;
    this.gradePass.uniforms['seed'].value = (this.gradePass.uniforms['seed'].value + 1) % 997;
    if (!anime) {
      this.composer.render(delta);
      after?.();
      return;
    }
    this.animePass.prepare(this.camera, this.composer.readBuffer, this.night, this.renderer.toneMappingExposure);
    this.animePass.enabled = true;
    this.outputPass!.enabled = false;
    camposAnime.value = camposWeight(this.scene, this.camera);
    animeCoat.value = true;
    const blend = this.bloomPass.blendMaterial;
    const previous = blend.blending;
    blend.blending = THREE.CustomBlending;
    try {
      this.composer.render(delta);
      after?.();
    } finally {
      blend.blending = previous;
      camposAnime.value = 0;
      animeCoat.value = false;
      this.outputPass!.enabled = true;
      this.animePass.enabled = false;
    }
  }

  /** Blur radial nas bordas: sobe devagar e cai rápido, para toques curtos no nitro não piscarem. */
  setSpeedBlur(target: number, dt: number, centerX: number, centerY: number): void {
    if (!this.active) return;
    const rate = target > this.speedBlur ? SPEED_BLUR_RISE : SPEED_BLUR_FALL;
    this.speedBlur += Math.sign(target - this.speedBlur) * Math.min(Math.abs(target - this.speedBlur), rate * dt);
    const on = this.tier !== 'low' && this.speedBlur > 0.01;
    this.speedBlurPass.enabled = on;
    if (!on) return;
    const u = this.speedBlurPass.uniforms;
    u['amount'].value = this.speedBlur;
    u['center'].value.set(centerX, centerY);
    u['aspect'].value = this.aspect;
  }

  /** Smoothed blur level actually on screen (0 when the pass is off). */
  speedBlurLevel(): number {
    return this.speedBlurPass?.enabled ? this.speedBlur : 0;
  }

  /** Noite (0…1) escala o bloom: quase apagado de dia, cheio à noite. */
  setNight(night: number): void {
    this.night = night;
    if (this.outputPass) this.outputPass.uniforms['daylight'].value = 1 - THREE.MathUtils.clamp(night, 0, 1);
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
      || this.speedScreen.enabled
      || this.rainPass.enabled
      || this.photo.on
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
    this.restoreOutput();
    this.headlightPass?.dispose();
    this.bloomPass?.dispose();
    this.smaaPass?.dispose();
    this.ssrPass?.dispose();
    this.speedBlurPass?.dispose();
    this.speedScreen.dispose();
    this.rainPass.dispose();
    this.photo.dispose();
    this.outputPass?.dispose();
    this.animePass?.dispose();
    this.outputPass = undefined;
    this.gradePass?.dispose();
    this.pixels?.dispose();
    this.pixels = undefined;
    this.composer.dispose();
    this.active = false;
  }
}
