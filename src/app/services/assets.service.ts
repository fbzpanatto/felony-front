import { Injectable, signal } from '@angular/core';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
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

    this.textureLoader = new THREE.TextureLoader(this.manager);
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

  dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
    this.gltfCache.clear();
    this.texCache.clear();
  }
}