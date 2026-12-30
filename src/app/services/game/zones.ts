import { CONFIG } from '../../models/constants';
import { AudioService } from '../audio.service';
import { ServiceZone } from '../city.service';
import { GraphicsService } from '../graphics.service';
import { Economy } from './economy';
import { LoopHost } from './loop-host';
import { Carteira } from './wallet';
import { WaveHeat } from './wave-heat';

/** Share of an engine mended per second. */
const ENGINE_REPAIR = .4;

/**
 * ZONAS DE SERVIÇO — o que acontece ao passar por casa, cofre ou oficina.
 *
 * CONTRATO
 *
 *   - **O que É:** a regra de cada zona sob o jogador neste passo: casa (deposita e se comporta como a
 *     oficina), cofre (deposita), oficina (sempre conserta, mesmo em
 *     perseguição; sem ser visto há 3 s, também repinta — fuga 'repaint').
 *   - **O que NÃO é:** não acha a zona (o `sv` vem de `WaveHeat.updateHideout`, que já a consultava)
 *     nem calcula o depósito (é a `Economy.bankCash`) ou a fuga (`WaveHeat.completeEvasion`).
 *   - **Dependências:** serviços sob os mesmos nomes do laço, carteira, `economy`, `waves` e o
 *     `LoopHost` (`player`, `onFoot`). Corpo verbatim exceto `this.player`/`this.onFoot` →
 *     `this.host.*`, `this.cash` → `this.wallet.cash`, `this.heat` → `this.waves.heat`.
 *   - **Invariante:** roda no mesmo ponto do `fixedUpdate` (depois de `updateCooling`, antes de
 *     `updateBusted`), com o mesmo `if (sv)` de guarda.
 */
export class ServiceZones {
  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot'>,
    private readonly wallet: Carteira,
    private readonly economy: Economy,
    private readonly waves: WaveHeat,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly repaint: () => void = () => undefined,
  ) {}

  /** Conserto lento da lataria fora de vista; a oficina continua muito mais rápida e sem teto. */
  passiveRepair(dt: number, seen: boolean): void {
    const p = this.host.player;
    if (this.host.onFoot || !p.alive || p.temporaryPolice) return;
    p.sinceHit += dt;
    if (seen || p.sinceHit < CONFIG.PASSIVE_REPAIR_DELAY || p.hp >= p.maxHp * CONFIG.PASSIVE_REPAIR_CAP) return;
    p.hp = Math.min(p.maxHp * CONFIG.PASSIVE_REPAIR_CAP, p.hp + CONFIG.PASSIVE_REPAIR_RATE * dt);
    p.damage(0);
  }

  /** Efeito da zona de serviço `sv` (ou nada, se `null`); corpo do `fixedUpdate` do laço. */
  apply(sv: ServiceZone | null, dt: number, px: number, pz: number): void {
    if (this.host.player.temporaryPolice) {
      if ((sv?.type === 'home' || sv?.type === 'safe') && this.wallet.cash > 0) this.economy.bankCash();
      return;
    }
    if (sv) {
      if (sv.type === 'home') {
        // 1. Função Cofre/Banco: Sempre salva o dinheiro quente ao passar
        if (this.wallet.cash > 0) this.economy.bankCash();

        // 2. Função Oficina: conserta sempre; só despista (baixa o procurado) sem ser visto
        if (this.host.player.hp < this.host.player.maxHp || this.host.player.flatTires > 0 || this.host.player.engineLife < 1) {
          this.host.player.engineLife = Math.min(1, this.host.player.engineLife + ENGINE_REPAIR * dt);
          this.host.player.hp = Math.min(this.host.player.maxHp, this.host.player.hp + CONFIG.REPAIR_RATE * dt);
          this.host.player.damage(0);
          if (this.host.player.flatTires > 0 && this.host.player.hp >= this.host.player.maxHp * 0.9) {
            this.host.player.flatTires = 0;
            this.host.player.punctureTimer = 0;
            this.graphics.addPopupOverlay(px, 3.5, pz, 'PNEUS TROCADOS', '#2ff3ff');
          }
          if (Math.random() < dt * 8) this.graphics.sparks(px, pz, 0xffd23f, 3);
        }

        if (this.waves.heat >= 1 && this.waves.unseen > 3.0) this.evadeWithRepaint(px, pz);
      } else if (sv.type === 'safe') {
        if (this.wallet.cash > 0) this.economy.bankCash();
      } else if (sv.type === 'repair' && !this.host.onFoot) {
        if (this.host.player.hp < this.host.player.maxHp || this.host.player.flatTires > 0 || this.host.player.engineLife < 1) {
          this.host.player.engineLife = Math.min(1, this.host.player.engineLife + ENGINE_REPAIR * dt);
          this.host.player.hp = Math.min(this.host.player.maxHp, this.host.player.hp + CONFIG.REPAIR_RATE * dt);
          this.host.player.damage(0);
          if (this.host.player.flatTires > 0 && this.host.player.hp >= this.host.player.maxHp * 0.9) {
            this.host.player.flatTires = 0;
            this.host.player.punctureTimer = 0;
            this.graphics.addPopupOverlay(px, 3.5, pz, 'PNEUS TROCADOS', '#2ff3ff');
          }
          if (Math.random() < dt * 8) this.graphics.sparks(px, pz, 0x2ff3ff, 3);
        }

        if (this.waves.heat >= 1 && this.waves.unseen > 3.0) this.evadeWithRepaint(px, pz);
      }
    }
  }

  private evadeWithRepaint(px: number, pz: number): void {
    this.waves.completeEvasion('repaint');
    this.repaint();
    this.graphics.addPopupOverlay(px, 3.8, pz, 'CARRO REPINTADO — POLÍCIA DESPISTADA', '#3d6bff');
    this.audio.blip('eat');
  }
}
