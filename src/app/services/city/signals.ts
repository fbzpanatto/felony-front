import * as THREE from 'three';
import { GraphicsService } from '../graphics.service';
import { SIDEWALK_H } from '../../models/city-levels';
import type { GroundSampler } from './street-ground';
import { streetSignalPole, type StreetSignalApproach, type StreetSignalsApi } from './street-signals';
import { CONFIG } from '../../models/constants';
import { DRIVE_SIDE } from '../../models/road-profile';
import { PALETTE } from '../../models/palette';
import type { LightColor } from './signal-controller';
import { SIGNAL_ARM } from '../graphics/signal-lamp-geometry';

const SIG = GraphicsService.SIGNAL;
const BAR = GraphicsService.STOP_BAR;

interface LightHead {
  group: THREE.Group;
  bulbs: THREE.Mesh[];
  halo: THREE.Sprite;
  bar: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  _lk: number;
  _ls: string;
}

type LightMats = Record<LightColor, THREE.MeshBasicMaterial>;

export interface StreetHeadPose {
  readonly approach: StreetSignalApproach;
  readonly index: number;
  readonly pole: { x: number; z: number };
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  destroyed: boolean;
}

export class Signals {
  private streetHeads: readonly StreetHeadPose[] = [];
  private streetVersion = -1;
  private streetGround: GroundSampler | null = null;
  private readonly streetPoles = new Map<string, StreetHeadPose[]>();
  private scene!: THREE.Scene;
  private lightHeads: LightHead[] = [];
  private lightMats: LightMats | null = null;
  private barMats: Record<LightColor, THREE.MeshBasicMaterial> | null = null;
  private haloMats: Record<LightColor, THREE.SpriteMaterial> | null = null;

  constructor(private graphics: GraphicsService) {}

  reset() {
    for (const pose of this.streetHeads) pose.destroyed = false;
  }

  private init(scene: THREE.Scene) {
    this.scene = scene;
    this.lightMats = {
      red:    new THREE.MeshBasicMaterial({ color: PALETTE.sigRed }),
      yellow: new THREE.MeshBasicMaterial({ color: PALETTE.sigYellow }),
      green:  new THREE.MeshBasicMaterial({ color: PALETTE.sigGreen }),
    };

    this.barMats = {
      red: new THREE.MeshBasicMaterial({
        color: PALETTE.sigRed, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
      yellow: new THREE.MeshBasicMaterial({
        color: PALETTE.sigYellow, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
      green: new THREE.MeshBasicMaterial({
        color: PALETTE.sigGreen, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    };
    this.haloMats = {
      red: this.graphics.matSprite['glow'].clone(),
      yellow: this.graphics.matSprite['glow'].clone(),
      green: this.graphics.matSprite['glow'].clone(),
    };
    this.haloMats.red.color.copy(this.lightMats.red.color);
    this.haloMats.yellow.color.copy(this.lightMats.yellow.color);
    this.haloMats.green.color.copy(this.lightMats.green.color);
    this.haloMats.red.opacity = 0.18;
    this.haloMats.yellow.opacity = 0.18;
    this.haloMats.green.opacity = 0.18;

    for (let i = 0; i < 36; i++) {
      const g = new THREE.Group();
      const caixa = new THREE.Mesh(this.graphics.geo['sinal'], this.graphics.mat['signalPole']);
      caixa.castShadow = true;
      g.add(caixa);
      const bulbs: THREE.Mesh[] = [];
      const order = ['red', 'yellow', 'green'];
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(this.graphics.geo['sphere'], this.graphics.mat['dark']);
        b.scale.set(0.3, 0.3, 0.12);
        b.position.set(0, SIG.lampDy - k * SIG.lampDy, SIG.lensZ);
        b.userData['color'] = order[k];
        g.add(b); bulbs.push(b);
      }
      const halo = new THREE.Sprite(this.haloMats.green);
      halo.scale.set(4.5, 4.5, 1);
      halo.position.z = 0.8;
      g.add(halo);
      g.visible = false;
      this.scene.add(g);

      const bar = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(this.graphics.geo['plane'], this.barMats.green);
      bar.visible = false;
      this.scene.add(bar);

      this.lightHeads.push({ group: g, bulbs, halo, bar, _lk: -1, _ls: '' });
    }
  }

  initStreet(scene: THREE.Scene, signals: StreetSignalsApi, ground: GroundSampler): void {
    this.scene = scene;
    this.streetGround = ground;
    this.streetVersion = signals.version ?? 0;
    if (!signals.approaches.length && !this.lightMats) return;
    if (!this.lightMats) this.init(scene);
    const toppled = new Set(this.streetHeads.filter(pose => pose.destroyed).map(pose => pose.approach));
    for (const head of this.lightHeads) head._lk = -1;
    this.streetPoles.clear();
    const poses: StreetHeadPose[] = [];
    for (const approach of signals.approaches) {
      const pole = approach.pole !== undefined ? approach.pole : streetSignalPole(ground, approach);
      if (!pole) continue;
      const { fx, fz } = approach;
      const pose = { approach, index: poses.length, pole, x: pole.x - DRIVE_SIDE * fz * SIGNAL_ARM, z: pole.z + DRIVE_SIDE * fx * SIGNAL_ARM,
        yaw: Math.atan2(-fx, -fz), destroyed: toppled.has(approach) };
      poses.push(pose);
      const key = `${Math.round(pole.x / CONFIG.CHUNK)},${Math.round(pole.z / CONFIG.CHUNK)}`;
      const cell = this.streetPoles.get(key);
      if (cell) cell.push(pose);
      else this.streetPoles.set(key, [pose]);
    }
    this.streetHeads = poses;
  }

  streetPolesAt(i: number, j: number): readonly StreetHeadPose[] | undefined {
    return this.streetPoles.get(`${i},${j}`);
  }

  toppleStreet(pose: StreetHeadPose, dirX: number, dirZ: number, speed: number): void {
    pose.destroyed = true;
    for (const head of this.lightHeads) {
      if (head._lk !== pose.index) continue;
      head.group.visible = false;
      head.bar.visible = false;
    }
    const { pole } = pose;
    const body = new THREE.Mesh(this.graphics.geo['sinal'], this.graphics.mat['signalPole']);
    body.castShadow = true;
    body.position.set(pose.x - pole.x, SIG.headY, pose.z - pole.z);
    body.rotation.y = pose.yaw;
    this.graphics.fallingProps.spawn([body], pole.x, SIDEWALK_H, pole.z, dirX, dirZ, speed, []);
  }

  updateStreetLights(px: number, pz: number, signals: StreetSignalsApi): void {
    if (this.streetGround && (signals.version ?? 0) !== this.streetVersion) this.initStreet(this.scene, signals, this.streetGround);
    let n = 0;
    for (let i = 0; i < this.streetHeads.length && n < this.lightHeads.length; i++) {
      const pose = this.streetHeads[i]!;
      if (pose.destroyed) continue;
      const a = pose.approach;
      if ((a.x - px) ** 2 + (a.z - pz) ** 2 > (CONFIG.CHUNK * 2) ** 2) continue;
      const head = this.lightHeads[n++]!;
      const color = signals.color(a.lanes[0]!);
      if (head._lk !== i) {
        head.group.position.set(pose.x, SIG.headY + SIDEWALK_H, pose.z);
        head.group.rotation.y = pose.yaw;
        head.bar.position.set(a.x, 0.10, a.z);
        head.bar.rotation.y = pose.yaw;
        head.bar.scale.set(a.width, 1, BAR.to - BAR.from);
        head._lk = i;
      }
      if (head._ls !== color) {
        this.paintHead(head, color);
        head._ls = color;
      }
      head.group.visible = true;
      head.bar.visible = color !== 'green';
    }
    this.hideHeads(n);
  }

  private paintHead(head: LightHead, state: LightColor): void {
    const dark = this.graphics.mat['dark'];
    const lit = this.lightMats?.[state] ?? dark;
    const index = state === 'red' ? 0 : state === 'yellow' ? 1 : 2;
    head.bulbs[0].material = index === 0 ? lit : dark;
    head.bulbs[1].material = index === 1 ? lit : dark;
    head.bulbs[2].material = index === 2 ? lit : dark;
    if (this.haloMats) head.halo.material = this.haloMats[state];
    head.halo.position.y = state === 'red' ? SIG.lampDy : state === 'yellow' ? 0 : -SIG.lampDy;
    if (this.barMats) head.bar.material = this.barMats[state];
  }

  private hideHeads(n: number): void {
    for (let i = n; i < this.lightHeads.length; i++) {
      this.lightHeads[i]!.group.visible = false;
      this.lightHeads[i]!.bar.visible = false;
    }
  }
}
