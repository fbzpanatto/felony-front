import * as THREE from 'three';
import { TrafficShadows } from './traffic-shadows';
import { CONFIG } from '../../models/constants';
import type { QualityLevel } from '../../models/types';
import { perfBegin, perfEnd } from '../../models/perf-probe';
import type { Vehicle } from '../../models/vehicle';
import { attachShadowProxy, setShadowProxiesVisible, shadowProxyId } from '../vehicles/shadow-proxy';
import { canopyShadowMaterial } from './canopy-shadow';
import type { ChunkViewCull } from './chunk-view-cull';

export const STATIC_SHADOW = 'staticShadow';

let staticRevision = 0;

export function markStaticShadowDirty(): void {
  staticRevision++;
}

export class ShadowCache {
  readonly traffic = new TrafficShadows();
  private readonly pass = new THREE.Scene();
  private readonly roots: THREE.Object3D[] = [];
  private readonly lightMatrix = new THREE.Matrix4();
  private revision = -1;
  private rebased = false;
  private illustrated = false;
  private cache: THREE.WebGLRenderTarget | null = null;
  private player: THREE.Group | null = null;
  private readonly shadowFrustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly movingParts: THREE.Object3D[] = [];
  private readonly poses: THREE.Matrix4[] = [];
  private proxy = -1;
  private moved = true;

  setQuality(map: Pick<THREE.WebGLShadowMap, 'enabled' | 'needsUpdate'>, sun: THREE.DirectionalLight, tier: QualityLevel): void {
    const { shadows, shadowMap: size } = CONFIG.QUALITY[tier] ?? CONFIG.QUALITY.medium;
    const resize = sun.shadow.mapSize.width !== size;
    const switched = map.enabled !== shadows || sun.castShadow !== shadows;
    map.enabled = sun.castShadow = shadows;
    if (!switched && !resize && shadows) return;
    this.invalidate();
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    if (shadows) sun.shadow.mapSize.set(size, size);
    map.needsUpdate = shadows;
  }

  setVehicle(vehicle: Vehicle | null): void {
    const root = vehicle?.mesh ?? null;
    if (this.player === root) return;
    this.player = root;
    this.moved = true;
    this.movingParts.length = 0;
    if (vehicle && root) this.movingParts.push(root, vehicle.body, ...vehicle.wheels);
    while (this.poses.length < this.movingParts.length) this.poses.push(new THREE.Matrix4());
    if (vehicle && root) attachShadowProxy(vehicle);
    if (!root || !this.cache) this.invalidate();
  }

  private poseChanged(player: THREE.Group): boolean {
    const proxy = shadowProxyId(player);
    let changed = this.moved || this.proxy !== proxy;
    this.proxy = proxy;
    for (let i = 0; i < this.movingParts.length; i++) {
      const world = this.movingParts[i].matrixWorld;
      if (this.poses[i].equals(world)) continue;
      this.poses[i].copy(world);
      changed = true;
    }
    return changed;
  }

  rebase(scene: THREE.Scene, view: ChunkViewCull): void {
    if (this.revision === staticRevision) view.rebase(scene);
    else view.forget();
    this.rebased = true;
  }

  invalidate(): void {
    this.cache?.dispose();
    this.cache = null;
    this.roots.length = 0;
    this.revision = -1;
  }

  install(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, gameScene: THREE.Scene, viewCull: ChunkViewCull): void {
    const shadowMap = renderer.shadowMap;
    const render = shadowMap.render.bind(shadowMap);
    const clear = renderer.clear.bind(renderer);

    shadowMap.render = (lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void => {
      if (scene !== gameScene) return render(lights, scene, camera);
      if (!shadowMap.enabled || !lights.length) return;
      const player = this.player;
      const lightCamera = sun.shadow.camera;
      this.projection.multiplyMatrices(lightCamera.projectionMatrix, lightCamera.matrixWorldInverse);
      this.shadowFrustum.setFromProjectionMatrix(this.projection, lightCamera.coordinateSystem);
      const trafficMoved = this.traffic.update(scene, player, this.shadowFrustum);
      const dynamic = !!player || this.traffic.count > 0;
      if (this.revision !== staticRevision) viewCull.forget();
      viewCull.reveal();
      try {
        const dirty = this.collectStatics(scene, viewCull) || this.rebased || this.revision !== staticRevision || !sun.shadow.map
          || this.illustrated !== viewCull.anime || !this.lightMatrix.equals(sun.shadow.matrix) || (dynamic !== !!this.cache);
        if (dirty) {
          const start = perfBegin();
          shadowMap.needsUpdate = true;
          canopyShadowMaterial.visible = true;
          render(lights, this.pass, camera);
          if (!sun.shadow.map) return;
          if (dynamic) {
            this.storeStatic(renderer, sun.shadow.map as THREE.WebGLRenderTarget);
            this.moved = true;
          } else {
            this.cache?.dispose();
            this.cache = null;
          }
          this.lightMatrix.copy(sun.shadow.matrix);
          this.illustrated = viewCull.anime;
          this.revision = staticRevision;
          this.rebased = false;
          perfEnd('shadow.static', start);
        }
      } finally {
        this.pass.children.length = 0;
        canopyShadowMaterial.visible = false;
        viewCull.conceal();
      }

      const target = sun.shadow.map as THREE.WebGLRenderTarget | null;
      if (!target || !this.cache) return;
      const playerMoved = player && this.poseChanged(player);
      if (!this.moved && !playerMoved && !trafficMoved) return;
      const cache = this.cache;
      const start = perfBegin();
      // Three clears the target immediately before drawing the moving caster.
      renderer.clear = (color?: boolean, depth?: boolean, stencil?: boolean): void => {
        clear(color, depth, stencil);
        if (renderer.getRenderTarget() !== target) return;
        renderer.copyTextureToTexture(cache.depthTexture!, target.depthTexture!);
        renderer.setRenderTarget(target);
      };
      try {
        if (player) {
          setShadowProxiesVisible(player, true);
          this.pass.children.push(player);
        }
        this.traffic.appendTo(this.pass);
        shadowMap.needsUpdate = true;
        render(lights, this.pass, camera);
        this.moved = false;
      } finally {
        this.pass.children.length = 0;
        if (player) setShadowProxiesVisible(player, false);
        renderer.clear = clear;
        perfEnd('shadow.dynamic', start);
      }
    };
  }

  private collectStatics(scene: THREE.Scene, view: ChunkViewCull): boolean {
    let changed = false;
    for (const root of view.staticRoots(scene)) {
      if (!root.visible || root.userData['noCasters']) continue;
      const bounds = view.boundsOf(root);
      if (!bounds.isEmpty() && !this.shadowFrustum.intersectsBox(bounds)) continue;
      // Borrow the already transformed roots without reparenting them.
      const i = this.pass.children.push(root) - 1;
      if (this.roots[i] !== root) {
        this.roots[i] = root;
        changed = true;
      }
    }
    if (this.roots.length !== this.pass.children.length) changed = true;
    this.roots.length = this.pass.children.length;
    return changed;
  }

  private storeStatic(renderer: THREE.WebGLRenderer, map: THREE.WebGLRenderTarget): void {
    if (!this.cache || this.cache.width !== map.width || this.cache.height !== map.height) {
      this.cache?.dispose();
      const depth = new THREE.DepthTexture(map.width, map.height, THREE.UnsignedIntType);
      depth.format = THREE.DepthFormat;
      this.cache = new THREE.WebGLRenderTarget(map.width, map.height, { depthTexture: depth });
      renderer.initRenderTarget(this.cache);
    }
    renderer.copyTextureToTexture(map.depthTexture!, this.cache.depthTexture!);
  }
}
