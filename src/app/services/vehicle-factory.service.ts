import { SuspensionService } from './suspension.service';
import { DamagePrewarm } from './vehicles/damage-prewarm';
import { BavarianPrewarm } from './vehicles/bavarian-prewarm';
import { prepareDamage, supportsPanelDamage } from '../models/paint-scuffs';
import { receiveHeadlights } from './places/campos-town/town-headlights';
import { preloadTruckCab } from './vehicles/stylized/truck/glb';
import { prepareTrafficLod, supportsTrafficLod } from './vehicles/traffic-lod';
import {Injectable, OnDestroy} from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { VehicleType } from '../models/types';
import { Vehicle } from '../models/vehicle';
import { disposeSemiLiveryMaterials } from './vehicles/liveries/semi';
import {
  PrewarmTarget, buildPrewarmTargets, colorFor, randomTrafficType, variantFor,
} from './vehicles/factory/vehicle-mix';
import { wheelSlotsFor } from './vehicles/factory/wheels';
import { mountExhaust } from './vehicles/exhaust-pipes';
import { attachDecals } from './vehicles/factory/decals';
import { attachBeam, attachBlinkers, attachRigSirenGlow, attachSiren } from './vehicles/factory/lights';
import { disposeAllStylizedRigAssets, getStylizedRigModule } from './vehicles/stylized/registry';
import { buildSemiTrailerRig } from './vehicles/stylized/semi/rig';
import { StylizedRigModule, StylizedRigRefs } from './vehicles/stylized/types';
import { applyNight, createBaseMaterials } from './vehicles/factory/vehicle-materials';

@Injectable({
  providedIn: 'root'
})
export class VehicleFactoryService implements OnDestroy {
  readonly damagePrewarm = new DamagePrewarm();
  readonly bavarianPrewarm = new BavarianPrewarm();
  private geoCache = new Map<string, THREE.BufferGeometry>();
  public lampMatHead!: THREE.MeshStandardMaterial;
  public lampMatTail!: THREE.MeshStandardMaterial;
  public lampMatBrake!: THREE.MeshBasicMaterial;

  public lampMatBlinker!: THREE.MeshBasicMaterial;
  public sirenBMat!: THREE.MeshBasicMaterial;

  constructor(private graphics: GraphicsService, private readonly suspension: SuspensionService = new SuspensionService()) {}

  init() {
    const base = createBaseMaterials();
    this.lampMatHead = base.lampMatHead;
    this.lampMatTail = base.lampMatTail;
    this.lampMatBrake = base.lampMatBrake;

    this.lampMatBlinker = base.lampMatBlinker;
    this.sirenBMat = base.sirenBMat;
  }

  ngOnDestroy() {
    this.dispose();
  }

  randomTrafficType(hour?: number): VehicleType {
    return randomTrafficType(Math.random(), hour);
  }

  public variantFor(type: VehicleType): number {
    return variantFor(type);
  }

  public colorFor(type: VehicleType): number {
    return colorFor(type);
  }

  private alvosDePrewarm(): PrewarmTarget[] {
    return buildPrewarmTargets();
  }

  async glbReady(type: VehicleType): Promise<void> {
    await getStylizedRigModule(type)?.ready?.().catch(() => undefined);
  }

  async prewarmAllAsync(
    scene: THREE.Scene,
    camera: THREE.Camera,
    graphics: GraphicsService,
    onProgresso?: (feito: number, total: number) => void,
    msPorQuadro = 12,
  ): Promise<void> {
    const alvos = this.alvosDePrewarm();
    const rigs = new Set(alvos.map(target => target.type));
    await Promise.all([...Array.from(rigs, type => this.glbReady(type)), preloadTruckCab()]);
    const anime = graphics.post.enabled && graphics.post.visualStyle() === 'anime';
    const warmGroup = new THREE.Group();
    // Patrol sprites dispose their private materials with the temporary rigs.
    warmGroup.add(new THREE.Sprite(graphics.matSprite['glow']));
    const warmVehicles: Vehicle[] = [];
    this.bavarianPrewarm.reset();
    let deferred: Vehicle | undefined;

    let i = 0;
    while (i < alvos.length) {
      const inicioDoQuadro = performance.now();
      do {
        const alvo = alvos[i];
        const warm = new Vehicle(alvo.police ? 'police' : 'traffic', alvo.type, alvo.color, {
          variant: alvo.variant,
          liveryId: alvo.liveryId,
          police: alvo.police,
        });
        try {
          this.createMesh(warm, warmGroup as unknown as THREE.Scene);
          warmVehicles.push(warm);
          // Each instance attaches its paint asynchronously, even with a cached GLB.
          await this.glbReady(alvo.type);
          const sampleMap = this.bavarianPrewarm.capture(warm);
          if (sampleMap) deferred = warm;
          this.damagePrewarm.prepare(warm, graphics.skyMat, anime, warmGroup, sampleMap);
        } catch (e) {
          console.warn(`[VehicleFactoryService] prewarm falhou para ${alvo.type}/${alvo.color.toString(16)}:`, e);
        }
        i++;
        if (onProgresso) onProgresso(i, alvos.length);
      } while (i < alvos.length && performance.now() - inicioDoQuadro < msPorQuadro);

      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    await Promise.all([
      graphics.precompile(warmGroup, camera),
      graphics.prewarmTrafficTextures(warmVehicles.filter(car => car !== deferred), () => true),
    ]);

    for (const v of warmVehicles) {
      try { v.dispose(warmGroup as unknown as THREE.Scene); } catch { }
    }

    console.log(`[VehicleFactoryService] pré-aquecidas ${alvos.length} combinações de carro `
      + `(antes eram 31 de 1.488 — ver o relatório de desempenho).`);
  }

  dispose(): void {
    this.bavarianPrewarm.reset();
    this.damagePrewarm.dispose();
    disposeAllStylizedRigAssets();
    disposeSemiLiveryMaterials();
  }

  public sharedFunction(v: Vehicle) {
    v.mesh.add(v.body);
    receiveHeadlights(v.body);
  }

  attachCivilianSiren(v: Vehicle): void {
    if (!v.body || v.sirenR || v.role !== 'police') return;
    v.body.updateWorldMatrix(true, true);
    const origin = v.body.localToWorld(new THREE.Vector3(0, v.spec.hgt + 5, -0.15));
    const down = new THREE.Vector3(0, -1, 0).transformDirection(v.body.matrixWorld);
    const ray = new THREE.Raycaster(origin, down);
    const meshes: THREE.Mesh[] = [];
    v.body.traverseVisible(part => { if (part instanceof THREE.Mesh) meshes.push(part); });
    const roof = ray.intersectObjects(meshes, false)[0];
    attachSiren(v, this.graphics, this.sirenBMat, roof ? v.body.worldToLocal(roof.point).y : undefined);
  }

  private attachRigSirens(v: Vehicle, refs: StylizedRigRefs): void {
    if (v.role !== 'police') return;
    const { sirenR, sirenB } = refs;
    if (!sirenR || !sirenB) {
      attachSiren(v, this.graphics, this.sirenBMat);
      return;
    }
    v.sirenR = sirenR;
    v.sirenB = sirenB;
    attachRigSirenGlow(v, this.graphics, new THREE.Vector3(0, v.spec.hgt, -0.15));
  }

  private createRigMesh(v: Vehicle, scene: THREE.Scene, module: StylizedRigModule): void {
    const rig = module.build({
      spec: { len: v.spec.len, wid: v.spec.wid, hgt: v.spec.hgt },
      slots: wheelSlotsFor(v.type, v.spec),
      lamps: { head: this.lampMatHead, tail: this.lampMatTail, blinker: this.lampMatBlinker },
      sirens: { sirenR: this.graphics.mat['neonRed'], sirenB: this.sirenBMat },
      bodyColor: v.color,
    });
    const refs = rig.refs;

    v.mesh = new THREE.Group();
    v.body = rig.root;
    mountExhaust(v.type, v.body);
    v.wheels = refs.wheels;
    v.frontWheelPivots = refs.frontWheelPivots;
    v.headLamp = refs.headLamp;
    v.tailLamp = refs.tailLamp;
    v.reverseLamp = refs.reverseLamp;

    this.sharedFunction(v);

    this.attachRigSirens(v, refs);

    if (module.hideOriginalBlinkers && refs.blinkerL && refs.blinkerR) {
      v.blinkerL = refs.blinkerL;
      v.blinkerR = refs.blinkerR;
    } else {
      attachBlinkers(v, this.graphics, this.lampMatBlinker);
    }

    attachDecals(v, this.geoCache);
    attachBeam(v, this.graphics);

    scene.add(v.mesh);
    // Chassi passa a balançar sobre as rodas (ver `Vehicle.rigSuspension`).
    this.suspension.mount(v);
    v.rigSuspension();
    if (v.role === 'player' && supportsPanelDamage(v)) {
      const mesh = v.mesh;
      void module.ready?.().then(() => {
        if (v.mesh === mesh) prepareDamage(v);
      }).catch(error => console.warn('Vehicle damage preparation failed', error));
    }
    if (v.role !== 'player') this.prepareRigTrafficLod(v, module);
  }

  private prepareRigTrafficLod(v: Vehicle, module?: StylizedRigModule): void {
    if (!supportsTrafficLod(v.type)) return;
    const ready = module?.ready?.();
    void (ready ? ready.then(() => prepareTrafficLod(v)) : prepareTrafficLod(v)).catch(error => {
      console.warn('[VehicleFactoryService] traffic LOD unavailable', v.type, error);
    });
  }

  public createTrailerMesh(v: Vehicle, scene: THREE.Scene): void {
    const rig = buildSemiTrailerRig({ head: this.lampMatHead, tail: this.lampMatTail, blinker: this.lampMatBlinker });
    v.mesh = new THREE.Group();
    v.body = rig.root;
    v.wheels = rig.wheels;
    v.frontWheelPivots = [];
    v.tailLamp = rig.tailLamp;
    v.reverseLamp = rig.reverseLamp;
    v.blinkerL = rig.blinkerL;
    v.blinkerR = rig.blinkerR;
    this.sharedFunction(v);
    attachDecals(v, this.geoCache);
    scene.add(v.mesh);
    this.suspension.mount(v);
    v.rigSuspension();
    this.prepareRigTrafficLod(v);
  }

  public createMesh(v: Vehicle, scene: THREE.Scene) {
    const rigModule = getStylizedRigModule(v.type);
    if (!rigModule) throw new Error(`No vehicle rig registered for ${v.type}`);
    this.createRigMesh(v, scene, rigModule);
  }

  public setNight(isNight: boolean, headlampsOn: boolean = false, level = 1) {
    applyNight(this.lampMatHead, this.lampMatTail, headlampsOn, level);
  }
}
