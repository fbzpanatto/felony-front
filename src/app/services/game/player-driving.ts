import type { TyreEffects } from '../challenges/tyre-effects';
import { streetSurface } from './street-tyres';
import { renderedYaw } from '../graphics/render-interpolator';
import { fireNitroExhaust } from './nitro-exhaust';
import { CONFIG } from '../../models/constants';
import { AudioService } from '../audio.service';
import { CityService } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { LoopHost } from './loop-host';
import { updateVehicleSupport } from './vehicle-support';
import { playerWallEffects } from './player-wall-effects';
import { WorldHit } from './world-hit';
import { WaveHeat } from './wave-heat';
import { DriveControls } from './drive-controls';
import { sliding } from '../../models/drift-wheelspin';
import { gamepad } from './gamepad';
import { mouseSteering } from './mouse-steering';

export type { VehicleControls as DriveInput } from '../../models/vehicle-physics';

export class PlayerDriving extends DriveControls {
  private readonly hit: WorldHit;
  private readonly effects: TyreEffects;
  private readonly pavement = { height: (x: number, z: number) => this.wheelSurface(x,z).y };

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
    this.effects = city.tyres.effects.create();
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
    this.read(dt, this.host.keys, this.host.onFoot, this.gameState, this.host.player, mouseSteering.drive(gamepad.drive));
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
    if (!player.suspension?.inFlight) updateVehicleSupport(player);
    player.groundAt ??= this.hit.groundFor(player);
    const terrain = this.city.tyres.street.step(this.city, player, dt);
    this.effects.attach(this.graphics.scene, player, terrain.road, this.pavement);
    this.input.reverseThrottle = this.city.streetWorld ? 1 : undefined;
    const oldX = player.pos.x, oldZ = player.pos.y, oldAngle = player.angle;
    const steer = this.input.steer;
    if (player.flatTires) this.input.steer = Math.max(-1, Math.min(1, steer + player.tirePull));
    this.engage(dt, player);
    const distance = player.step(dt, this.input, true, player.roadGrade, terrain);
    this.input.steer = steer;
    if (player.gutter?.impact) {
      this.audio.gutter(player.gutter.impact);
      this.graphics.addShake(.08 * player.gutter.impact);
    }
    updateVehicleSupport(player);
    this.city.tyres.street.settle(player, dt);
    this.effects.step(dt, this.gameState.quality(), terrain.flight.airborne);
    this.city.tyres.effects.landing(terrain.flight.landing, this.audio, this.graphics);
    if (!player.temporaryPolice) this.host.distance += distance;

    this.graphics.fxY = player.roadY;
    this.resolveWorldHit(dt, oldX, oldZ, oldAngle);
    if (!this.city.streetWorld) this.curbImpact();
    this.advanceBoost(dt, player);
    this.graphics.setNitro(this.boosting);

    if (player.type === 'dmc' && player.groundSpeed() >= CONFIG.DMC_FLUX_SPEED) {
      this.fluxPending = true;
      if (Math.random() < 0.12) this.graphics.addShake(0.5);
    }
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
    this.graphics.impact({
      x: player.pos.x + fx * player.halfLen, z: player.pos.y + fz * player.halfLen,
      floor: player.roadY + player.roadGrade * player.halfLen, nx: fx, nz: fz,
      speed: Math.min(14, player.groundSpeed()), slide: 0, wall: false,
    });
    this.graphics.addShake(0.35);
    this.audio.crash(0.4);
  }

  private curbImpact(): void {
    const player = this.host.player;
    const excess = this.hit.curb(player);
    if (excess <= 0) return;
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
    const { finish, height } = streetSurface(this.city, this.host.player, x, z, this.city.tyres.terrain);
    return this.city.tyres.surface(finish, height);
  };

  override reset(): void {
    super.reset();
    this.effects?.sound(this.audio, false);
    this.effects?.reset();
  }

  drawTyres(dt: number): void {
    this.effects.draw(dt, !this.host.onFoot && !this.gameState.isShopOpen());
  }

  tyreAudio(driving: boolean): boolean {
    driving &&= this.host.player.groundSpeed() > 0;
    this.effects.sound(this.audio, driving);
    return driving && this.city.tyres.skidOn(sliding(this.host.player), this.effects.contact);
  }

  private fluxPending = false;

  renderTrails(): void {
    const player = this.host.player;
    const flux = this.fluxPending;
    this.fluxPending = false;
    if (this.host.onFoot || !player.mesh) return;
    this.graphics.driftMarks(player, this.wheelSurface, player.mesh);
    if (flux) this.fluxTrail();
  }

  syncNitro(): void {
    if (!this.boosting || this.host.onFoot) return;
    const player = this.host.player;
    fireNitroExhaust(player, this.graphics);
  }

  private fluxTrail(): void {
    const player = this.host.player;
    const angle = renderedYaw(player.mesh);
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const rear = player.halfLen * .75;
    for (let side = -1; side <= 1; side += 2) {
      const offset = side * player.spec.wid * .42;
      const x = player.mesh.position.x - fx * rear + fz * offset;
      const z = player.mesh.position.z - fz * rear - fx * offset;
      const y = this.wheelSurface(x, z).y;
      this.graphics.fluxFlames(x, .3, z, angle, y);
      this.graphics.fluxFlames(x, .1, z, angle, y);
    }
  }
}
