import { LIGHT_V2 } from '../../models/daytime';
import { PILOT_EXPOSURE } from '../../models/pilot-daylight';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { makeCanvas, toTex } from './canvas-texture';

export interface SceneLights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  moonFill: THREE.DirectionalLight;
}

export const RENDER_EXPOSURE = PILOT_EXPOSURE;

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER_EXPOSURE;
  return renderer;
}

export function createSceneLights(scene: THREE.Scene): SceneLights {
  const hemi = new THREE.HemisphereLight(0xc2d7ff, LIGHT_V2 ? 0x66728c : 0x4a5670, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff6e0, 1.15);
  sun.position.set(-60, 110, -40);
  sun.castShadow = true;
  // A caixa de sombra segue o jogador (SunShadowFollow), não o mundo inteiro. 72 m de
  // meio-lado cobre a vista isométrica com folga; com 2048 no high isso dá ~7 cm/texel
  // (antes eram 17 cm com 1024 sobre 88 m — a causa das sombras borradas/serrilhadas).
  const half = LIGHT_V2 ? 72 : 60;
  sun.shadow.camera.near = LIGHT_V2 ? 1 : 20;
  sun.shadow.camera.far = LIGHT_V2 ? 280 : 300;
  sun.shadow.camera.left = -half;
  sun.shadow.camera.right = half;
  sun.shadow.camera.top = half;
  sun.shadow.camera.bottom = -half;
  sun.shadow.camera.updateProjectionMatrix();
  // bias cuida do acne em superfícies frontais; normalBias afasta o sample ao longo da
  // normal e evita o "peter-panning" que o bias negativo exagerado produzia.
  sun.shadow.bias = -0.00017;
  sun.shadow.normalBias = 0.085;
  sun.shadow.intensity = 0.65;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target);

  const moonFill = new THREE.DirectionalLight(0x6f8cff, 0.15);
  moonFill.position.set(70, 60, 60);
  scene.add(moonFill);

  return { hemi, sun, moonFill };
}

export function isoHalfHeight(camD: number, aspect: number): number {
  return Math.min(camD, CONFIG.CAM_ISO_D_FAST * CONFIG.CAM_ISO_ZOOM_MAX, CONFIG.CAM_ISO_HALF_WIDTH_MAX / aspect);
}

export function applyIsoFrustum(cam: THREE.OrthographicCamera, camD: number, aspect: number): void {
  camD = isoHalfHeight(camD, aspect);
  cam.left = -camD * aspect;
  cam.right = camD * aspect;
  cam.top = camD;
  cam.bottom = -camD;
  cam.updateProjectionMatrix();
}

const SUN_STEP_COS = Math.cos(THREE.MathUtils.degToRad(0.25));
const SHADOW_SNAP = 4;
const SHADOW_HOLD = 12;
const RECEIVER_MIN_Y = -2;
const RECEIVER_MAX_Y = 56;

export class SunShadowFollow {
  private heldX = 0;
  private heldY = 0;
  private heldZ = 0;
  private lastSun?: THREE.DirectionalLight;
  private mapTexel = 0;
  private baseY = 0;
  private baseX = 0;
  private baseZ = 0;
  private readonly viewBounds = new THREE.Box3();
  private readonly ray = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly shadowRotation = new THREE.Matrix3();
  private readonly offset = new THREE.Vector3();

  update(
    sun: THREE.DirectionalLight,
    renderer: THREE.WebGLRenderer,
    dir: { x: number; y: number; z: number },
    px: number,
    pz: number,
    view?: THREE.OrthographicCamera,
    groundY = 0,
  ): boolean {
    const SD = 128;
    const shadow = sun.shadow.camera;
    const texelSize = (shadow.right - shadow.left) / sun.shadow.mapSize.width;
    const step = Math.ceil(SHADOW_SNAP / texelSize) * texelSize;

    const snappedY = Math.round(groundY / 4) * 4;
    const snappedPx = Math.round(px / step) * step;
    const snappedPz = Math.round(pz / step) * step;

    // Moving casters still need a fresh pass at the held position.
    renderer.shadowMap.needsUpdate = true;
    const turned = this.lastSun !== sun || dir.x * this.heldX + dir.y * this.heldY + dir.z * this.heldZ < SUN_STEP_COS;
    const dx = snappedPx - this.baseX;
    const dz = snappedPz - this.baseZ;
    const visible = renderer.shadowMap.enabled ? view : undefined;
    if (!turned && snappedY === this.baseY && texelSize === this.mapTexel) {
      if (dx === 0 && dz === 0 && this.offset.lengthSq() === 0) return false;
      if (visible && Math.hypot(dx, dz) <= SHADOW_HOLD && this.projectView(visible, shadow)) {
        const shift = this.projected.set(dx, 0, dz).sub(this.offset)
          .applyMatrix3(this.shadowRotation.setFromMatrix4(shadow.matrixWorldInverse));
        const { min, max } = this.viewBounds;
        if (coversInterval(min.x, max.x, shadow.left, shadow.right, shift.x)
          && coversInterval(min.y, max.y, shadow.bottom, shadow.top, shift.y)
          && coversInterval(min.z, max.z, -shadow.far, -shadow.near, shift.z)) return false;
      }
    }
    if (turned) {
      this.heldX = dir.x;
      this.heldY = dir.y;
      this.heldZ = dir.z;
      this.lastSun = sun;
    }
    this.mapTexel = texelSize;
    this.baseY = snappedY;
    this.baseX = snappedPx;
    this.baseZ = snappedPz;
    this.offset.set(0, 0, 0);

    sun.position.set(snappedPx + this.heldX * SD, snappedY + this.heldY * SD, snappedPz + this.heldZ * SD);
    sun.target.position.set(snappedPx, snappedY, snappedPz);
    // Batch culling runs before Three.js updates the light's shadow camera.
    this.updateShadowCamera(sun);
    if (visible && this.projectView(visible, shadow)) {
      const { min, max } = this.viewBounds;
      const x = fitOffset(min.x, max.x, shadow.left, shadow.right, texelSize);
      const y = fitOffset(min.y, max.y, shadow.bottom, shadow.top, texelSize);
      if (x !== 0 || y !== 0) {
        this.offset.set(x, y, 0).applyMatrix3(this.shadowRotation.setFromMatrix4(shadow.matrixWorld));
        sun.position.add(this.offset);
        sun.target.position.add(this.offset);
        this.updateShadowCamera(sun);
      }
    }
    return true;
  }

  private updateShadowCamera(sun: THREE.DirectionalLight): void {
    sun.updateWorldMatrix(true, false);
    sun.target.updateWorldMatrix(true, false);
    sun.shadow.updateMatrices(sun);
  }

  private projectView(view: THREE.OrthographicCamera, shadow: THREE.OrthographicCamera): boolean {
    view.updateMatrixWorld();
    view.getWorldDirection(this.ray);
    if (Math.abs(this.ray.y) < 0.01) return false;

    const bounds = this.viewBounds.makeEmpty();
    for (let i = 0; i < 4; i++) {
      this.corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, -1).unproject(view);
      this.projected.copy(this.corner).addScaledVector(this.ray, (this.baseY + RECEIVER_MIN_Y - this.corner.y) / this.ray.y);
      bounds.expandByPoint(this.projected.applyMatrix4(shadow.matrixWorldInverse));
      this.projected.copy(this.corner).addScaledVector(this.ray, (this.baseY + RECEIVER_MAX_Y - this.corner.y) / this.ray.y);
      bounds.expandByPoint(this.projected.applyMatrix4(shadow.matrixWorldInverse));
    }
    bounds.expandByScalar(1);
    return true;
  }
}

/** The held map must cover the visible interval that the usual player-centred map would cover. */
function coversInterval(viewMin: number, viewMax: number, mapMin: number, mapMax: number, shift: number): boolean {
  const min = Math.max(viewMin, mapMin + shift);
  const max = Math.min(viewMax, mapMax + shift);
  const epsilon = 1e-6;
  return min > max || (min >= mapMin - epsilon && max <= mapMax + epsilon);
}

function fitOffset(viewMin: number, viewMax: number, mapMin: number, mapMax: number, texel: number): number {
  if (viewMax < mapMin || viewMin > mapMax) return 0;
  const minStep = Math.ceil(Math.min(viewMax - mapMax, 0) / texel);
  const maxStep = Math.floor(Math.max(viewMin - mapMin, 0) / texel);
  const maxOffsetSteps = Math.floor(SHADOW_HOLD / (2 * texel));
  const centre = THREE.MathUtils.clamp(Math.round((minStep + maxStep) / 2), minStep, maxStep);
  return THREE.MathUtils.clamp(centre, -maxOffsetSteps, maxOffsetSteps) * texel;
}

export function buildMaspConcreteTexture(): THREE.CanvasTexture {
  const cvM = makeCanvas(128, 128);
  const ctxM = cvM.getContext('2d')!;
  ctxM.fillStyle = '#a63d33';
  ctxM.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = Math.random();
    ctxM.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.075)';
    ctxM.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
  }
  for (let i = 0; i < 12; i++) {
    ctxM.fillStyle = 'rgba(0,0,0,0.04)';
    ctxM.fillRect(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 14, 4 + Math.random() * 10);
  }
  ctxM.fillStyle = 'rgba(255,255,255,0.06)';
  ctxM.fillRect(0, 0, 128, 1);
  return toTex(cvM, [3, 3]);
}
