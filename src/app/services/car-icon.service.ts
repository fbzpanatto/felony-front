import { Injectable, signal } from '@angular/core';
import * as THREE from 'three';
import { VehicleFactoryService } from './vehicle-factory.service';
import { Vehicle } from '../models/vehicle';
import { VehicleType } from '../models/types';
import { CONFIG } from '../models/constants';

@Injectable({ providedIn: 'root' })
export class CarIconService {
  private cache = new Map<string, string>();
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  
  private readonly BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  public readonly iconRendered = signal<number>(0);
  private renderQueue: { vType: VehicleType, color: number, key: string }[] = [];
  private isRendering = false;

  constructor(private vf: VehicleFactoryService) {}

  private initEngine() {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(128, 128);
    // No setPixelRatio to keep it small and fast.
    
    this.scene = new THREE.Scene();
    
    const amb = new THREE.AmbientLight(0xffffff, 1.2);
    const dir = new THREE.DirectionalLight(0xffffff, 1.8);
    dir.position.set(5, 8, 5);
    const fill = new THREE.DirectionalLight(0xffffff, 0.8);
    fill.position.set(-5, 3, -5);
    this.scene.add(amb, dir, fill);
    
    this.camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 100);
    this.camera.position.set(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[1], CONFIG.CAM_ISO_OFFSET[2]); // Isometric view
    this.camera.lookAt(0, 0, 0);
  }

  getIcon(vType: VehicleType, color: number = 0xe82c2c): string {
    const key = `${vType}_${color}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    
    this.cache.set(key, this.BLANK);
    this.renderQueue.push({ vType, color, key });
    
    if (!this.isRendering) {
      this.isRendering = true;
      requestAnimationFrame(() => this.processQueue());
    }
    
    return this.BLANK;
  }

  private async processQueue() {
    if (this.renderQueue.length === 0) {
      this.isRendering = false;
      return;
    }
    
    const task = this.renderQueue.shift()!;
    this.initEngine();
    
    const v = new Vehicle('traffic', task.vType, task.color);
    this.vf.createMesh(v, this.scene!);
    // GLB bodies attach in a promise callback registered by createMesh; awaiting after it lets that callback run first.
    await this.vf.glbReady(task.vType);
    
    const s = Math.max(1, v.spec.len / 4);
    this.camera!.left = -2.1 * s;
    this.camera!.right = 2.1 * s;
    this.camera!.top = 2.1 * s;
    this.camera!.bottom = -2.1 * s;
    this.camera!.updateProjectionMatrix();

    this.renderer!.render(this.scene!, this.camera!);
    const dataUrl = this.renderer!.domElement.toDataURL('image/png');
    this.cache.set(task.key, dataUrl);
    this.iconRendered.update(v => v + 1);
    
    // `Vehicle.dispose` descarta só o que é do veículo (o material do corpo agora é
    // compartilhado pela fábrica e não pode ser descartado por quem usou).
    v.dispose(this.scene!);
    
    requestAnimationFrame(() => this.processQueue());
  }
}
