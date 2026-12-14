import { Vehicle } from '../../models/vehicle';
import { AudioService } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { PoliceContext, PoliceService } from '../police.service';
import { TrafficContext, TrafficService } from '../traffic.service';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';
import { VehicleCollisions } from './vehicle-collisions';

export class AiContextBuilder {
  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot' | 'elapsed'>,
    private readonly foot: OnFoot,
    private readonly collisions: VehicleCollisions,
    private readonly gameState: GameStateService,
    private readonly traffic: TrafficService,
    private readonly police: PoliceService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
  ) {}

  build(px: number, pz: number, heat: number, hour: number, playerBaseTop: number): PoliceContext & TrafficContext {
    const onFoot = this.host.onFoot;
    return {
      player: onFoot ? this.foot.footVehicle! : this.host.player,
      // Topo SEM boost (spec já com upgrades); a pé, 0 → o teto das viaturas cai no piso.
      playerBaseTop: onFoot ? 0 : playerBaseTop,
      heat,
      patrol: true,
      time: this.host.elapsed,
      hour,
      onFoot,
      entryTarget: this.foot.entryTarget,
      traffic: this.traffic,
      onFootHit: () => this.foot.takeBatonHit(),
      policeCount: this.police.list().length,
      hidden: false,
      isActiveVehicle: vehicle => vehicle === this.host.player ? !this.gameState.isShopOpen()
        : this.traffic.list().includes(vehicle) || this.police.list().includes(vehicle),
      forEachVehicle: (x: number, z: number, fn: (v: Vehicle) => void, radius?: number) => {
        this.collisions.grid.query(x, z, (v: Vehicle) => {
          // Se a loja está aberta, o carro do jogador é "invisível" para a IA
          if (this.gameState.isShopOpen() && v === this.host.player) return;
          fn(v);
        }, radius);
      },

      forEachVehicleInto: (x: number, z: number, out: Vehicle[], radius?: number) => {
        const shopOpen = this.gameState.isShopOpen();
        const player = this.host.player;
        this.collisions.grid.query(x, z, (v: Vehicle) => {
          if (shopOpen && v === player) return;
          out.push(v);
        }, radius);
      },
    };
  }
}
