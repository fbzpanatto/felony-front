import { CONFIG } from '../../models/constants';
import { AudioService } from '../audio.service';
import { AuthService } from '../auth.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { RunService } from '../run.service';
import { LoopHost } from './loop-host';
import { OnFoot } from './on-foot';
import { Carteira, debitarDoCofre } from './wallet';
import { WaveHeat } from './wave-heat';

export class GameOverFlow {
  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot' | 'distance' | 'reconciliarCarteira'>,
    private readonly wallet: Carteira,
    private readonly waves: WaveHeat,
    private readonly foot: OnFoot,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly auth: AuthService,
    private readonly runs: RunService,
    private readonly worldEpoch: () => number,
  ) {}

  run(reason: string): void {
    this.graphics.clearPopupOverlays();
    this.waves.pursuitTime = 0;

    this.waves.busted = CONFIG.BUSTED_MAX;
    this.graphics.addShake(1.0);
    this.audio.blip('bust');

    const isArrested = reason.includes('PRESO');
    const motivoBase = reason;
    if (isArrested && this.wallet.banked > 0) {
      const fine = Math.round(this.wallet.banked * 0.05);
      if (!this.auth.autenticado()) debitarDoCofre(this.wallet, fine);
      reason += ` - FIANÇA: $${fine.toLocaleString('pt-BR')}`;
    }

    if (this.auth.autenticado()) this.closeServerRun(motivoBase);

    this.gameState.update({
      cash: this.wallet.cash,
      banked: this.wallet.banked,
      wave: this.waves.wave,
      waveProgress: this.waves.waveProgress,
      busted: this.waves.busted,
      heat: this.waves.heat,
      unseen: 0,
      inHideout: false,
      evasionProgress: 0,
      searchLeft: -1
    });
    this.gameState.distance.set(this.host.distance);
    this.gameState.gameOverReason.set(reason);
    this.gameState.isGameOver.set(true);
  }

  private closeServerRun(motivoBase: string): void {
    const epoch = this.runs.temAdmissaoV1 ? this.worldEpoch() : undefined;
    const player = this.host.player;
    const onFoot = this.host.onFoot;
    const fx = onFoot ? this.foot.person?.position.x : player?.pos.x;
    const fz = onFoot ? this.foot.person?.position.z : player?.pos.y;
    const inst = !onFoot && !player?.temporaryPolice && typeof player?.instanceId === 'string' ? player.instanceId : null;
    const tipo = onFoot || player?.temporaryPolice ? null : player?.type ?? null;
    const viaturaTemporaria = !onFoot && player?.temporaryPolice === true;
    void this.runs.encerrar(motivoBase, fx, fz, inst, tipo, onFoot, viaturaTemporaria, (r) => {
      if (epoch !== undefined && this.worldEpoch() !== epoch) return;
      this.host.reconciliarCarteira(r.wallet);
      const perda = r.forfeited > 0
        ? ` · PERDEU $${r.forfeited.toLocaleString('pt-BR')} EM MÃOS`
        : '';
      if (r.state === 'arrested') {
        this.gameState.gameOverReason.set(`${motivoBase} - FIANÇA: $${r.bail.toLocaleString('pt-BR')}${perda}`);
      } else if (perda) {
        this.gameState.gameOverReason.set(`${this.gameState.gameOverReason()}${perda}`);
      }
    });
  }
}
