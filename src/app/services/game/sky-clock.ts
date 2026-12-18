import { CONFIG } from '../../models/constants';
import { makePilotDaylight, pilotNightVisible, samplePilotDaylight } from '../../models/pilot-daylight';
import { Vehicle } from '../../models/vehicle';
import { CityService } from '../city.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';

/**
 * Hora inicial. `?hour=18.6` abre o jogo já no pôr do sol — útil para ajustar o céu
 * sem esperar o relógio andar. Sem o parâmetro, vale o horário de sempre.
 */
function startHour(): number {
  if (typeof location === 'undefined') return CONFIG.DAY_START;
  const raw = new URLSearchParams(location.search).get('hour');
  if (raw === null) return CONFIG.DAY_START;
  const h = Number(raw);
  return Number.isFinite(h) ? ((h % 24) + 24) % 24 : CONFIG.DAY_START;
}

export class SkyClock {
  gameTime = startHour();
  private resetHour = this.gameTime;
  private wasNight: boolean | null = null;
  private wasHeadlampsOn: boolean | null = null;
  private readonly daylight = makePilotDaylight();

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
  }

  /** Vale também para a próxima partida: começar a corrida passa pelo `reset`. */
  setHour(hour: number): void {
    this.gameTime = hour;
    this.resetHour = hour;
  }

  update(dt: number): void {
    this.gameTime += (24 / CONFIG.DAY_LENGTH) * dt;
    if (this.gameTime >= 24) this.gameTime -= 24;

    const nowNight = pilotNightVisible(this.gameTime, samplePilotDaylight(this.gameTime, this.daylight).street);
    const player: Vehicle | undefined = this.host.player;

    if (nowNight !== this.wasNight) {
      this.wasNight = nowNight;
      this.city.setNight(nowNight);
      if (player) player['night'] = nowNight;
    }

    const headlampsOn = this.gameTime >= 18 || this.gameTime < 6;
    if (headlampsOn !== this.wasHeadlampsOn) {
      this.wasHeadlampsOn = headlampsOn;
      this.vehicleFactory.setNight(nowNight, headlampsOn);
      if (player) player['night'] = headlampsOn;
    }

    this.graphics.updateSky(this.gameTime, this.foot.actorX(), this.foot.actorZ(), this.city.chunks);
  }
}
