import { Injectable, signal } from '@angular/core';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getMaxAniso } from './graphics/canvas-texture';

@Injectable({ providedIn: 'root' })
export class AssetsService {
  public readonly ready = signal(false);
  public readonly progress = signal(0);

  private manager = new THREE.LoadingManager();
  private gltfLoader!: GLTFLoader;
  private ktx2Loader!: KTX2Loader;
  private dracoLoader!: DRACOLoader;
  private textureLoader!: THREE.TextureLoader;
  private hdrLoader!: HDRLoader;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private readonly texCache = new Map<string, Promise<THREE.Texture>>();

  init(renderer: THREE.WebGLRenderer): void {
    this.manager.onProgress = (_url, loaded, total) => {
      this.progress.set(total > 0 ? loaded / total : 0);
    };
    this.manager.onLoad = () => this.ready.set(true);

    this.dracoLoader = new DRACOLoader(this.manager);
    this.dracoLoader.setDecoderPath('draco/');
    this.dracoLoader.preload();

    this.ktx2Loader = new KTX2Loader(this.manager);
    this.ktx2Loader.setTranscoderPath('basis/');
    this.ktx2Loader.detectSupport(renderer);

    this.gltfLoader = new GLTFLoader(this.manager);
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.textureLoader = new THREE.TextureLoader(this.manager);
    this.hdrLoader = new HDRLoader(this.manager);
  }

  loadModel(url: string): Promise<GLTF> {
    const cached = this.gltfCache.get(url);
    if (cached) return cached;
    const task = this.gltfLoader.loadAsync(url);
    this.gltfCache.set(url, task);
    return task;
  }

  loadTexture(url: string): Promise<THREE.Texture> {
    const cached = this.texCache.get(url);
    if (cached) return cached;

    const maxAniso = getMaxAniso();
    let task: Promise<THREE.Texture>;
    if (url.endsWith('.ktx2')) {
      task = this.ktx2Loader.loadAsync(url).then((t) => {
        t.anisotropy = maxAniso;
        return t;
      });
    } else {
      task = this.textureLoader.loadAsync(url).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAniso;
        return t;
      });
    }
    this.texCache.set(url, task);
    return task;
  }

  async applyEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hdriUrl?: string, envScene?: THREE.Scene): Promise<void> {
    if (!this.pmrem) return;
    this.disposeEnvironment();

    if (hdriUrl) {
      try {
        const hdr = await this.hdrLoader.loadAsync(hdriUrl);
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        this.envRT = this.pmrem.fromEquirectangular(hdr);
        hdr.dispose();
        scene.environment = this.envRT.texture;
        scene.environmentIntensity = 1.0;
        return;
      } catch {
        this.envRT = null;
      }
    }

    if (envScene) {
      this.envRT = this.pmrem.fromScene(envScene, 0.04);
      scene.environment = this.envRT.texture;
      scene.environmentIntensity = 0.8;
      this.ready.set(true);
      return;
    }

    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 0.32;
    this.ready.set(true);
  }

  private disposeEnvironment(): void {
    if (!this.envRT) return;
    this.envRT.dispose();
    this.envRT = null;
  }

  dispose(): void {
    this.disposeEnvironment();
    this.pmrem?.dispose();
    this.pmrem = null;
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
    this.gltfCache.clear();
    this.texCache.clear();
  }
}