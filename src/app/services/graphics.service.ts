import { updateReflectedLights } from './graphics/reflected-lights';
import type { ImpactSite } from './graphics/impact-particles';
import { shadowMode } from './graphics/sun-trial';
import type { IncomingHeadlights } from './graphics/incoming-headlights';
import { renderedYaw } from './graphics/render-interpolator';
import { Injectable, OnDestroy, inject } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../models/constants';
import { QualityLevel } from '../models/types';
import { AssetsService } from './assets.service';
import { GameStateService } from './game-state.service';
import { FallingProps } from './graphics/falling-props';
import { PostProcessingService } from './post-processing.service';
import { GroundAtlasBuilder } from './graphics/ground-atlas';
import { CityBatch, cityBatch } from './graphics/facade-lookup';
import { PILOT_FOG_DENSITY, PILOT_SUN_DIR, makePilotDaylight, pilotRooms, samplePilotDaylight } from '../models/pilot-daylight';
import { waterPhase } from './graphics/water-surface';
import { pilotNightUniforms, updateCityNightMaterials } from './graphics/pilot-night';
import { StationLights } from './graphics/station-lights';
import type { Chunk } from './city/chunk-mesh';
import { perfBegin, perfEnd, perfIsOn, perfRegisterEnvInfo, perfRegisterPixelScale, perfRegisterSceneInfo, type PerfRenderInfo } from '../models/perf-probe';
import { configureTextureAnisotropy } from './graphics/canvas-texture';
import { pilotAsphaltKey, registerPilotMaterials } from './graphics/pilot-art';
import { CornerAwningGeometry } from './graphics/corner-awning-geometry';
import { BatchCuller } from './city/batch-cull';
import { STOP_BAR, SIGNAL, STREET_LAMP } from './graphics/signal-lamp-geometry';
import { envInfo, glInfo, sceneInfo } from './graphics/graphics-telemetry';
import { cappedPixelRatio, renderRatioCap } from './graphics/render-scale';
import { Foliage } from './graphics/foliage';
import { BaseResourcesContext, buildSprites, buildGeos, buildMats, buildSky } from './graphics/base-resources';
import { PixelWheels } from './graphics/pixel-wheels';
import { PixelLife } from './graphics/pixel-life';
import { pixelClock } from './graphics/pixel-coat';
import { maskWheels } from './graphics/ground-light';
import type { ServiceLamp } from './graphics/service-light';
import { PlayerReflections } from './graphics/player-reflections';
import { streetSirens } from './graphics/asphalt-siren';
import { LampHalo } from './graphics/lamp-halo';
import { tailTrails } from './game/dev-trials';
import { camposHaze, mountainWeight, SerraFog } from './graphics/campos-atmosphere';
import { DriveSky } from './graphics/drive-sky';
import { ShadowCache } from './graphics/shadow-cache';
import { ChunkViewCull } from './graphics/chunk-view-cull';
import { followOrigin, pinLightToWorld, renderOrigin, worldOriginUniform } from './graphics/render-origin';
import { haussmannOriginSeed } from './graphics/haussmann-surface';
import { createRenderer, createSceneLights, SunShadowFollow } from './graphics/scene-rig';
import { PopupOverlays } from './graphics/popup-overlays';
import { ParticleFx, type Particle, type WheelSurfaceAt } from './graphics/particle-fx';
import { VehicleContact, visibleParkedCar } from './graphics/vehicle-contact';
import { PlayerMarker } from './graphics/player-marker';
import { SightLines } from './graphics/sight-lines';
import { TrafficTexturePrewarm } from './graphics/traffic-texture-prewarm';
import { warmShadersWith } from './graphics/tile-shaders';
import { drivenAxle, sliding, smokeShare } from '../models/drift-wheelspin';
import type { Vehicle } from '../models/vehicle';
import { CameraRig } from './graphics/camera-rig';

export type { Particle };

@Injectable({ providedIn: 'root' })
export class GraphicsService extends CameraRig implements OnDestroy {
  public tex: Record<string, THREE.Texture> = {};
  public geo: Record<string, THREE.BufferGeometry> = {};
  public mat: Record<string, THREE.Material> = {};
  public matSprite: Record<string, THREE.SpriteMaterial> = {};

  private readonly assets = inject(AssetsService);
  private readonly trafficTexturePrewarm = new TrafficTexturePrewarm();
  readonly post = inject(PostProcessingService);
  protected readonly gameState = inject(GameStateService);
  public skyDome!: THREE.Mesh;
  public skyMat!: THREE.ShaderMaterial;

  public scene!: THREE.Scene;
  private readonly contact = new VehicleContact();
  private readonly playerMarker = new PlayerMarker();
  readonly sightLines = new SightLines();
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private hemiBase = new THREE.Vector3();
  private readonly pixelWheels = new PixelWheels();
  private readonly pixelLife = new PixelLife();
  private readonly reflections = new PlayerReflections(streetSirens);
  readonly searchlight = this.reflections.searchlight;
  private readonly lampHalo = new LampHalo();
  private readonly driveSky = new DriveSky();
  private readonly sunShadow = new SunShadowFollow();
  private shadowViewMoved = false;
  private readonly shadowCache = new ShadowCache();
  private readonly chunkViewCull = new ChunkViewCull();
  readonly batchCull = new BatchCuller();
  floatingOrigin = false;

  protected override get shaking(): number { return this.fx.shaking; }
  private readonly fx = new ParticleFx({
    geo: this.geo,
    mat: this.mat,
    scene: () => this.scene,
  });

  private pixelScale = 1;
  private ratioCap = Infinity;
  private tier: QualityLevel = 'medium';

  readonly cityAtlas = new GroundAtlasBuilder({
    tex: this.tex,
    mat: this.mat,
    renderer: () => this.renderer,
  });

  init(canvas: HTMLCanvasElement, onSceneClick?: (position: THREE.Vector2) => void) {
    const probe = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!probe) {
      throw new Error('WEBGL_UNAVAILABLE');
    }

    this.renderer = createRenderer(canvas);
    this.ratioCap = renderRatioCap(String(glInfo(this.renderer)['renderer'] ?? ''));
    this.renderer.setDrawingBufferSize(window.innerWidth, window.innerHeight, this.pixelRatio());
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
    this.hemiBase.copy(this.hemi.position);

    this.initCamera();

    perfRegisterSceneInfo(() => this.sceneInfo());
    perfRegisterPixelScale((scale) => this.setDebugPixelScale(scale));
    perfRegisterEnvInfo(() => this.envInfo());

    this.bindCameraControls(canvas, onSceneClick);

    this.cityAtlas.buildGroundAtlas();
    buildSprites(this.baseResources);
    buildGeos(this.baseResources);
    buildMats(this.baseResources);
    registerPilotMaterials(this.mat);
    const sky = buildSky();
    this.skyMat = sky.skyMat;
    this.skyDome = sky.skyDome;

    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);
    this.scene.add(this.pixelLife.points);

    this.fx.init();
    this.post.init(this.renderer, this.scene, this.activeCamera);
    warmShadersWith(this.scene, part => this.post.precompile(part, this.activeCamera));
    this.lampHalo.mount(this.scene);
    this.initPopupContainer();
    this.setQuality('low');
  }

  setAnimationLoop(callback: ((time: number) => void) | null) {
    this.renderer?.setAnimationLoop(callback);
  }

  precompile(root: THREE.Object3D, camera: THREE.Camera): Promise<void> {
    return this.post.precompile(root, camera);
  }

  prewarmTrafficTextures(vehicles: readonly Vehicle[] | THREE.Texture, stillLoading: () => boolean): Promise<void> {
    return this.trafficTexturePrewarm.upload(this.renderer, vehicles, stillLoading);
  }

  cityBatch(key: string): CityBatch {
    return cityBatch(this.cityAtlas, key);
  }

  fluxFlames(x: number, y: number, z: number, angle: number, groundY: number) {
    this.fx.fluxFlames(x, y, z, angle, groundY);
  }

  /** What the last picture showed, for the photo mode to draw again. */
  shot: Parameters<GraphicsService['render']> = [];

  render(dt: number = 0.016, vehicle: Vehicle | null = null, traffic?: readonly Vehicle[], police?: readonly Vehicle[],
      incoming?: IncomingHeadlights, parked?: Vehicle, services: readonly ServiceLamp[] = []) {
    this.shot = [dt, vehicle, traffic, police, incoming, parked, services];
    const anime = this.post.enabled && this.post.visualStyle() === 'anime';
    const subject = vehicle ?? (anime ? visibleParkedCar(parked, this.scene) : null);
    this.shadowCache.setVehicle(subject?.mesh?.visible && subject.mesh.parent === this.scene ? subject : null);
    this.shadowCache.traffic.setSources(traffic, police);
    this.foliageTime.value += dt;
    pixelClock.value = this.foliageTime.value;
    const fog = this.scene.fog;
    const challenge = fog instanceof SerraFog;
    this.driveSky.prepare(this.activeCamera, this.skyDome, this.skyMat, this.foliageTime.value,
      challenge ? 1 : mountainWeight(this.camFocus.x, this.camFocus.z), challenge, fog?.color, anime ? this.sun : undefined);
    if (anime) this.speed.overcast(this.sun);
    this.speed.frame(this.scene, this.activeCamera as THREE.PerspectiveCamera, this.chaseView ? null : this.camFocus, this.activeCamera === this.camHood ? this.camHood : undefined, this.post, this._daylight.street, dt, vehicle, traffic, police);
    waterPhase.value = (this.foliageTime.value / 128) % 1;
    this.fx.tires.light(this.sun, this.hemi);
    const probe = perfIsOn();
    this.renderer.info.autoReset = !probe;
    if (probe) this.renderer.info.reset();
    const cullStart = perfBegin();
    this.batchCull.tick(this.renderer, this.activeCamera, this.sun.shadow.camera, renderOrigin, this.shadowViewMoved);
    perfEnd('gfx.cull', cullStart);
    this.shadowViewMoved = false;
    const drawStart = perfBegin();
    const pixelArt = this.post.enabled && this.post.pixelArt();
    this.chunkViewCull.hide(this.scene, this.activeCamera, this.chaseView ? undefined : this.camFocus, pixelArt, anime, this.camHood?.rear.views);
    try {
      const focus = vehicle?.mesh.position ?? this.camFocus;
      const distance = !vehicle && subject ? subject.mesh.position.distanceToSquared(focus) : 0;
      updateReflectedLights(this.scene, focus, anime);
      this.reflections.focus.copy(focus);
      this.reflections.service.update(services, focus);
      this.reflections.siren.update(police, focus, this.scene);
      this.camHood?.look(this.scene, focus, dt, this.reflections.siren, incoming);
      if (subject) maskWheels(subject.wheels);
      this.contact.begin(this.scene);
      this.contact.add(subject, distance);
      this.lampHalo.begin(anime);
      if (distance < 64 ** 2) this.lampHalo.add(subject, this.activeCamera, this.tier === 'low', 1 - THREE.MathUtils.smoothstep(distance, 42 ** 2, 64 ** 2));
      const trails = tailTrails();
      if (!trails) this.lampHalo.streak(vehicle, this.post.speedBlurLevel());
      // From inside the car its own trail would only fill the mirrors.
      this.lampHalo.follow(trails && this.activeCamera !== this.camHood ? vehicle : null, dt, this._daylight.street);
      this.reflections.applyPlayer(distance < 42 ** 2 ? subject : null, this.skyMat, anime, incoming);
      if (vehicle && pixelArt) this.pixelWheels.apply(vehicle.wheels, this.skyMat);
      this.pixelLife.update(pixelArt, this.camFocus);
      this.trafficEffects(traffic, vehicle, pixelArt, anime);
      this.trafficEffects(police, vehicle, pixelArt, anime);
      this.contact.submit();
      this.lampHalo.submit(this.scene);
      this.post.render(dt, this.camHood?.rear.job(this.renderer, this.scene, this.chunkViewCull));
    } finally {
      if (anime) this.sun.intensity = this._daylight.sunPower;
      this.pixelWheels.restore();
      this.reflections.restore();
      this.chunkViewCull.show();
    }
    perfEnd('gfx.draw', drawStart);
    this.spawnViewReady = true;
  }

  private trafficEffects(cars: readonly Vehicle[] | undefined, player: Vehicle | null, pixelArt: boolean, anime: boolean): void {
    if (!cars) return;
    const focus = player?.mesh.position ?? this.camFocus;
    for (const car of cars) {
      const mesh = car.mesh;
      if (!mesh?.visible || mesh.parent !== this.scene || mesh === player?.mesh || !car.body?.visible) continue;
      const p = mesh.position;
      const distance = p.distanceToSquared(focus);
      if (distance >= 64 ** 2 || !(this.batchCull.inView(p.x, p.y, p.z, car.spec.len) || this.camHood?.rear.sees(p, car.spec.len))) continue;
      maskWheels(car.wheels);
      if (distance < 42 ** 2) {
        this.contact.add(car, distance);
        this.reflections.apply(car.body, this.skyMat, undefined, anime ? 'driver' : undefined, car);
        if (pixelArt) this.pixelWheels.apply(car.wheels, this.skyMat);
      }
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 42 ** 2, 64 ** 2);
      this.lampHalo.add(car, this.activeCamera, this.tier === 'low', fade);
    }
  }

  /** Ground point (x, z) in the last frame's camera view, grown by `margin` metres. */
  inView(x: number, z: number, margin: number, y = this.camFocus.y, beforeCut = false): boolean {
    return this.batchCull.inView(x, y, z, margin, beforeCut);
  }

  ngOnDestroy(): void { this.pixelWheels.dispose(); this.pixelLife.dispose(); this.reflections.dispose(); this.lampHalo.dispose(); this.contact.dispose(); }

  get renderInfo(): PerfRenderInfo | null { return this.renderer?.info ?? null; }

  private readonly stationLights = new StationLights();
  private readonly _daylight = makePilotDaylight();
  private readonly _sunDir = { ...PILOT_SUN_DIR };
  private readonly _bgColor = new THREE.Color();

  updateSky(gameTime: number, x: number, z: number, chunks: ReadonlyMap<string, Chunk>) {
    const d = samplePilotDaylight(gameTime, this._daylight);
    this._bgColor.setHex(d.background);
    const anime = this.post.enabled && this.post.visualStyle() === 'anime';
    this.driveSky.update(gameTime, this.skyMat, this._bgColor, anime ? d : undefined);
    this.driveSky.lighting(gameTime, this._sunDir, anime, shadowMode());
    this.scene.background = this._bgColor;
    if (this.scene.fog instanceof THREE.FogExp2 && !(this.scene.fog instanceof SerraFog)) {
      camposHaze(this.scene.fog, this._bgColor, mountainWeight(x, z), d.street, z);
    }
    this.hemi.color.setHex(d.sky);
    this.hemi.groundColor.setHex(d.ground);
    this.hemi.intensity = d.ambient;
    this.sun.color.setHex(d.sun);
    this.sun.intensity = d.sunPower;
    this.sun.shadow.intensity = 1;
    this.sun.shadow.radius = 2;
    pilotNightUniforms.uRooms.value = pilotRooms(gameTime);
    pilotNightUniforms.uStreet.value = d.street;
    updateCityNightMaterials(this.mat, d.street);
    this.stationLights.update(this.scene, d.street, x, z, chunks);
    this.setNight(d.street);
    this.post.setNight(d.street);
  }

  updatePlayerMarker(dt: number, visible: boolean, x: number, topY: number, z: number): void {
    const third = this.chaseView;
    const show = visible && (!third || this.gameState.thirdPersonMarker());
    this.playerMarker.update(this.scene, dt, show, x, topY, z, third ? 7 : this.camD * this.userZoomMult);
  }

  updateCamera(dt: number, px: number, pz: number, vx: number, vz: number, onFoot: boolean, angle = 0, py = 0, shadowGroundY = 0, menu = false, car?: Vehicle) {
    if (this.floatingOrigin && followOrigin(renderOrigin, px, pz)) this.rebase();
    this.followPlayer(dt, px, pz, vx, vz, onFoot, angle, py, shadowGroundY, menu, car);

    const mode = shadowMode();
    const shadowView = this.activeCamera === this.camIso ||
      (mode === 'fixed' && !this.chaseView) ? this.camIso : undefined;
    const direction = mode === 'dynamic' || mode === 'hybrid' ? this._sunDir : PILOT_SUN_DIR;
    if (this.sunShadow.update(this.sun, this.renderer, direction, px, pz, shadowView, shadowGroundY, mode === 'dynamic')) {
      this.shadowViewMoved = true;
    }
  }

  private rebase(): void {
    this.scene.position.set(-renderOrigin.x, 0, -renderOrigin.z);
    this.scene.updateMatrix();
    this.shadowCache.rebase(this.scene, this.chunkViewCull);
    pinLightToWorld(this.hemi, this.hemiBase, renderOrigin);
    worldOriginUniform.value.set(renderOrigin.x, 0, renderOrigin.z, haussmannOriginSeed(renderOrigin.x, renderOrigin.z));
    this.scene.updateMatrixWorld(true);
    this.sun.shadow.updateMatrices(this.sun);
    this.batchCull.releaseView();
    this.shadowViewMoved = true;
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
    for (const painted of this.cityAtlas.paintedMats) painted.emissiveIntensity = n * 1.5;
  }

  shadowsEnabled(): boolean {
    return this.renderer.shadowMap.enabled;
  }

  setDebugPixelScale(scale: number): void {
    this.pixelScale = scale > 0 ? scale : 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.post.setSize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio());
  }

  protected pixelRatio(): number {
    const Q = CONFIG.QUALITY[this.tier] ?? CONFIG.QUALITY.medium;
    const ratio = Math.min(Math.min(window.devicePixelRatio, 2) * Q.pixelRatio, this.ratioCap) * this.pixelScale;
    return cappedPixelRatio(window.innerWidth, window.innerHeight, ratio);
  }

  private envInfo(): Record<string, unknown> {
    return envInfo({ renderer: this.renderer, tier: this.tier });
  }

  private sceneInfo(): Record<string, unknown> {
    return sceneInfo({ renderer: this.renderer, scene: this.scene, tier: this.tier, pixelScale: this.pixelScale });
  }

  setQuality(q: QualityLevel) {
    const Q = CONFIG.QUALITY[q] ?? CONFIG.QUALITY.medium;
    this.tier = q;
    this.fx.quality = Q.particles;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.shadowCache.setQuality(this.renderer.shadowMap, this.sun, q);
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

  impact(site: ImpactSite): void {
    this.fx.impact(site);
  }

  sparks(x: number, z: number, hex?: number, power?: number) {
    this.fx.sparks(x, z, hex, power);
  }

  smoke(x: number, z: number) {
    this.fx.smoke(x, z);
  }

  engineSmoke(x: number, y: number, z: number, isFire = false, vx = 0, vz = 0) {
    this.fx.engineSmoke(x, y, z, isFire, vx, vz);
  }

  nitroJet(anchor: THREE.Object3D, x: number, y: number, z: number, slot: number, aim?: THREE.Vector3, size = 1) {
    this.fx.nitroJet(anchor, x, y, z, slot, aim, size);
  }

  nitroSmoke(x: number, y: number, z: number, direction: THREE.Vector3, speed: number, scale = 1): void {
    this.fx.nitroSmoke(x, y, z, direction, speed, scale);
  }

  debris(x: number, z: number, power?: number) {
    this.fx.debris(x, z, power);
  }

  pickupBurst(x: number, z: number, hex: number) {
    this.fx.pickupBurst(x, z, hex);
  }

  driftMarks(car: Vehicle, surfaceAt: WheelSurfaceAt, shown?: THREE.Group): void {
    if (!sliding(car)) return this.fx.endWheelMarks();
    this.fx.tires.feed = smokeShare(car);
    this.fx.wheelMarks(shown?.position.x ?? car.pos.x, shown?.position.z ?? car.pos.y, shown ? renderedYaw(shown) : car.angle, car.wheelbase, car.spec.wid * .84, surfaceAt, car.suspension, car.drifting ? undefined : front => car.rearLocked ? !front : drivenAxle(car.spec.drivetrain, front));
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
