import { Vector2 } from 'three';
import { kaidoDialSpeed } from './kaido-dial-speed';
import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { PoliceState } from '../../models/types';
import { AudioService } from '../audio.service';
import type { ProceduralEngineTelemetry } from '../audio/procedural-engine';
import { CityService } from '../city.service';
import { GameStateService, GPS_ARRIVE_M, GpsPoint } from '../game-state.service';
import { nearbyGridServices } from '../../models/service-grid';
import { GraphicsService } from '../graphics.service';
import { PoliceService } from '../police.service';
import { writeClockHud, writeHudDistances } from './hud';
import { chunkMarkerWorld } from '../city/service-markers';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';
import { placeBarrier } from './place-support';
import { PlayerDriving } from './player-driving';
import { SkyClock } from './sky-clock';
import { Carteira } from './wallet';
import { WaveHeat } from './wave-heat';
import { StreetGps } from './street-gps';
import { drawStreetMinimap } from './street-minimap';
import type { StreetLaneGraph } from '../traffic/street/lane-graph';
import type { TownSpan } from '../places/campos-town/town-pack';

const MINIMAP_STEP_S = 1 / 30;
const probe = new Vector2(), push = new Vector2();

export class HudPublisher {
  private hudAccum = 0;
  private dialVehicle: Vehicle | null = null;
  private mapAccum = 0;
  private gPrevX = 0;
  private gPrevZ = 0;
  private streetGpsGraph: StreetLaneGraph | null = null;
  private streetSpan: TownSpan | null = null;
  private streetGps: StreetGps | null = null;

  private readonly posDebug: boolean = (() => {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem('vbDebug') : null;
      return v === '2';
    } catch { return false; }
  })();

  private readonly _audioCtx = {
    speed: 0,
    driving: false,
    copDist: 0,
    copPan: 0,
    heliDist: Infinity,
    heliPan: 0,
    heat: 0,
    skid: false,
    boosting: false,
    tunnel: false,
    solid: (x: number, z: number) => !!this.city.collideBuildings(probe.set(x, z), .5, push)
      || !!this.city.collideSignals(probe.set(x, z), .5, push) || placeBarrier(probe.set(x, z), .75, push),
    proceduralEngine: undefined as ProceduralEngineTelemetry | undefined,
  };


  // Payload do HUD reusado de propósito (antes era um literal de 20 campos a 20 Hz): update() só lê os campos,
  // então não o transforme num literal novo a cada tick.
  private readonly _hudState = {
    cash: 0,
    banked: 0,
    wave: 1,
    waveProgress: 0,
    speed: 0,
    indicatedSpeed: 0,
    gear: 'D',
    heat: 0,
    copState: null as PoliceState | null,
    boost: 100,
    boostExhausted: false,
    hp: 100,
    maxHp: 100,
    busted: 0,
    limiter: false,
    overLimit: false,
    fireTimer: -1,
    playerCx: 0,
    playerCy: 0,
    playerX: 0,
    playerZ: 0,
    unseen: 0,
    inHideout: false,
    evasionProgress: 0,
    searchLeft: -1,
    driftRatio: 0,
    driftState: 'off' as 'off' | 'on' | 'spin',
    driftDeg: 0,
    gX: 0,
    gY: 0,
  };

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'onFoot' | 'stealthMode' | 'elapsed' | 'distance'>,
    private readonly wallet: Carteira,
    private readonly waves: WaveHeat,
    private readonly foot: OnFoot,
    private readonly driving: PlayerDriving,
    private readonly sky: SkyClock,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly city: CityService,
    private readonly police: PoliceService,
  ) {}

  updateAudio(dt: number, px: number, pz: number): void {
    const { onFoot, player } = this.host;
    // Reuso de objeto: o context de áudio era um literal novo por quadro (60 objetos/s).
    const ac = this._audioCtx;
    ac.speed = onFoot ? 0 : player.speed;
    ac.driving = !onFoot && this.host.state === 'PLAYING';
    ac.copDist = this.nearestCopDist(px, pz);
    ac.copPan = this.nearestCop ? this.graphics.screenPan(this.nearestCop.pos.x - px, this.nearestCop.pos.y - pz) : 0;
    const playing = this.host.state === 'PLAYING';
    const heli = playing ? this.police.heliPos() : null;
    ac.heliDist = heli ? Math.hypot(heli.x - px, heli.y - pz) : Infinity;
    ac.heliPan = heli ? this.graphics.screenPan(heli.x - px, heli.y - pz) : 0;
    ac.heat = playing ? this.waves.heat : 0;
    ac.skid = this.driving.tyreAudio(ac.driving && !this.gameState.isShopOpen() && !this.gameState.isGameOver());
    ac.boosting = this.driving.boosting;
    ac.proceduralEngine = ac.driving && !this.gameState.isShopOpen() && !this.gameState.isGameOver()
      ? this.audio.vehicleTelemetry(player, this.driving.powertrain, this.host.elapsed) : undefined;
    this.audio.update(dt, ac);
  }

  tick(dt: number, px: number, pz: number): void {
    this.hudAccum += dt;
    if (this.hudAccum < 0.05) return;
    const hudDt = this.hudAccum;
    this.hudAccum = 0;
    this.gameState.distance.set(this.host.distance);
    this.gameState.cash.set(this.wallet.cash);
    this.gameState.banked.set(this.wallet.banked);
    writeClockHud(this.gameState, { gameTime: this.sky.gameTime });

    // Posição do jogador para o HUD: a pessoa a pé, o carro dirigindo — a mesma das distâncias.
    const pCx = Math.round(px / CONFIG.CHUNK);
    const pCy = Math.round(pz / CONFIG.CHUNK);
    if (this.posDebug) {
      const nodeX = pCx * CONFIG.CHUNK + 0;
      const nodeZ = pCy * CONFIG.CHUNK + 0;
      this.gameState.debugPos.set(`x ${Math.round(px) + 0}  z ${Math.round(pz) + 0}  ·  node (${nodeX || 0}, ${nodeZ || 0})`);
    }

    // Distâncias do HUD a partir de quem o jogador É agora: a pé, a pessoa (px/pz do topo do
    // quadro), não o carro estacionado — o E em casa (garagem) lê nearestHomeDist daqui.
    this.updateHudDistances(px, pz);
    this._audioCtx.tunnel = !!this.city.town?.inTunnel(px, this.roadY(), pz);
    this.fillHudState(px, pz, pCx, pCy, hudDt);
    this.gameState.update(this._hudState);
  }

  tickMinimap(dt: number): void {
    this.mapAccum += dt;
    if (this.mapAccum < MINIMAP_STEP_S) return;
    this.updateMinimap();
    this.mapAccum = 0;
  }

  private fillHudState(hx: number, hz: number, pCx: number, pCy: number, dt: number): void {
    const { onFoot, player, stealthMode } = this.host;
    const hs = this._hudState;
    const speed = onFoot ? Math.hypot(this.foot.footVel.x, this.foot.footVel.y) : player.groundSpeed();

    hs.cash = this.wallet.cash;
    hs.banked = this.wallet.banked;
    hs.wave = this.waves.wave;
    hs.waveProgress = this.waves.waveProgress;
    const dialVehicle = this.city.streetWorld && !onFoot && player.type === 'kaido' ? player : null;
    hs.indicatedSpeed = dialVehicle && dialVehicle === this.dialVehicle
      ? kaidoDialSpeed(hs.indicatedSpeed, hs.speed, speed, dt)
      : speed;
    this.dialVehicle = dialVehicle;
    hs.speed = speed;
    hs.gear = onFoot ? 'PÉ' : this.driving.boosting ? 'N2O' : 'D';
    hs.heat = this.waves.heat;
    hs.copState = this.police.leadState;
    hs.driftState = onFoot ? 'off' : player.driftSpinT > 0 ? 'spin' : player.drifting ? 'on' : 'off';
    hs.driftRatio = hs.driftState === 'off' ? 0 : Math.max(-1, Math.min(1, player.slipAngle / player.driftSpinSlip));
    hs.driftDeg = hs.driftState === 'off' ? 0 : Math.round(Math.abs(player.slipAngle) * 180 / Math.PI);
    const gRef = (player.spec.maxLateralG || 0.8) * 9.81;
    if (dt > 0 && !onFoot) {
      const ax = (player.vel.x - this.gPrevX) / dt, az = (player.vel.y - this.gPrevZ) / dt;
      const sin = Math.sin(player.angle), cos = Math.cos(player.angle);
      const blend = Math.min(1, dt * 8);
      hs.gX += ((ax * cos - az * sin) / gRef - hs.gX) * blend;
      hs.gY += ((ax * sin + az * cos) / gRef - hs.gY) * blend;
    } else {
      hs.gX = hs.gY = 0;
    }
    this.gPrevX = player.vel.x;
    this.gPrevZ = player.vel.y;
    hs.boost = this.driving.boost;
    hs.boostExhausted = this.driving.boostExhausted;
    hs.hp = onFoot ? this.foot.footHp : player.hp;
    hs.maxHp = onFoot ? 100 : player.maxHp;
    hs.busted = this.waves.busted;
    hs.limiter = stealthMode;
    hs.overLimit = !onFoot && speed > CONFIG.SPEED_LIMIT;
    hs.fireTimer = player.fireTimer;
    hs.playerCx = pCx;
    hs.playerCy = pCy;
    hs.playerX = hx;
    hs.playerZ = hz;
    hs.unseen = this.waves.unseen;
    hs.inHideout = this.waves.inHideout;
    hs.evasionProgress = this.waves.evasionProgress;
    hs.searchLeft = this.waves.searchLeft;
  }

  private nearestCop: Vehicle | null = null;

  private nearestCopDist(x: number, z: number): number {
    let best = Infinity;
    this.nearestCop = null;
    for (const c of this.police.list()) {
      if (c['isBlock']) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.y - z);
      if (d < best) { best = d; this.nearestCop = c; }
    }
    return best;
  }

  private readonly markerAt = (cx: number, cy: number, out: { x: number; z: number }) => chunkMarkerWorld(this.gameState, cx, cy, out);

  private updateHudDistances(px: number, py: number): void {
    if (this.city.town && this.city.streetWorld) {
      const gs = this.gameState;
      for (const spot of this.city.streetWorld.services) {
        const dx = spot.x - px, dz = spot.z - py;
        const distance = Math.hypot(dx, dz);
        const bearing = 180 - Math.atan2(dx, dz) * 180 / Math.PI;
        if (spot.type === 'home') {
          gs.nearestHomeDist.set(distance);
          gs.nearestHomeMarkDist.set(distance);
          gs.nearestHomeBearing.set(bearing);
        } else if (spot.type === 'safe') {
          gs.nearestVaultDist.set(distance);
          gs.nearestVaultMarkDist.set(distance);
          gs.nearestVaultBearing.set(bearing);
        } else {
          gs.nearestWorkshopDist.set(distance);
          gs.nearestWorkshopMarkDist.set(distance);
          gs.nearestWorkshopBearing.set(bearing);
        }
      }
      return;
    }
    writeHudDistances(this.gameState, {
      elapsed: this.host.elapsed,
      homeChunkX: this.gameState.homeChunkX(),
      homeChunkY: this.gameState.homeChunkY(),
      markerAt: this.markerAt,
    }, px, py);
    if (!this.city.streetWorld && this.gameState.isMapOpen()) this.gameState.mapServices.set(this.mapServices(px, py));
  }

  private mapServices(px: number, pz: number): GpsPoint[] {
    const gs = this.gameState;
    const hx = gs.homeChunkX(), hy = gs.homeChunkY();
    const out: GpsPoint[] = [];
    const add = (kind: GpsPoint['kind'], cx: number, cy: number) => {
      const p = { x: 0, z: 0 };
      this.markerAt(cx, cy, p);
      const dist = Math.hypot(p.x - px, p.z - pz);
      if (dist < GPS_ARRIVE_M * 2) return;
      const rumo = 180 - Math.atan2(p.x - px, p.z - pz) * 180 / Math.PI;
      out.push({ key: `${kind}:${cx}:${cy}`, kind, x: p.x, z: p.z, dist, rumo });
    };
    for (const c of nearbyGridServices('repair', px, pz, hx, hy, CONFIG.CHUNK, 4)) add('oficina', c.cx, c.cy);
    for (const c of nearbyGridServices('safe', px, pz, hx, hy, CONFIG.CHUNK, 4)) add('cofre', c.cx, c.cy);
    add('casa', hx, hy);
    return out;
  }

  private roadY(): number { return this.host.onFoot ? this.foot.footY : this.host.player.roadY; }

  private publishStreetName(x: number, z: number): void {
    const span = this.city.town?.streetAt(x, this.roadY(), z) ?? null;
    if (span?.road === this.streetSpan?.road) return;
    this.streetSpan = span;
    this.gameState.streetName.set(span ? span.road.name ?? (span.way > 0 ? 'via OSM ' : 'conector ') + Math.abs(span.way) : null);
  }

  private updateMinimap(): void {
    if (!this.gameState.minimapRef) return;
    const g = this.gameState.minimapRef.getContext('2d');
    if (!g) return;
    const angle = this.foot.actorAngle();
    // Canvas e bússola usam a MESMA amostra de orientação. No mundo, +Z é sul.
    this.gameState.navigationHeading.set(180 - angle * 180 / Math.PI);
    this.gameState.mapHeading.set(this.graphics.viewHeading());
    const street = this.city.streetWorld;
    if (street) {
      if (this.streetGpsGraph !== street.lanes || !this.streetGps) {
        this.streetGpsGraph = street.lanes;
        this.streetGps = new StreetGps(street.lanes);
      }
      const x = this.foot.actorX(), z = this.foot.actorZ(), target = this.gameState.gpsTarget();
      this.streetGps.update(this.mapAccum, target, x, z, angle);
      drawStreetMinimap(g, street, this.streetGps, target, x, z,
        this.police.list(), this.police.heliPos(), this.city.placeExit);
      this.publishStreetName(x, z);
    }
  }

}
