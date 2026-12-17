import { DrivingBonuses, driftSlip, atHighSpeed } from './driving-bonuses';
import { streetWrongWay } from './street-wrong-way';
import { CONFIG } from '../../models/constants';
import { AuthService } from '../auth.service';
import { CityService } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { PoliceService } from '../police.service';
import { RunService } from '../run.service';
import { PlayerApiService } from '../api/player-api.service';
import type { StreetWorldAuthority } from './street-world-authority';
import { LoopHost } from './loop-host';
import { Carteira, depositarLocal } from './wallet';
import { WaveHeat } from './wave-heat';

/**
 * ECONOMIA DA PARTIDA — quanto vale dirigir perigoso, por onde, e onde o dinheiro vai parar.
 *
 * CONTRATO
 *
 *   - **O que É:** as funções PURAS da distância à casa que dão o multiplicador primo dos
 *     pagamentos (`homeKm`, `primeMultiplierAt`) e a classe `Economy`: o dinheiro de contramão
 *     (`updateWrongWay`, que detecta a contramão nas faixas da cidade de ruas e publica
 *     `gameState.wrongWay`), de drift (`updateDrift`) e de alta velocidade (`updateHighSpeed`, que devolve se alimentou a onda
 *     neste quadro) e o depósito no cofre (`bankCash`).
 *   - **O que NÃO é:** não decide heat nem onda — chama a `WaveHeat` (`addWaveProgress`,
 *     `wave`). Não fala com a UI além de toast/popup: quem publica a carteira é o laço.
 *   - **Dependências:** os serviços sob os mesmos nomes do laço, a carteira (`wallet`), a
 *     `WaveHeat` (`waves`) e o `LoopHost` (`player`, `onFoot`, `stealthMode`,
 *     `reconciliarCarteira`). O código movido é verbatim exceto essas referências.
 *   - **Invariante:** os blocos rodam do MESMO ponto do `fixedUpdate` de antes, na mesma ordem
 *     (contramão → drift → alta velocidade).
 */

/** O que estas funções leem do `GameStateService` (ele satisfaz isto). */
export interface HomeChunkSource {
  homeChunkX(): number;
  homeChunkY(): number;
}

/** Distância à casa em km inteiros (base do primo de pagamento e do índice de fronteira). */
export function homeKm(gameState: HomeChunkSource, x: number, z: number): number {
  const homeX = gameState.homeChunkX() * CONFIG.CHUNK;
  const homeZ = gameState.homeChunkY() * CONFIG.CHUNK;
  return Math.floor(Math.hypot(x - homeX, z - homeZ) / 1000);
}

/** Multiplicador primo da distância à casa: um primo por km, saturando no fim da tabela. */
export function primeMultiplierAt(gameState: HomeChunkSource, x: number, z: number): number {
  return CONFIG.PRIME_MULTIPLIERS[Math.min(homeKm(gameState, x, z), CONFIG.PRIME_MULTIPLIERS.length - 1)];
}

export class Economy {
  private bonuses = new DrivingBonuses();
  wrongWayDuration = 0;
  wrongWayCashGained = 0;

  resetSession(): void {
    this.bonuses = new DrivingBonuses();
    this.wrongWayDuration = 0;
    this.wrongWayCashGained = 0;
  }

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot' | 'stealthMode' | 'reconciliarCarteira'>,
    private readonly wallet: Carteira,
    private readonly waves: WaveHeat,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly city: CityService,
    private readonly police: PoliceService,
    private readonly runs: RunService,
    private readonly auth: AuthService,
    private readonly api: PlayerApiService,
    private readonly authority: Pick<StreetWorldAuthority, 'deposit' | 'depositing'>,
  ) {}

  /** Contramão: detecção, combo, heat se visto, onda e pagamento; corpo do `fixedUpdate` do laço. */
  updateWrongWay(dt: number, px: number, pz: number): void {
    const street = this.city.streetWorld;
    const p = this.host.player;
    const wrongWay = !!street && !this.host.onFoot && p.speed > 5 && this.city.isOnRoad(px, pz)
      && streetWrongWay(street.lanes, px, pz, p.vel.x, p.vel.y, p.roadY);

    if (p.temporaryPolice) this.wrongWayDuration = this.wrongWayCashGained = 0;
    if (wrongWay !== this.gameState.wrongWay()) {
      this.gameState.wrongWay.set(wrongWay);
    }

    if (wrongWay) {
      this.waves.patrolWitness(px, pz);
      if (this.police.witnessCrime(px, pz)) {
        this.waves.heat = Math.min(CONFIG.HEAT_MAX, this.waves.heat + 0.05 * dt * this.police.escalation.reaggro);
      }

      if (p.temporaryPolice) return;
      if (this.waves.comboTimer > 0) this.waves.comboTimer += dt;
      this.waves.combo = Math.min(10, this.waves.combo + 0.15 * dt);
      if (this.host.player.speed > 16.6) {
        this.wrongWayDuration += dt;

        this.waves.addWaveProgress(1.5 * dt, px, pz);

        const primeMultiplier = primeMultiplierAt(this.gameState, px, pz);

        const wwEarnings = (this.host.player.speed / 15) * dt * (primeMultiplier * 0.005) * this.waves.wave;
        this.wrongWayCashGained += wwEarnings;

        // A CADA 1 SEGUNDO: Deposita o montante diretamente no dinheiro quente com popup verde!
        if (this.wrongWayDuration >= 1.0) {
          this.wrongWayDuration -= 1.0;
          if (this.wrongWayCashGained >= 0.01) {
            this.wallet.cash += this.wrongWayCashGained;
            this.gameState.cash.set(this.wallet.cash);
            this.gameState.pushGain('CONTRAMÃO', `+$${this.wrongWayCashGained.toFixed(2)}`, 'wrong');
            this.runs.enfileirar({type: 'wrong_way', amount: this.wrongWayCashGained});
            this.wrongWayCashGained = 0;
          }
        }
      }
    } else {
      // AO SAIR DA CONTRAMÃO: Se sobrou qualquer fração residual de centavos (< 1s), credita na hora!
      if (this.wrongWayCashGained >= 0.01) {
        if (this.host.player.traumaTimer <= 0) {
          this.wallet.cash += this.wrongWayCashGained;
          this.gameState.cash.set(this.wallet.cash);
          this.gameState.pushGain('CONTRAMÃO', `+$${this.wrongWayCashGained.toFixed(2)}`, 'wrong');
          this.runs.enfileirar({type: 'wrong_way', amount: this.wrongWayCashGained});
        } else {
          this.gameState.pushGain('CONTRAMÃO', 'FALHOU', 'fail');
        }
      }
      this.wrongWayDuration = 0;
      this.wrongWayCashGained = 0;
    }
  }

  /** Drift: onda e pagamento ao fim do drift; corpo do `fixedUpdate` do laço. */
  updateDrift(dt: number, px: number, pz: number): void {
    const car = this.host.player;
    if (car.temporaryPolice) {
      this.bonuses.finishDrift(car);
      this.gameState.driftCash.set(0);
      return;
    }
    const slip = this.host.onFoot ? 0 : driftSlip(car);
    if (slip > 0) {
      this.waves.addWaveProgress(slip * dt * 2, px, pz);
      this.bonuses.drift(dt, slip, car.speed, primeMultiplierAt(this.gameState, px, pz), this.waves.wave);
      this.gameState.driftCash.set(this.bonuses.driftCashGained);
      return;
    }
    const amount = this.bonuses.finishDrift(car);
    this.gameState.driftCash.set(0);
    if (amount < 0) this.gameState.pushGain('DRIFT', 'FALHOU', 'fail');
    if (amount <= 0) return;
    this.wallet.cash += amount;
    this.gameState.cash.set(this.wallet.cash);
    this.gameState.pushGain('DRIFT', `+$${amount.toFixed(2)}`, 'drift');
    this.runs.enfileirar({ type: 'drift', amount });
  }

  updateHighSpeed(dt: number, px: number, pz: number): boolean {
    const car = this.host.player;
    if (car.temporaryPolice || this.host.onFoot || this.host.stealthMode || !atHighSpeed(car) || !(car.onViaduct || this.city.isOnRoad(px, pz))) {
      this.bonuses.highSpeedDuration = 0;
      return false;
    }
    this.waves.addWaveProgress(2 * dt, px, pz);
    const amount = this.bonuses.highSpeed(dt, car.groundSpeed(), primeMultiplierAt(this.gameState, px, pz), this.waves.wave);
    if (amount > 0) {
      this.wallet.cash += amount;
      this.gameState.cash.set(this.wallet.cash);
      this.gameState.pushGain('VELOCIDADE', `+$${amount.toFixed(2)}`, 'speed');
      this.runs.enfileirar({ type: 'speed', amount });
    }
    return true;
  }

  bankCash(): void {
    if (this.wallet.cash <= 0) {
      this.gameState.toast('NENHUM DINHEIRO PARA DEPOSITAR', '#ff8a3d');
      return;
    }

    const streetRun = this.city.streetWorld !== null && this.runs.idAtual !== null;
    if (streetRun) {
      if (this.authority.depositing) return;
      const before = this.wallet.banked;
      void this.authority.deposit().then(accepted => {
        const credited = this.wallet.banked - before;
        if (accepted && credited > 0) this.showDeposit(credited);
      });
      return;
    }
    this.showDeposit(depositarLocal(this.wallet, CONFIG.BANK_BONUS));
    if (this.auth.autenticado() && !this.city.streetWorld) {
      this.api.deposit(this.runs.idAtual ?? undefined).toPromise()
        .then((r) => this.host.reconciliarCarteira({cash: r!.cash, banked: r!.banked}))
        .catch(() => undefined);
    }
  }

  private showDeposit(got: number): void {
    this.graphics.addPopupOverlay(this.host.player.pos.x, 3, this.host.player.pos.y, `DEPOSITADO ${got.toFixed(2)}`, '#3dff9e');
    const bonusText = CONFIG.BANK_BONUS > 0 ? ` (bônus ${CONFIG.BANK_BONUS * 100}%)` : '';
    this.gameState.toast(`COFRE +${got.toFixed(2)}${bonusText}`, '#3dff9e');
    this.graphics.pickupBurst(this.host.player.pos.x, this.host.player.pos.y, 0x3dff9e);
  }
}
