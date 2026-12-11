import { Vehicle } from '../../models/vehicle';
import type { TrafficContext } from '../traffic.service';

export interface SirenScan {
  policeYield: boolean;
  sirenClose: boolean;
  playerFlee: boolean;
}

export class PoliceYield {
  private readonly _siren: SirenScan = { policeYield: false, sirenClose: false, playerFlee: false };

  scan(t: Vehicle, ctx: Pick<TrafficContext, 'heat' | 'player' | 'forEachVehicle'>): SirenScan {
    const s = this._siren;
    s.policeYield = false;
    s.sirenClose = false;
    s.playerFlee = false;
    if (ctx.heat < 1) return s;
    // T06: fuga/pânico e cessão de sirene exigem proximidade FÍSICA — uma viatura
    // na avenida embaixo do tabuleiro não abre corredor em cima (e vice-versa).
    if (Math.abs(ctx.player.roadY - t.roadY) <= 2.5
      && Math.hypot(t.pos.x - ctx.player.pos.x, t.pos.y - ctx.player.pos.y) < 30) s.playerFlee = true;
    const fxs = Math.sin(t.angle), fzs = Math.cos(t.angle);
    ctx.forEachVehicle(t.pos.x, t.pos.y, (o: Vehicle) => {
      if (o.role !== 'police' || o.isBlock) return;
      if (Math.abs(o.roadY - t.roadY) > 2.5) return; // T06
      const dx = o.pos.x - t.pos.x, dz = o.pos.y - t.pos.y;
      const d = Math.hypot(dx, dz);
      if (d > 45) return;
      // Viatura LENTA em perseguição também manda sair da frente. Antes exigia ≥ 4 m/s e uma
      // viatura parada no meio do engarrafamento era invisível para o civil: o policial
      // esperava o trânsito sair e o trânsito esperava o policial andar — impasse circular.
      // Viatura parada FORA de perseguição (patrol no sinal, por exemplo) não arrasta a fila.
      const ospd = Math.hypot(o.vel.x, o.vel.y);
      if (ospd < 4 && !(o.pursuing && d < 18)) return;
      const behind = -(dx * fxs + dz * fzs);
      const sameWay = (o.vel.x * fxs + o.vel.y * fzs) > 3;
      if (behind > 0 && sameWay) {
        s.policeYield = true;
        if (behind < 14) s.sirenClose = true;
      } else if (!sameWay && d < 26) {
        s.policeYield = true;
      }
    }, 45);
    return s;
  }
}
