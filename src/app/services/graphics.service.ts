import { Injectable, Injector, OnDestroy, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../models/constants';
import { QualityLevel, DistrictProgram } from '../models/types';
import { AssetsService } from './assets.service';
import { GameStateService } from './game-state.service';
import { FallingProps } from './graphics/falling-props';
import { PostProcessingService } from './post-processing.service';
import { STORE_BAND_M, STORE_PERIOD_M } from './graphics/facades';
import { FacadeAtlasBuilder } from './graphics/facade-atlas';
import { CityBatch, FacadeLook, cityBatch, denseMat, facadeLook, facadeMat, familyMat, groundMat, houseMat, houseTrim, maspMat, medicalMat, plainMat, storefrontMat } from './graphics/facade-lookup';
import { updateBusSigns } from './vehicles/liveries/bus-sign';
import { PILOT_FOG_DENSITY, PILOT_SUN_DIR, makePilotDaylight, pilotRooms, samplePilotDaylight } from '../models/pilot-daylight';
import { pilotNightUniforms, updateCityNightMaterials } from './graphics/pilot-night';
import { StationLights } from './graphics/station-lights';
import type { Chunk } from './city/chunk-mesh';
import { perfBegin, perfEnd, perfIsOn, perfRegisterEnvInfo, perfRegisterPixelScale, perfRegisterSceneInfo } from '../models/perf-probe';
import type { PerfRenderInfo } from '../models/perf-probe';
import { configureTextureAnisotropy } from './graphics/canvas-texture';
import { pilotAsphaltKey, registerPilotMaterials } from './graphics/pilot-art';
import { CornerAwningGeometry } from './graphics/corner-awning-geometry';
import { BatchCuller } from './city/batch-cull';
import { STOP_BAR, SIGNAL, STREET_LAMP } from './graphics/signal-lamp-geometry';
import { envInfo, glInfo, sceneInfo } from './graphics/graphics-telemetry';
import { renderRatioCap } from './graphics/render-scale';
import { Foliage } from './graphics/foliage';
import { BaseResourcesContext, buildSprites, buildGeos, buildMats, buildSky } from './graphics/base-resources';
import { ShadowCache, markStaticShadowDirty } from './graphics/shadow-cache';
import { ChunkViewCull } from './graphics/chunk-view-cull';
import { followOrigin, pinLightToWorld, renderOrigin, worldOriginUniform } from './graphics/render-origin';
import { haussmannOriginSeed } from './graphics/haussmann-surface';
import { createRenderer, createSceneLights, applyIsoFrustum, SunShadowFollow, buildMaspConcreteTexture } from './graphics/scene-rig';
import { PopupOverlays } from './graphics/popup-overlays';
import { ParticleFx, type WheelSurfaceAt } from './graphics/particle-fx';
import { PlayerMarker } from './graphics/player-marker';
import { ThreatIndicator, ThreatPoint } from './graphics/threat-indicator';
import { BustMeter } from './graphics/bust-meter';
import { SightLines } from './graphics/sight-lines';
import { angleDamp, clamp } from '../models/utils';
import { ThirdPersonCamera } from './graphics/third-person-camera';
import { TrafficTexturePrewarm } from './graphics/traffic-texture-prewarm';
import type { Vehicle } from '../models/vehicle';
import type { Particle } from './graphics/particle-fx';

export type { Particle };

export type { FacadeLook };

const MIN_CAMERA_ZOOM = 0.30;
const THREAT_SHIFT_MAX = 7;
const CAM_LEAD_SMOOTH = 2.5;
const CAM_LEAD_AHEAD = 0.2;
const CAM_LEAD_FAST = 0.15;
const SPEED_BLUR_FROM = 50;
const SPEED_BLUR_RANGE = 12;
const CAM_THREAT_SMOOTH = 1.5;
const CAM_ZOOM_SMOOTH = 1.3;

@Injectable({ providedIn: 'root' })
export class GraphicsService implements OnDestroy {

  public tex: Record<string, THREE.Texture> = {};
  public geo: Record<string, THREE.BufferGeometry> = {};
  public mat: Record<string, THREE.Material> = {};
  public matSprite: Record<string, THREE.SpriteMaterial> = {};

  private readonly assets = inject(AssetsService);
  private readonly trafficTexturePrewarm = new TrafficTexturePrewarm();
  readonly post = inject(PostProcessingService);
  private readonly injector = inject(Injector);
  private readonly gameState = inject(GameStateService);
  private readonly showcasePose = { x: 0, z: 0, angle: 0 };

  public skyDome!: THREE.Mesh;
  public skyMat!: THREE.ShaderMaterial;

  public scene!: THREE.Scene;
  public activeCamera!: THREE.Camera;
  private spawnViewReady = false;
  get spawnCamera(): THREE.Camera | null { return this.spawnViewReady ? this.activeCamera : null; }
  public isoYaw = 0;
  readonly mountainCameraExperiment = signal(false);
  readonly mountainCameraFollow = signal(true);
  private mountainYaw?: number;
  private readonly mountainView = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  private readonly cameraBack = new THREE.Vector3();
  private mountainBlend = 0;
  private mountainRoll = 0;
  private travelYaw = 0;
  private orbitHold = 0;
  private draggingOrbit = false;
  private isoYawBeforeMountain?: number;

  toggleDriveCamera(): void {
    this.thirdPersonWanted = false;
    this.setMountainCamera(this.mountainYaw === undefined ? this.showcasePose.angle : undefined);
  }

  setMountainCamera(heading?: number): void {
    if (heading === undefined) {
      if (this.mountainYaw !== undefined && this.isoYawBeforeMountain !== undefined) this.isoYaw = this.isoYawBeforeMountain;
      this.mountainYaw = undefined;
      this.isoYawBeforeMountain = undefined;
    } else {
      if (this.mountainYaw === undefined) {
        this.isoYawBeforeMountain = this.isoYaw;
        const [x, , z] = CONFIG.CAM_ISO_OFFSET;
        this.mountainYaw = this.isoYaw + Math.atan2(z, x);
      } else {
        this.mountainYaw = -Math.PI / 2 - heading;
      }
    }
    this.mountainCameraExperiment.set(this.mountainYaw !== undefined);
    this.mountainBlend = 0;
    this.mountainRoll = 0;
    this.travelYaw = this.mountainYaw ?? 0;
    this.orbitHold = 0;
    this.draggingOrbit = false;
  }
  private mouseLookWanted = false;
  private renderer!: THREE.WebGLRenderer;
  private camIso!: THREE.OrthographicCamera;
  private camThirdPerson?: ThirdPersonCamera;
  private thirdPersonWanted = false;
  private camD = CONFIG.CAM_ISO_D;
  public userZoomMult = 1.0;
  private userZoomTarget = 1.0;
  private camFocus = new THREE.Vector3();
  private pursuitHeat01 = 0;
  private threatX = 0;
  private threatZ = 0;
  private threatW = 0;
  private threatWTarget = 0;
  private threatSX = 0;
  private threatSZ = 0;
  private leadX = 0;
  private leadZ = 0;
  private readonly playerMarker = new PlayerMarker();
  private readonly threatIndicator = new ThreatIndicator();
  private readonly bustMeter = new BustMeter();
  private readonly copIndicator = new ThreatIndicator({ variant: 'cop' });
  private readonly gpsIndicator = new ThreatIndicator({ variant: 'gps', range: Infinity, maxMarks: 1, edgeMargin: 220 });
  readonly sightLines = new SightLines();
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private moonFill!: THREE.DirectionalLight;
  private hemiBase = new THREE.Vector3();
  private moonFillBase = new THREE.Vector3();

  private readonly sunShadow = new SunShadowFollow();
  private shadowViewMoved = false;
  private readonly shadowFocus = new THREE.Vector2();
  private readonly shadowCache = new ShadowCache();
  private readonly chunkViewCull = new ChunkViewCull();
  readonly batchCull = new BatchCuller();
  floatingOrigin = false;

  private readonly fx = new ParticleFx({
    geo: this.geo,
    mat: this.mat,
    scene: () => this.scene,
  });

  private pixelScale = 1;
  private ratioCap = Infinity;
  private tier: QualityLevel = 'medium';
  private shakeOffset = new THREE.Vector3();
  private nitroOn = false;
  private readonly _blurCenter = new THREE.Vector3();

  private readonly facadeAtlas = new FacadeAtlasBuilder({
    tex: this.tex,
    mat: this.mat,
    renderer: () => this.renderer,
  });

  facadeMat(i: number): string {
    return facadeMat(i);
  }

  plainMat(i: number): string {
    return plainMat(i);
  }

  familyMat(id: string, seed: number): string {
    return familyMat(id, seed);
  }

  /** Construção de casa (parede + janela próprias, ver `graphics/facades/facade-houses`). */
  houseMat(i: number): string {
    return houseMat(i);
  }

  /** Material sólido (embasamento/oitão/alpendre) da mesma construção de casa. */
  houseTrim(i: number): string {
    return houseTrim(i);
  }
  storefrontMat(fallback: string): string {
    return storefrontMat(fallback);
  }

  groundMat(program: DistrictProgram, family: string, styleKeyOrH: string | number, hOrSeed?: number, seedOrFallback?: number | string, fallbackArg?: string): string {
    return groundMat(program, family, styleKeyOrH, hOrSeed, seedOrFallback, fallbackArg);
  }

  denseMat(): string {
    return denseMat();
  }

  medicalMat(): string {
    return medicalMat();
  }

  maspMat(): string {
    return maspMat();
  }

  init(canvas: HTMLCanvasElement, onSceneClick?: (position: THREE.Vector2) => void) {
    const probe = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!probe) {
      throw new Error('WEBGL_UNAVAILABLE');
    }

    this.renderer = createRenderer(canvas);
    this.ratioCap = renderRatioCap(String(glInfo(this.renderer)['renderer'] ?? ''));
    this.assets.init(this.renderer);
    configureTextureAnisotropy(this.renderer);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6fb7ee);
    this.scene.fog = new THREE.FogExp2(this.scene.background, PILOT_FOG_DENSITY);
    // An auto-updated root forces every frozen descendant's matrixWorld to be recomputed each frame; only rebase() moves it.
    this.scene.matrixAutoUpdate = false;
    this.scene.addEventListener('childadded', ({ child }) => { child.matrixWorldNeedsUpdate = true; });

    const lights = createSceneLights(this.scene);
    this.hemi = lights.hemi;
    this.sun = lights.sun;
    this.shadowCache.install(this.renderer, this.sun, this.scene, this.chunkViewCull);
    this.moonFill = lights.moonFill;
    this.hemiBase.copy(this.hemi.position);
    this.moonFillBase.copy(this.moonFill.position);

    const aspect = window.innerWidth / window.innerHeight;
    this.camIso = new THREE.OrthographicCamera(-this.camD * aspect, this.camD * aspect, this.camD, -this.camD, -100, 2000);
    applyIsoFrustum(this.camIso, this.camD, aspect);
    this.camIso.position.set(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[1], CONFIG.CAM_ISO_OFFSET[2]);
    this.camIso.lookAt(0, 0, 0);

    this.activeCamera = this.camIso;

    perfRegisterSceneInfo(() => this.sceneInfo());
    perfRegisterPixelScale((scale) => this.setDebugPixelScale(scale));
    perfRegisterEnvInfo(() => this.envInfo());

    window.addEventListener('resize', () => {
      this.spawnViewReady = false;
      const w = window.innerWidth, h = window.innerHeight;
      const asp = w / h;
      applyIsoFrustum(this.camIso, this.camD, asp);
      if (this.camThirdPerson) {
        this.camThirdPerson.aspect = asp;
        this.camThirdPerson.updateProjectionMatrix();
      }

      this.renderer.setSize(w, h);
      this.post.setSize(w, h, this.renderer.getPixelRatio());
    });

    canvas.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      if (this.activeCamera === this.camThirdPerson) {
        this.camThirdPerson?.zoomBy(Math.exp(e.deltaY * 0.0012));
        return;
      }
      const zoomSensitivity = 0.0012;
      const zoom = Math.max(MIN_CAMERA_ZOOM, this.userZoomTarget) + e.deltaY * zoomSensitivity;
      this.userZoomTarget = THREE.MathUtils.clamp(zoom, MIN_CAMERA_ZOOM, CONFIG.CAM_ISO_ZOOM_MAX);
      this.spawnViewReady = false;
    }, { passive: false });

    let dragPointer: number | undefined;
    let dragX = 0;
    let dragY = 0;
    const dragStart = new THREE.Vector2();
    let dragged = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      dragPointer = e.pointerId;
      this.draggingOrbit = this.mountainYaw !== undefined;
      dragX = e.clientX;
      dragY = e.clientY;
      dragStart.set(e.clientX, e.clientY);
      dragged = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (error) {
        if (!(error instanceof DOMException) || !['InvalidStateError', 'NotFoundError'].includes(error.name)) throw error;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== dragPointer || !(e.buttons & 1)) return;
      dragged ||= Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5;
      const yaw = (e.clientX - dragX) * 0.006;
      const pitch = (e.clientY - dragY) * 0.006;
      dragX = e.clientX;
      dragY = e.clientY;
      if (!yaw && !pitch) return;
      this.rotateCamera(yaw, pitch);
    });
    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== dragPointer) return;
      dragPointer = undefined;
      if (this.draggingOrbit && dragged) this.orbitHold = 1.2;
      this.draggingOrbit = false;
    };
    const lockLook = () => this.requestMouseLook();
    canvas.addEventListener('click', lockLook);
    canvas.addEventListener('dblclick', () => {
      if (this.activeCamera === this.camThirdPerson) {
        this.camThirdPerson?.resetOrbit();
        return;
      }
      if (this.mountainYaw !== undefined) this.setMountainCamera(this.showcasePose.angle);
      else this.isoYaw = 0;
      this.spawnViewReady = false;
    });
    window.addEventListener('keydown', lockLook);
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || (!e.movementX && !e.movementY)) return;
      this.rotateCamera(e.movementX * 0.003, e.movementY * 0.003);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerId === dragPointer && !dragged && e.button === 0
        && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) <= 5
        && document.pointerLockElement !== canvas) {
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onSceneClick?.(new THREE.Vector2(x * 2 - 1, 1 - y * 2));
      }
      endDrag(e);
    });
    canvas.addEventListener('lostpointercapture', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', endDrag);

    window.addEventListener('auxclick', (e: MouseEvent) => {
      if (e.button === 1) {
        this.userZoomTarget = 1.0;
        this.spawnViewReady = false;
      }
    });

    this.buildAtlas();
    buildSprites(this.baseResources);
    buildGeos(this.baseResources);
    buildMats(this.baseResources);
    registerPilotMaterials(this.mat);
    const sky = buildSky();
    this.skyMat = sky.skyMat;
    this.skyDome = sky.skyDome;


    const envScene = new THREE.Scene();
    envScene.add(this.skyDome.clone());
    void this.assets.applyEnvironment(this.renderer, this.scene, undefined, envScene);

    this.fx.init();
    this.post.init(this.renderer, this.scene, this.activeCamera);
    this.initPopupContainer();
    this.setQuality('low');
  }

  setAnimationLoop(callback: ((time: number) => void) | null) {
    if (this.renderer) {
      this.renderer.setAnimationLoop(callback);
    }
  }

  precompile(root: THREE.Object3D, camera: THREE.Camera): void {
    if (!this.renderer) return;
    try {
      this.renderer.compile(root, camera);
    } catch (e) {
      console.warn('[GraphicsService] precompile falhou (seguindo com compilação lazy):', e);
    }
  }

  prewarmTrafficTextures(vehicles: readonly Vehicle[], stillLoading: () => boolean): Promise<void> {
    return this.trafficTexturePrewarm.upload(this.renderer, vehicles, stillLoading);
  }

  readonly storeBand = STORE_BAND_M / STORE_PERIOD_M;
  cityBatch(key: string): CityBatch {
    return cityBatch(this.facadeAtlas, key);
  }

  facadeLook(key: string): FacadeLook | null {
    return facadeLook(this.facadeAtlas, key);
  }

  fluxFlames(x: number, y: number, z: number, angle: number) {
    this.fx.fluxFlames(x, y, z, angle);
  }

  render(dt: number = 0.016) {
    this.foliageTime.value += dt;
    const probe = perfIsOn();
    this.renderer.info.autoReset = !probe;
    if (probe) this.renderer.info.reset();
    const cullStart = perfBegin();
    this.batchCull.tick(this.renderer, this.activeCamera, this.sun.shadow.camera, this.shadowViewMoved, this.shadowFocus);
    perfEnd('gfx.cull', cullStart);
    this.shadowViewMoved = false;
    const drawStart = perfBegin();
    this.chunkViewCull.hide(this.scene, this.activeCamera);
    try {
      this.post.render(dt);
    } finally {
      this.chunkViewCull.show();
    }
    perfEnd('gfx.draw', drawStart);
    this.spawnViewReady = true;
  }

  /** Ground point (x, z) in the last frame's camera view, grown by `margin` metres. */
  inView(x: number, z: number, margin: number): boolean {
    return this.batchCull.inView(x - renderOrigin.x, 1, z - renderOrigin.z, margin);
  }

  ngOnDestroy(): void {}

  get renderInfo(): PerfRenderInfo | null {
    return this.renderer ? this.renderer.info : null;
  }

  private readonly stationLights = new StationLights();
  private readonly _daylight = makePilotDaylight();
  private readonly _sunDir = { ...PILOT_SUN_DIR };
  private readonly _bgColor = new THREE.Color();

  /** Porto Norte lighting: hemisphere + fixed sun, four presets over the day, fog in the background tone. */
  updateSky(gameTime: number, x: number, z: number, chunks: ReadonlyMap<string, Chunk>) {
    updateBusSigns(gameTime, performance.now());
    const d = samplePilotDaylight(gameTime, this._daylight);
    this._bgColor.setHex(d.background);
    this.scene.background = this._bgColor;
    this.scene.fog?.color.copy(this._bgColor);
    this.hemi.color.setHex(d.sky);
    this.hemi.groundColor.setHex(d.ground);
    this.hemi.intensity = d.ambient;
    this.sun.color.setHex(d.sun);
    this.sun.intensity = d.sunPower;
    this.sun.shadow.intensity = 1;
    this.sun.shadow.radius = 2;
    this.moonFill.intensity = 0;
    this.scene.environmentIntensity = 0;
    pilotNightUniforms.uRooms.value = pilotRooms(gameTime);
    pilotNightUniforms.uStreet.value = d.street;
    updateCityNightMaterials(this.mat, d.street);
    this.stationLights.update(this.scene, d.street, x, z, chunks);
    this.setNight(d.street);
    this.post.setNight(d.street);
    // The pilot sun never moves, so chunks streamed in after the last snap would cast no shadow.
    this.renderer.shadowMap.needsUpdate = true;
  }

  setMouseLook(wanted: boolean): void {
    this.mouseLookWanted = wanted;
    if (!wanted && document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
  }

  private requestMouseLook(): void {
    const canvas = this.renderer.domElement;
    if (!this.mouseLookWanted || document.pointerLockElement === canvas) return;
    Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
  }

  getFootMoveForward(direction: THREE.Vector3): void {
    this.activeCamera.getWorldDirection(direction);
  }

  toggleCamera(): void {
    this.thirdPersonWanted = !this.thirdPersonWanted;
  }

  resetCamera(): void {
    this.setMountainCamera();
    this.thirdPersonWanted = false;
    this.camThirdPerson?.resetOrbit();
    this.setActiveCamera(this.camIso);
  }

  private setActiveCamera(camera: THREE.Camera): void {
    if (this.activeCamera === camera) return;
    this.activeCamera = camera;
    this.spawnViewReady = false;
    this.batchCull.releaseView();
    this.post.setCamera(camera);
  }

  private rotateCamera(yaw: number, pitch = 0): void {
    if (this.activeCamera !== this.camThirdPerson && this.mountainYaw !== undefined) {
      this.mountainYaw += yaw;
      this.orbitHold = 1.2;
    } else if (this.activeCamera === this.camIso) this.isoYaw += yaw;
    else this.camThirdPerson?.orbit(yaw, pitch);
    this.spawnViewReady = false;
  }

  setPursuitFraming(heat01: number, threat: THREE.Vector2 | null): void {
    this.pursuitHeat01 = Math.max(0, Math.min(1, heat01));
    this.threatWTarget = threat ? 1 : 0;
    if (threat) { this.threatX = threat.x; this.threatZ = threat.y; }
  }

  /** Compass bearing (degrees clockwise from north) of the screen's up direction on the ground. */
  viewHeading(): number {
    const e = this.activeCamera.matrixWorld.elements;
    return 180 - Math.atan2(-e[8]!, -e[10]!) * 180 / Math.PI;
  }

  screenPan(dx: number, dz: number): number {
    const e = this.activeCamera.matrixWorld.elements;
    const rx = e[0], rz = e[2];
    const rl = Math.hypot(rx, rz), dl = Math.hypot(dx, dz);
    if (rl < 1e-6 || dl < 1e-6) return 0;
    return (rx * dx + rz * dz) / (rl * dl);
  }

  updateBustMeter(px: number, py: number, pz: number, active: boolean, capture: number, escape: number): void {
    this.bustMeter.update(this.renderer?.domElement, this.activeCamera, px, py, pz, active, capture, escape);
  }

  updateThreatIndicators(threats: readonly ThreatPoint[], px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.threatIndicator.update(this.renderer?.domElement, this.activeCamera, threats, px, py, pz, active, fmt);
  }

  updateCopIndicators(cops: readonly ThreatPoint[], px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.copIndicator.update(this.renderer?.domElement, this.activeCamera, cops, px, py, pz, active, fmt);
  }

  updateGpsIndicator(target: readonly ThreatPoint[], icon: string, px: number, py: number, pz: number, active: boolean, fmt: (m: number) => string): void {
    this.gpsIndicator.setIcon(icon);
    this.gpsIndicator.update(this.renderer?.domElement, this.activeCamera, target, px, py, pz, active, fmt);
  }

  updatePlayerMarker(dt: number, visible: boolean, x: number, topY: number, z: number): void {
    this.playerMarker.update(this.scene, dt, visible, x, topY, z, this.camD * this.userZoomMult);
  }

  updateCamera(dt: number, px: number, pz: number, vx: number, vz: number, onFoot: boolean, angle = 0, py = 0, shadowGroundY = 0) {
    if (this.floatingOrigin && followOrigin(renderOrigin, px, pz)) this.rebase();
    this.showcasePose.x = px;
    this.showcasePose.z = pz;
    this.showcasePose.angle = angle;
    const spd = Math.hypot(vx, vz);

    const lead = Math.max(0, Math.min(1, spd / 45));
    const leadK = 1 - Math.exp(-CAM_LEAD_SMOOTH * dt);
    const leadGain = CAM_LEAD_AHEAD * lead + CAM_LEAD_FAST * lead * lead + 1 / CONFIG.CAM_LERP;
    this.leadX += (vx * leadGain - this.leadX) * leadK;
    this.leadZ += (vz * leadGain - this.leadZ) * leadK;
    let tx = px + this.leadX;
    let tz = pz + this.leadZ;
    if (this.threatW < 0.01) { this.threatSX = this.threatX; this.threatSZ = this.threatZ; }
    const threatK = 1 - Math.exp(-CAM_THREAT_SMOOTH * dt);
    this.threatSX += (this.threatX - this.threatSX) * threatK;
    this.threatSZ += (this.threatZ - this.threatSZ) * threatK;
    this.threatW += (this.threatWTarget - this.threatW) * (1 - Math.exp(-1.0 * dt));
    if (!onFoot && this.threatW > 0.01) {
      const dx = this.threatSX - px, dz = this.threatSZ - pz;
      const d = Math.hypot(dx, dz);
      // Capped so the player car stays well inside the iso frame.
      const shift = Math.min(d * 0.25, THREAT_SHIFT_MAX) * this.threatW;
      if (d > 1e-3) {
        let sx = dx / d * shift, sz = dz / d * shift;
        if (spd > 1) {
          const back = (sx * vx + sz * vz) / spd;
          if (back < 0) { sx -= back * vx / spd; sz -= back * vz / spd; }
        }
        tx += sx; tz += sz;
      }
    }

    if (this.mountainYaw !== undefined) {
      if (spd > 3) {
        const rear = Math.atan2(-vz, -vx);
        this.travelYaw = angleDamp(this.travelYaw, rear, 3, dt);
      }
      if (!this.draggingOrbit) {
        const followDt = Math.max(0, dt - this.orbitHold);
        this.orbitHold = Math.max(0, this.orbitHold - dt);
        if (this.mountainCameraFollow() && spd > 3 && followDt > 0) {
          const next = angleDamp(this.mountainYaw, this.travelYaw, 2.3, followDt);
          this.mountainYaw += clamp(next - this.mountainYaw, -1.5 * followDt, 1.5 * followDt);
        }
      }
      const blend = 1 - Math.exp(-2 * dt);
      this.mountainBlend += (1 - this.mountainBlend) * blend;
      const lateralSpeed = vx * Math.cos(angle) - vz * Math.sin(angle);
      const roll = clamp(lateralSpeed / 15, -1, 1) * 0.022;
      this.mountainRoll += (roll - this.mountainRoll) * blend;
      tx -= 4 * this.mountainBlend * Math.cos(this.mountainYaw);
      tz -= 4 * this.mountainBlend * Math.sin(this.mountainYaw);
    }
    const focusFactor = 1 - Math.exp(-CONFIG.CAM_LERP * dt);
    this.camFocus.x += (tx - this.camFocus.x) * focusFactor;
    this.camFocus.z += (tz - this.camFocus.z) * focusFactor;
    this.camFocus.y += (py - this.camFocus.y) * focusFactor;
    const fy = this.camFocus.y;

    this.userZoomMult += (this.userZoomTarget - this.userZoomMult) * (1 - Math.exp(-8.0 * dt));

    const speedD = CONFIG.CAM_ISO_D * (1 - lead) + CONFIG.CAM_ISO_D_FAST * lead;
    const heatD = CONFIG.CAM_ISO_D + (CONFIG.CAM_ISO_D_FAST - CONFIG.CAM_ISO_D) * this.pursuitHeat01;
    const baseWantD = Math.max(speedD, onFoot ? CONFIG.CAM_ISO_D : heatD);
    const wantD = baseWantD * this.userZoomMult;
    this.camD += (wantD - this.camD) * (1 - Math.exp(-CAM_ZOOM_SMOOTH * dt));

    const aspect = window.innerWidth / window.innerHeight;
    this.camIso.near = shadowGroundY ? -1200 : -100;
    applyIsoFrustum(this.camIso, this.camD, aspect);

    const [ox, oy, oz] = CONFIG.CAM_ISO_OFFSET;
    const cosY = Math.cos(this.isoYaw);
    const sinY = Math.sin(this.isoYaw);
    const driftYaw = this.mountainYaw;
    const run = Math.hypot(ox, oz);
    const cameraX = driftYaw === undefined ? ox * cosY - oz * sinY : run * Math.cos(driftYaw);
    const cameraZ = driftYaw === undefined ? ox * sinY + oz * cosY : run * Math.sin(driftYaw);
    this.camIso.position.set(
      this.camFocus.x - renderOrigin.x + cameraX + this.shakeOffset.x,
      (driftYaw === undefined ? oy : THREE.MathUtils.lerp(oy, CONFIG.CAM_DRIFT_HEIGHT, this.mountainBlend)) + fy + this.shakeOffset.y,
      this.camFocus.z - renderOrigin.z + cameraZ + this.shakeOffset.z
    );
    this.camIso.lookAt(this.camFocus.x - renderOrigin.x, fy, this.camFocus.z - renderOrigin.z);
    if (this.thirdPersonWanted) {
      this.camThirdPerson ??= new ThirdPersonCamera(aspect);
      this.camThirdPerson.follow(px - renderOrigin.x, py, pz - renderOrigin.z, angle, onFoot, this.shakeOffset);
      this.setActiveCamera(this.camThirdPerson);
    } else if (driftYaw !== undefined) {
      const camera = this.mountainView;
      const height = this.camIso.position.y - fy;
      const distance = Math.hypot(run, height);
      const pullback = THREE.MathUtils.lerp(3, 1, this.mountainBlend);
      camera.position.copy(this.camIso.position).addScaledVector(
        this.cameraBack.set(cameraX, height, cameraZ), pullback - 1
      );
      camera.quaternion.copy(this.camIso.quaternion);
      camera.rotateZ(this.mountainRoll);
      camera.aspect = aspect;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(this.camIso.top / (distance * pullback)));
      camera.updateProjectionMatrix();
      this.setActiveCamera(camera);
    } else if (this.activeCamera !== this.camIso) {
      this.resetCamera();
    }
    this.updateSpeedBlur(dt, px, py, pz, onFoot ? 0 : spd, !onFoot && this.nitroOn);

    const shadowView = this.activeCamera === this.camThirdPerson ? undefined : this.camIso;
    if (this.sunShadow.update(this.sun, this.renderer, this._sunDir, px, pz, shadowView, shadowGroundY)) {
      this.shadowFocus.set(px, pz);
      this.shadowViewMoved = true;
    }
  }

  private rebase(): void {
    this.scene.position.set(-renderOrigin.x, 0, -renderOrigin.z);
    this.scene.updateMatrix();
    this.chunkViewCull.forget();
    pinLightToWorld(this.hemi, this.hemiBase, renderOrigin);
    pinLightToWorld(this.moonFill, this.moonFillBase, renderOrigin);
    worldOriginUniform.value.set(renderOrigin.x, 0, renderOrigin.z, haussmannOriginSeed(renderOrigin.x, renderOrigin.z));
    this.scene.updateMatrixWorld(true);
    this.sun.shadow.updateMatrices(this.sun);
    this.batchCull.releaseView();
    markStaticShadowDirty();
    this.shadowViewMoved = true;
  }

  private buildAtlas() {
    this.facadeAtlas.buildAtlas();

    this.tex['maspRedConcrete'] = buildMaspConcreteTexture();
  }

  pilotAsphalt(): string {
    return pilotAsphaltKey(this.mat);
  }
  static readonly STOP_BAR = STOP_BAR;

  static readonly SIGNAL = SIGNAL;
  static readonly STREET_LAMP = STREET_LAMP;

  static readonly BUSH_VARIANTS = 4;

  private readonly foliageTime = { value: 0 };

  private readonly foliage = new Foliage(this.foliageTime);

  private readonly cornerAwning = new CornerAwningGeometry();

  private readonly baseResources: BaseResourcesContext = {
    tex: this.tex,
    geo: this.geo,
    mat: this.mat,
    matSprite: this.matSprite,
    foliage: this.foliage,
    facadeAtlas: this.facadeAtlas,
    bushVariants: GraphicsService.BUSH_VARIANTS,
    renderer: () => this.renderer,
  };

  cornerSlab(sx: number, sy: number, sz: number, cx: number, cz: number, r: number): THREE.BufferGeometry {
    return this.cornerAwning.cornerSlab(sx, sy, sz, cx, cz, r);
  }

  cornerCurbArc(rOut: number, cT: number, cH: number): THREE.BufferGeometry {
    return this.cornerAwning.cornerCurbArc(rOut, cT, cH);
  }

  awningGeometry(type: 'cantilever' | 'vault' | 'classic', width: number, depth: number = 1.8): THREE.BufferGeometry {
    return this.cornerAwning.awningGeometry(type, width, depth);
  }

  awningBracketGeometry(depth: number = 0.70, height: number = 0.50, thickness: number = 0.06): THREE.BufferGeometry {
    return this.cornerAwning.awningBracketGeometry(depth, height, thickness);
  }

  setNight(n: number) {
    const facade = this.mat['facade'] as THREE.MeshStandardMaterial | undefined;
    if (facade) facade.emissiveIntensity = n * 1.5;
    for (const painted of this.facadeAtlas.paintedMats) painted.emissiveIntensity = n * 1.5;
  }

  shadowsEnabled(): boolean {
    return this.renderer.shadowMap.enabled;
  }

  setDebugPixelScale(scale: number): void {
    this.pixelScale = scale > 0 ? scale : 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.post.setSize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio());
  }

  private pixelRatio(): number {
    const Q = CONFIG.QUALITY[this.tier] ?? CONFIG.QUALITY.medium;
    return Math.min(Math.min(window.devicePixelRatio, 2) * Q.pixelRatio, this.ratioCap) * this.pixelScale;
  }

  private envInfo(): Record<string, unknown> {
    return envInfo({ renderer: this.renderer, tier: this.tier });
  }

  private sceneInfo(): Record<string, unknown> {
    return sceneInfo({ renderer: this.renderer, scene: this.scene, tier: this.tier, pixelScale: this.pixelScale });
  }

  setQuality(q: QualityLevel) {
    const Q = CONFIG.QUALITY[q] ?? CONFIG.QUALITY.medium;
    const shadowsWereOn = this.renderer.shadowMap.enabled;
    this.tier = q;
    this.fx.quality = Q.particles;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = Q.shadows;
    const treeContact = this.mat['pilotContact'];
    if (treeContact) treeContact.visible = !Q.shadows;
    this.scene?.traverse(o => {
      if (o.userData['isBlob']) o.visible = !Q.shadows;
    });
    if (Q.shadows && this.sun.shadow.mapSize.width !== Q.shadowMap) {
      this.sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (Q.shadows && !shadowsWereOn) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.post.setSize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio());
    this.post.setQuality(q);
    this.fx.setMarkCount(Q.tireMarks * 8);
  }

  resetFx() {
    this.clearPopupOverlays();

    this.fx.reset();
  }

  get fxY(): number { return this.fx.fxY; }
  set fxY(y: number) { this.fx.fxY = y; }

  explosion(x: number, z: number, hex: number, power?: number) {
    this.fx.explosion(x, z, hex, power);
  }

  sparks(x: number, z: number, hex?: number, power?: number) {
    this.fx.sparks(x, z, hex, power);
  }

  smoke(x: number, z: number) {
    this.fx.smoke(x, z);
  }

  setNitro(on: boolean) {
    this.nitroOn = on;
  }

  private updateSpeedBlur(dt: number, px: number, py: number, pz: number, spd: number, nitro: boolean): void {
    const fast = THREE.MathUtils.clamp((spd - SPEED_BLUR_FROM) / SPEED_BLUR_RANGE, 0, 1);
    const target = nitro && spd > 8 ? 1 : fast;
    this.activeCamera.updateMatrixWorld();
    const c = this._blurCenter.set(px - renderOrigin.x, py, pz - renderOrigin.z).project(this.activeCamera);
    this.post.setSpeedBlur(target, dt, c.x * 0.5 + 0.5, c.y * 0.5 + 0.5);
  }

  engineSmoke(x: number, y: number, z: number, isFire: boolean = false) {
    this.fx.engineSmoke(x, y, z, isFire);
  }

  nitroJet(anchor: THREE.Object3D, x: number, y: number, z: number, slot: number) {
    this.fx.nitroJet(anchor, x, y, z, slot);
  }

  nitroFlame(x: number, y: number, z: number, angle: number, carSpeed = 0, direction?: THREE.Vector3) {
    this.fx.nitroFlame(x, y, z, angle, carSpeed, direction);
  }

  debris(x: number, z: number, power?: number) {
    this.fx.debris(x, z, power);
  }

  pickupBurst(x: number, z: number, hex: number) {
    this.fx.pickupBurst(x, z, hex);
  }

  wheelMarks(x: number, z: number, angle: number, wheelbase: number, track: number, surfaceAt: WheelSurfaceAt) {
    this.fx.wheelMarks(x, z, angle, wheelbase, track, surfaceAt);
  }

  endWheelMarks() {
    this.fx.endWheelMarks();
  }

  addShake(v: number) {
    this.fx.addShake(v);
  }

  readonly fallingProps = new FallingProps(() => this.scene);

  updateFx(dt: number) {
    this.fx.update(dt);
    this.fallingProps.update(dt);
  }

  private readonly popupOverlays = new PopupOverlays();

  initPopupContainer(parent?: HTMLElement) {
    this.popupOverlays.initPopupContainer(this.renderer?.domElement, parent);
  }

  /** Mensagem do jogo: vai para o painel ao lado do velocímetro, não mais sobre o carro. */
  addPopupOverlay(_x: number, _y: number, _z: number, text: string | number, color = '#ffffff', ttl = 3.5) {
    this.gameState.pushMessage(String(text), color, ttl);
  }

  updatePopupOverlays(dt: number, playerVelX: number, playerVelZ: number) {
    this.popupOverlays.updatePopupOverlays(dt, playerVelX, playerVelZ, this.activeCamera);
  }

  clearPopupOverlays() {
    this.popupOverlays.clearPopupOverlays();
  }
}
