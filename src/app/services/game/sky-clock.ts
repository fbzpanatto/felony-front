import { Color, MathUtils } from 'three';
import { nightAmount, SUNRISE } from '../../models/daytime';
import { CONFIG } from '../../models/constants';
import { makePilotDaylight, pilotNightVisible, samplePilotDaylight } from '../../models/pilot-daylight';
import { Vehicle } from '../../models/vehicle';
import { CityService } from '../city.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';
import type { Chunk } from '../city/chunk-mesh';
import { SerraFog } from '../graphics/campos-atmosphere';
import { shadowMode, type ShadowTrial } from '../graphics/sun-trial';
import { updateTownHeadlights } from '../places/campos-town/town-headlights';

/** The rally and Campos keep their hour; Haruna gets a low autumn sun and the east wall of Rastro its morning. */
const MOUNTAIN_HOURS: Readonly<Record<SerraFog['horizon'], number>> = { mountains: 15, city: 15, fafe: 15, haruna: 16.1, rastro: 10.3 };
const mountainChunks = new Map<string, Chunk>();

/**
 * Hora inicial. `?hour=18.6` abre o jogo já no pôr do sol — útil para ajustar o céu
 * sem esperar o relógio andar. Sem o parâmetro, vale o horário de sempre.
 */
function urlHour(): number | undefined {
  if (typeof location === 'undefined') return;
  const raw = new URLSearchParams(location.search).get('hour');
  if (raw === null) return;
  const h = Number(raw);
  return Number.isFinite(h) ? ((h % 24) + 24) % 24 : undefined;
}

export function headlampLevel(hour: number): number {
  return hour >= 18 ? 1 : 1 - MathUtils.smoothstep(hour, SUNRISE - .1, SUNRISE);
}

export class SkyClock {
  gameTime = urlHour() ?? CONFIG.DAY_START;
  private resetHour = this.gameTime;
  private wasNight: boolean | null = null;
  headlampLevel = -1;
  private readonly daylight = makePilotDaylight();
  private mountain?: { fog: SerraFog; color: Color; density: number; shadows: ShadowTrial };

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot'>,
    private readonly foot: OnFoot,
    private readonly city: CityService,
    private readonly graphics: GraphicsService,
    private readonly vehicleFactory: VehicleFactoryService,
  ) {}

  reset(hour = this.resetHour): void {
    this.gameTime = hour;
    this.wasNight = null;
    this.headlampLevel = -1;
  }

  /** Vale também para a próxima partida: começar a corrida passa pelo `reset`. */
  setHour(hour: number): void {
    this.gameTime = hour;
    this.resetHour = hour;
  }

  challengeLight(): number | undefined {
    const { scene, post } = this.graphics;
    const fog = scene.fog;
    if (!(fog instanceof SerraFog) || !post.enabled || post.visualStyle() !== 'anime') {
      if (!this.mountain) return;
      this.mountain.fog.color.copy(this.mountain.color);
      this.mountain.fog.density = this.mountain.density;
      this.mountain = undefined;
      this.headlampLevel = -1;
      this.update(0);
      if (fog instanceof SerraFog) scene.background = fog.color;
      this.graphics.mat['beam'].opacity = .27 * this.headlampLevel;
      const player = this.host.player;
      if (player) {
        const p = player.mesh?.position;
        updateTownHeadlights(player, p && this.city.town?.at(p.x, p.z), this.headlampLevel);
      }
      return;
    }

    const hour = urlHour() ?? MOUNTAIN_HOURS[fog.horizon];
    const level = headlampLevel(hour);
    const shadows = shadowMode();
    if (this.mountain?.fog === fog && this.mountain.shadows === shadows) return level;
    if (this.mountain?.fog === fog) this.mountain.shadows = shadows;
    else this.mountain = { fog, color: fog.color.clone(), density: fog.density, shadows };
    this.graphics.updateSky(hour, 0, 0, mountainChunks);
    this.vehicleFactory.setNight(pilotNightVisible(hour, nightAmount(hour)), level > 0, level);
    this.graphics.mat['beam'].opacity = .27 * level;
    return level;
  }

  update(dt: number): void {
    this.gameTime += (24 / CONFIG.DAY_LENGTH) * dt;
    if (this.gameTime >= 24) this.gameTime -= 24;

    const anime = this.graphics.post.enabled && this.graphics.post.visualStyle() === 'anime';
    const street = anime ? nightAmount(this.gameTime) : samplePilotDaylight(this.gameTime, this.daylight).street;
    const nowNight = pilotNightVisible(this.gameTime, street);
    const player: Vehicle | undefined = this.host.player;

    if (nowNight !== this.wasNight) {
      this.wasNight = nowNight;
      this.city.setNight(nowNight);
      if (player) player['night'] = nowNight;
    }

    const level = headlampLevel(this.gameTime);
    if (level !== this.headlampLevel) {
      this.vehicleFactory.setNight(nowNight, level > 0, level);
      if (player && (this.headlampLevel < 0 || (this.headlampLevel > 0) !== (level > 0))) player['night'] = level > 0;
      this.headlampLevel = level;
    }

    this.graphics.updateSky(this.gameTime, this.foot.actorX(), this.foot.actorZ(), this.city.chunks);
  }
}
