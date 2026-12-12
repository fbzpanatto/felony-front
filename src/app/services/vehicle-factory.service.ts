import { preloadTruckCab } from './vehicles/stylized/truck/glb';
import { BUS_GLB } from './vehicles/stylized/bus-glb';
import { VAN_GLB } from './vehicles/stylized/van-glb';
import { KANJO_GLB } from './vehicles/stylized/kanjo-glb';
import { DELTA_GLB } from './vehicles/stylized/delta-glb';
import { BAVARIAN_GLB, ESCORT_GLB, ESPRIT_GLB, HATCH_GLB, KAIDO_GLB, PICKUP_GLB, preloadGlb, SEDAN_GLB, TAXI_GLB, TOFU_GLB } from './vehicles/stylized/kaido/glb';
import { attachShadowProxy } from './vehicles/shadow-proxy';
import { prepareSwatWheelLod, prepareTrafficLod, supportsTrafficLod } from './vehicles/traffic-lod';
import { preloadMotoGlb } from './vehicles/stylized/moto/glb';
import {Injectable, OnDestroy} from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { VehicleType } from '../models/types';
import { Vehicle, VehicleOptions } from '../models/vehicle';
import { disposeSemiLiveryMaterials, generateLiveryTextures as buildLiveryTextures } from './vehicles/liveries';
import { ProceduralVehicleGeneratorService } from './vehicles/procedural-vehicle-generator.service';
import {
  CIVIL_COLOR_MIX, FIXED_COLORS, LIVERY_TYPES, POLICE_PREWARM, PrewarmTarget,
  buildPrewarmTargets, colorFor, randomCivilColor, randomTrafficType, variantFor,
} from './vehicles/factory/vehicle-mix';
import { attachWheelsToVehicle as attachWheels, getSpokedWheelGeo as buildSpokedWheelGeo, wheelSlotsFor } from './vehicles/factory/wheels';
import { DecalContext, attachDecals } from './vehicles/factory/decals';
import { attachBeam, attachBlinkers, attachLamps, attachRigSirenGlow, attachSiren } from './vehicles/factory/lights';
import { disposeAllStylizedRigAssets, getStylizedRigModule } from './vehicles/stylized/registry';
import { buildSemiTrailerRig } from './vehicles/stylized/semi/rig';
import { StylizedRigModule, StylizedRigRefs } from './vehicles/stylized/types';
import { applyNight, createBaseMaterials, disposeLiveryMaterials } from './vehicles/factory/vehicle-materials';

@Injectable({
  providedIn: 'root'
})
export class VehicleFactoryService implements OnDestroy {
  private geoCache = new Map<string, THREE.BufferGeometry>();
  public bodyMat!: THREE.MeshStandardMaterial;
  public paintMat!: THREE.MeshPhysicalMaterial;
  public glassMat!: THREE.MeshPhysicalMaterial;
  public lampMatHead!: THREE.MeshStandardMaterial;
  public lampMatTail!: THREE.MeshStandardMaterial;
  public lampMatBrake!: THREE.MeshBasicMaterial;

  public lampMatBlinker!: THREE.MeshBasicMaterial;
  public sirenBMat!: THREE.MeshBasicMaterial;
  public stripeMat!: THREE.MeshStandardMaterial;


  public readonly CIVIL_COLOR_MIX: ReadonlyArray<readonly [number, number]> = CIVIL_COLOR_MIX;

  public readonly FIXED_COLORS: Readonly<Partial<Record<VehicleType, readonly number[]>>> = FIXED_COLORS;

  public readonly LIVERY_TYPES: Readonly<Partial<Record<VehicleType, number>>> = LIVERY_TYPES;

  public readonly POLICE_PREWARM: ReadonlyArray<readonly [VehicleType, number]> = POLICE_PREWARM;

  constructor(
    private graphics: GraphicsService,
    private proceduralGenerator: ProceduralVehicleGeneratorService,
  ) {}

  init() {
    const base = createBaseMaterials();
    this.bodyMat = base.bodyMat;
    this.paintMat = base.paintMat;
    this.glassMat = base.glassMat;
    this.lampMatHead = base.lampMatHead;
    this.lampMatTail = base.lampMatTail;
    this.lampMatBrake = base.lampMatBrake;

    this.stripeMat = base.stripeMat;
    this.lampMatBlinker = base.lampMatBlinker;
    this.generateLiveryTextures();
  }

  ngOnDestroy() {
    this.dispose();
  }

  private generateLiveryTextures() {
    const tex = buildLiveryTextures();
    this.tofuDecalMat = tex.tofuDecalMat;
    this.shogunDecalMat = tex.shogunDecalMat;
    this.busLiveryMats = tex.busLiveryMats;
    this.bopeMatL = tex.bope.L;
    this.bopeMatR = tex.bope.R;
  }

  public tofuDecalMat!: THREE.MeshStandardMaterial;
  public shogunDecalMat!: THREE.MeshStandardMaterial;
  public busLiveryMats: THREE.MeshStandardMaterial[] = [];
  public bopeMatL!: THREE.MeshStandardMaterial;
  public bopeMatR!: THREE.MeshStandardMaterial;

  randomTrafficType(): VehicleType {
    return randomTrafficType();
  }

  public variantFor(type: VehicleType): number {
    return variantFor(type);
  }

  public randomCivilColor(): number {
    return randomCivilColor();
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
    await Promise.all([KANJO_GLB, BUS_GLB, VAN_GLB, TOFU_GLB, SEDAN_GLB, TAXI_GLB, PICKUP_GLB, HATCH_GLB, ESCORT_GLB, DELTA_GLB, BAVARIAN_GLB, KAIDO_GLB, ESPRIT_GLB].map(preloadGlb).concat(preloadMotoGlb(), preloadTruckCab()));
    const alvos = this.alvosDePrewarm();
    const warmGroup = new THREE.Group();
    const warmVehicles: Vehicle[] = [];
    this.malhasAquecidas.clear();
    this.aquecendo = true;

    let i = 0;
    while (i < alvos.length) {
      const inicioDoQuadro = performance.now();
      do {
        const alvo = alvos[i];
        const warm = new Vehicle('traffic', alvo.type, alvo.color, {
          variant: alvo.variant,
          liveryId: alvo.liveryId,
          police: false,
        });
        try {
          this.createMesh(warm, warmGroup as unknown as THREE.Scene);
          warmVehicles.push(warm);
        } catch (e) {
          console.warn(`[VehicleFactoryService] prewarm falhou para ${alvo.type}/${alvo.color.toString(16)}:`, e);
        }
        i++;
        if (onProgresso) onProgresso(i, alvos.length);
      } while (i < alvos.length && performance.now() - inicioDoQuadro < msPorQuadro);

      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    this.aquecendo = false;

    try {
      graphics.precompile(warmGroup, camera);
    } catch (e) {
      console.warn('[VehicleFactoryService] precompile consolidado falhou:', e);
    }

    await graphics.prewarmTrafficTextures(warmVehicles, () => true);

    for (const v of warmVehicles) {
      try { v.dispose(warmGroup as unknown as THREE.Scene); } catch { }
    }

    console.log(`[VehicleFactoryService] pré-aquecidas ${alvos.length} combinações de carro `
      + `(antes eram 31 de 1.488 — ver o relatório de desempenho).`);
  }

  private malhasAquecidas = new Set<string>();
  private malhasAvisadas = new Set<string>();
  private aquecendo = false;

  private getSpokedWheelGeo(): THREE.BufferGeometry {
    return buildSpokedWheelGeo(this.geoCache, this.graphics);
  }

  dispose(): void {
    disposeLiveryMaterials(this);
    disposeAllStylizedRigAssets();

    this.busLiveryMats = [];
    disposeSemiLiveryMaterials();
  }

  public attachWheelsToVehicle(v: Vehicle) {
    attachWheels(v, this.geoCache, this.graphics, this.bodyMat);
  }

  public getGeo(kind: 'body' | 'front' | 'rear' | 'stripe' | 'glass', type: VehicleType, color: number, opt: VehicleOptions) {
    let key: string;
    if (kind === 'body') {
      key = `body|${type}|${color}|${opt.trim || 0}|${opt.variant || 0}`;
    } else {
      key = `${kind}|${type}`;
    }

    let g = this.geoCache.get(key);
    if (!g) {
      if (kind === 'body') {
        if (this.aquecendo) this.malhasAquecidas.add(key);
        else if (!this.malhasAquecidas.has(key) && !this.malhasAvisadas.has(key)) {
          this.malhasAvisadas.add(key);
          console.warn(
            `[VehicleFactoryService] malha de carro montada EM JOGO (não pré-aquecida): ${key}. `
            + 'Isso custa um engasgo. Se for mecânica nova (cor/variação/carroceria), ela entra '
            + 'em FIXED_COLORS/CIVIL_COLOR_MIX ou no prewarmAllAsync.',
          );
        }
      }
      g = kind === 'body'
        ? this.proceduralGenerator.buildBodyMesh(type, color, opt)
        : (kind === 'stripe' ? this.proceduralGenerator.buildStripesMesh(type)
          : (kind === 'glass' ? this.proceduralGenerator.buildGlassMesh(type) : this.proceduralGenerator.buildLampsMesh(type, kind === 'rear')));
      this.geoCache.set(key, g);
    }
    return g;
  }

  public sharedFunction(v: Vehicle) {
    const blob = new THREE.Mesh(this.graphics.geo['plane'], this.graphics.mat['blob']);
    blob.scale.set(v.spec.wid * 2.6, 1, v.spec.len * 1.5);
    blob.position.y = 0.04;
    blob.renderOrder = 1;
    blob.userData['isBlob'] = true;
    blob.visible = !this.graphics.shadowsEnabled();
    v.mesh.add(blob);
    v.mesh.add(v.body);
  }

  private decalContext(v: Vehicle): DecalContext {
    return {
      v, geoCache: this.geoCache,
      busLiveryMats: this.busLiveryMats,
      tofuDecalMat: this.tofuDecalMat, shogunDecalMat: this.shogunDecalMat,
      bopeMatL: this.bopeMatL, bopeMatR: this.bopeMatR,
    };
  }

  ensureSiren(v: Vehicle): void {
    if (!v.body || v.sirenR) return;
    attachSiren(v, this.graphics, this.sirenBMat, undefined, true);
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
    if (!sirenR.geometry.boundingBox) sirenR.geometry.computeBoundingBox();
    const center = new THREE.Vector3();
    sirenR.geometry.boundingBox?.getCenter(center);
    attachRigSirenGlow(v, this.graphics, new THREE.Vector3(0, center.y, center.z));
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

    attachDecals(this.decalContext(v));
    attachBeam(v, this.graphics);

    scene.add(v.mesh);
    // Chassi passa a balançar sobre as rodas (ver `Vehicle.rigSuspension`).
    v.rigSuspension();
    attachShadowProxy(v);
    this.prepareRigTrafficLod(v, module);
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
    attachDecals(this.decalContext(v));
    scene.add(v.mesh);
    attachShadowProxy(v);
    this.prepareRigTrafficLod(v);
  }

  public createMesh(v: Vehicle, scene: THREE.Scene) {
    const rigModule = getStylizedRigModule(v.type);
    if (rigModule) {
      this.createRigMesh(v, scene, rigModule);
      return;
    }

    v.mesh = new THREE.Group();
    const HERO = v.type === 'kaido' || v.type === 'ronin';
    const bodyMat = HERO ? this.paintMat : this.bodyMat;
    v.body = new THREE.Mesh(this.getGeo('body', v.type, v.color, v.geoOpt), bodyMat);
    v.body.castShadow = true;

    if (v.type !== 'moto') {
      const glass = new THREE.Mesh(this.getGeo('glass', v.type, v.color, v.geoOpt), this.glassMat);
      glass.castShadow = false;
      v.body.add(glass);
    }

    this.sharedFunction(v);
    this.attachWheelsToVehicle(v);

    if (v.type === 'kaido' || v.type === 'bavarian' || v.type === 'ronin') {
      const stripes = new THREE.Mesh(this.getGeo('stripe', v.type, v.color, v.geoOpt), this.stripeMat);
      stripes.castShadow = false;
      v.body.add(stripes);
    }

    attachDecals(this.decalContext(v));

    attachLamps(v, (kind, type, color, opt) => this.getGeo(kind, type, color, opt), this.lampMatHead, this.lampMatTail);
    attachBlinkers(v, this.graphics, this.lampMatBlinker);
    attachSiren(v, this.graphics, this.sirenBMat);
    attachBeam(v, this.graphics);

    scene.add(v.mesh);
    // Chassi passa a balançar sobre as rodas (ver `Vehicle.rigSuspension`).
    v.rigSuspension();
    attachShadowProxy(v);
    if (v.type === 'swat') prepareSwatWheelLod(v, buildSpokedWheelGeo(this.geoCache, this.graphics, true));
  }

  public setNight(isNight: boolean, headlampsOn: boolean = false) {
    applyNight(this.lampMatHead, this.lampMatTail, headlampsOn);
  }
}
