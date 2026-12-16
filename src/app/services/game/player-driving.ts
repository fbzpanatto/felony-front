import { fireNitroExhaust } from './nitro-exhaust';
import { stepSpin } from '../traffic/crash-react';
import { CONFIG } from '../../models/constants';
import type { VehicleDriveAdapter } from '../../models/vehicle-physics';
import { AudioService } from '../audio.service';
import { CityService } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { LoopHost } from './loop-host';
import { TOP_LIFT } from '../city/street-overpass';
import { streetOverpassY } from './street-overpass-support';
import { onRampApron, streetDeckY, updateVehicleSupport, viaductSurfaceY } from './vehicle-support';
import { playerWallEffects } from './player-wall-effects';
import { WorldHit } from './world-hit';
import { WaveHeat } from './wave-heat';
import { DriveControls } from './drive-controls';

export type { VehicleControls as DriveInput } from '../../models/vehicle-physics';

export class PlayerDriving extends DriveControls {
  private readonly hit: WorldHit;
  private readonly terrain: VehicleDriveAdapter = {
    surfaceAt: (x, z) => this.hit.surfaceAt(this.host.player, x, z),
  };

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'onFoot' | 'stealthMode' | 'keys' | 'distance' | 'gameOver'>,
    private readonly waves: WaveHeat,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly city: CityService,
  ) {
    super();
    this.hit = new WorldHit(city);
  }

  readInput(dt: number): void {
    if (this.host.state !== 'PLAYING') {
      this.zeroInput();
      return;
    }
    if (this.gameState.isShopOpen()) {
      this.zeroInput();
      this.host.player.speed = 0;
      this.host.player.vel.set(0, 0);
      return;
    }
    this.read(dt, this.host.keys, this.host.onFoot, this.gameState, this.host.player);
  }

  private zeroInput(): void {
    this.clearInput();
    this.graphics.setNitro(false);
  }

  step(dt: number): void {
    const player = this.host.player;
    player['speedMult'] = this.speedMultiplier(player);
    player['limiter'] = this.host.stealthMode;
    // T04: apoio (viaduto/solo) antes do passo para o declive agir na aceleração.
    updateVehicleSupport(player);
    player.groundAt ??= this.hit.groundFor(player);
    const onRoad = player.onViaduct || this.city.isOnRoad(player.pos.x, player.pos.y, 0) || onRampApron(player.pos.x, player.pos.y);
    this.input.reverseThrottle = this.city.streetWorld ? 1 : undefined;
    const oldX = player.pos.x, oldZ = player.pos.y, oldAngle = player.angle;
    const distance = player.step(dt, this.input, onRoad, player.roadGrade, this.terrain);
    if (player.gutter?.impact) {
      this.audio.gutter(player.gutter.impact);
      this.graphics.addShake(.08 * player.gutter.impact);
    }
    stepSpin(player, dt);
    updateVehicleSupport(player);
    if (!player.temporaryPolice) this.host.distance += distance;

    this.graphics.fxY = player.roadY;
    this.resolveWorldHit(dt, oldX, oldZ, oldAngle);
    if (!this.city.streetWorld) this.curbImpact();
    this.driftAndBoost(dt);
    this.graphics.setNitro(this.boosting);

    if (player.type === 'dmc' && player.groundSpeed() >= CONFIG.DMC_FLUX_SPEED) this.fluxTrail();
  }

  tickFire(dt: number): void {
    const player = this.host.player;
    if (player.fireTimer <= 0) return;
    player.fireTimer -= dt;
    if (player.fireTimer > 0) return;
    player.fireTimer = 0;
    player.hp = 0;
    player.alive = false;
    this.graphics.explosion(player.pos.x, player.pos.y, 0xff8a3d, 40);
    this.audio.explosion();
    if (this.host.onFoot) {
      this.gameState.toast('O CARRO EXPLODIU', '#ff8a3d');
      player.fireTimer = -1;
      if (player.mesh) this.graphics.scene.remove(player.mesh);
      return;
    }
    this.gameState.toast('MORREU NA EXPLOSÃO', '#ff2b2b');
    this.host.gameOver('EXPLODIU');
  }

  private smashEffects(): void {
    const player = this.host.player;
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    this.graphics.sparks(player.pos.x + fx * player.halfLen, player.pos.y + fz * player.halfLen, 0xffffff, 8);
    this.graphics.addShake(0.35);
    this.audio.crash(0.4);
  }

  private curbImpact(): void {
    const player = this.host.player;
    const excess = this.hit.curb(player);
    if (excess <= 0) return;
    this.graphics.sparks(player.pos.x, player.pos.y, 0xffffff, Math.min(10, excess * 0.6));
    this.graphics.addShake(Math.min(0.6, excess * 0.03));
    this.audio.crash(Math.min(0.5, excess / 40));
  }

  private resolveWorldHit(dt: number, oldX: number, oldZ: number, oldAngle: number): void {
    const player = this.host.player;
    const impact = this.hit.resolve(player, dt, oldX, oldZ, oldAngle);
    if (this.hit.smashed > 0) this.smashEffects();
    if (!playerWallEffects(player, impact, this.graphics, this.audio)) return;
    this.waves.combo = 1;
  }

  readonly wheelSurface = (x: number, z: number) => {
    const player = this.host.player;
    if (player.deckLevel === 1) return { y: streetOverpassY(x, z) + TOP_LIFT, grass: false };
    if (player.onViaduct) return { y: viaductSurfaceY(player, x, z) + 0.08, grass: false };
    const surface = this.city.wheelSurface(x, z, true);
    if (surface.absoluteY) return surface;
    const deck = streetDeckY(x, z);
    return { y: deck + (player.onPlaceRoad ? 0 : surface.y), grass: surface.grass };
  };

  private driftAndBoost(dt: number): void {
    const player = this.host.player;
    this.graphics.driftMarks(player, this.wheelSurface);
    this.advanceBoost(dt, player);
  }

  syncNitro(): void {
    if (!this.boosting || this.host.onFoot) return;
    const player = this.host.player;
    fireNitroExhaust(player, this.graphics);
  }

  private fluxTrail(): void {
    const player = this.host.player;
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    const rearDist = player.halfLen * 0.75;
    const trackWidth = player.spec.wid * 0.42;
    const rx = fz, rz = -fx;

    const wheelLX = player.pos.x - fx * rearDist + rx * trackWidth;
    const wheelLZ = player.pos.y - fz * rearDist + rz * trackWidth;
    const wheelRX = player.pos.x - fx * rearDist - rx * trackWidth;
    const wheelRZ = player.pos.y - fz * rearDist - rz * trackWidth;

    // Emite o "foguinho" nas rodas traseiras e faíscas/chamas no chão simulando o rastro
    this.graphics.fluxFlames(wheelLX, 0.3, wheelLZ, player.angle);
    this.graphics.fluxFlames(wheelRX, 0.3, wheelRZ, player.angle);
    this.graphics.fluxFlames(wheelLX, 0.1, wheelLZ, player.angle); // Fogo no asfalto
    this.graphics.fluxFlames(wheelRX, 0.1, wheelRZ, player.angle); // Fogo no asfalto

    if (Math.random() < 0.12) {
      this.graphics.addShake(0.5);
    }
  }
}
