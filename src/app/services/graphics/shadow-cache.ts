import * as THREE from 'three';
import { perfBegin, perfEnd } from '../../models/perf-probe';
import { SHADOW_PROXY } from '../vehicles/shadow-proxy';
import type { ChunkViewCull } from './chunk-view-cull';

/** Scene children flagged with this userData key hold only geometry that never moves (city chunks). */
export const STATIC_SHADOW = 'staticShadow';

let staticEdited = false;

/** Call when something inside a static root changes (a prop knocked down, detail instances toggled). */
export function markStaticShadowDirty(): void {
  staticEdited = true;
}

/**
 * Splits the sun's shadow map in two: static casters (city chunks) are rendered only when the light
 * moves or the set of chunks changes, and kept in a depth copy; every frame the copy is restored and
 * only the dynamic casters (vehicles, props, signals) are drawn on top. Same map, same light matrix,
 * same texels, so the shadows look exactly as before.
 */
export class ShadowCache {
  private cache: THREE.WebGLRenderTarget | null = null;
  private lightKey = '';
  private staticKey = '';
  private readonly hidden: THREE.Object3D[] = [];
  private readonly statics: THREE.Object3D[] = [];

  install(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, gameScene: THREE.Scene, viewCull: ChunkViewCull): void {
    const shadowMap = renderer.shadowMap;
    const render = shadowMap.render.bind(shadowMap);
    const clear = renderer.clear.bind(renderer);

    shadowMap.render = (lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void => {
      if (scene !== gameScene || !shadowMap.enabled) {
        render(lights, scene, camera);
        return;
      }
      if (!shadowMap.autoUpdate && !shadowMap.needsUpdate) return;
      viewCull.reveal();
      this.showProxies(scene, true);
      try {
        this.collectStatics(scene);
        const map = sun.shadow.map;
        const fresh = this.staticDirty(sun) || staticEdited || !map || !this.cache
          || this.cache.width !== map.width || this.cache.height !== map.height;

        if (fresh) {
          const start = perfBegin();
          this.setVisible(scene, o => !this.isStatic(o));
          shadowMap.needsUpdate = true;
          render(lights, scene, camera);
          this.restore();
          if (!sun.shadow.map) return;
          this.storeStatic(renderer, sun.shadow.map as THREE.WebGLRenderTarget);
          staticEdited = false;
          perfEnd('shadow.static', start);
        }

        const target = sun.shadow.map as THREE.WebGLRenderTarget | null;
        if (!target) return;
        const cache = this.cache!;
        this.setVisible(scene, o => this.isStatic(o));
        // shortcut: relies on WebGLShadowMap clearing the map right before drawing casters (three r185).
        renderer.clear = (color?: boolean, depth?: boolean, stencil?: boolean): void => {
          clear(color, depth, stencil);
          if (renderer.getRenderTarget() !== target) return;
          renderer.copyTextureToTexture(cache.depthTexture!, target.depthTexture!);
          renderer.setRenderTarget(target);
        };
        const start = perfBegin();
        shadowMap.needsUpdate = true;
        render(lights, scene, camera);
        perfEnd('shadow.dynamic', start);
      } finally {
        renderer.clear = clear;
        this.restore();
        this.showProxies(scene, false);
        viewCull.conceal();
      }
    };
  }

  private isStatic(o: THREE.Object3D): boolean {
    return o.userData[STATIC_SHADOW] === true;
  }

  private collectStatics(scene: THREE.Object3D): void {
    this.statics.length = 0;
    for (const c of scene.children) if (this.isStatic(c) && c.visible) this.statics.push(c);
  }

  private staticDirty(sun: THREE.DirectionalLight): boolean {
    const c = sun.shadow.camera;
    const p = sun.position;
    const t = sun.target.position;
    const light = `${p.x},${p.y},${p.z},${t.x},${t.z},${c.left},${c.right},${c.top},${c.bottom},${c.near},${c.far},${sun.shadow.mapSize.x}`;
    const stat = this.statics.map(o => o.id).join(',');
    const dirty = light !== this.lightKey || stat !== this.staticKey;
    this.lightKey = light;
    this.staticKey = stat;
    return dirty;
  }

  private setVisible(scene: THREE.Object3D, hide: (o: THREE.Object3D) => boolean): void {
    for (const c of scene.children) {
      if (!c.visible || (c as THREE.Light).isLight || !hide(c)) continue;
      c.visible = false;
      this.hidden.push(c);
    }
  }

  private restore(): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }

  private showProxies(scene: THREE.Object3D, on: boolean): void {
    for (const c of scene.children) {
      if (this.isStatic(c)) continue;
      c.traverse(o => {
        if (o.name === SHADOW_PROXY) o.visible = on;
      });
    }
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
