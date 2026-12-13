import { streetWrongWay } from './street-wrong-way';
import { CONFIG } from '../../models/constants';
import { AudioService } from '../audio.service';
import { AuthService } from '../auth.service';
import { CityService } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { PoliceService } from '../police.service';
import { RunService } from '../run.service';
import { TrafficService } from '../traffic.service';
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
  driftDuration = 0;
  driftCashGained = 0;
  wrongWayDuration = 0;
  wrongWayCashGained = 0;
  highSpeedDuration = 0;

  resetSession(): void {
    this.highSpeedDuration = 0;
    // Drift e contramão em curso não atravessam de uma partida para a outra (nem o dinheiro
    // acumulado deles, que seria pago na partida nova).
    this.driftDuration = 0;
    this.driftCashGained = 0;
    this.wrongWayDuration = 0;
    this.wrongWayCashGained = 0;
  }

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'onFoot' | 'stealthMode' | 'reconciliarCarteira'>,
    private readonly wallet: Carteira,
    private readonly waves: WaveHeat,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly city: CityService,
    private readonly police: PoliceService,
    private readonly traffic: TrafficService,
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

    if (wrongWay !== this.gameState.wrongWay()) {
      this.gameState.wrongWay.set(wrongWay);
    }

    if (wrongWay) {
      if (this.waves.comboTimer > 0) this.waves.comboTimer += dt;
      this.waves.combo = Math.min(10, this.waves.combo + 0.15 * dt);

      this.waves.patrolWitness(px, pz);
      if (this.police.witnessCrime(px, pz)) {
        this.waves.heat = Math.min(CONFIG.HEAT_MAX, this.waves.heat + 0.05 * dt * this.police.escalation.reaggro);
      }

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
    // --- CÁLCULO DE DRIFT ---
    if (!this.host.onFoot && this.host.player.drifting && Math.abs(this.host.player.lateral) > 1.5) {
      this.driftDuration += dt;
      const slip = Math.abs(this.host.player.lateral) - 1.5;

      this.waves.addWaveProgress(slip * dt * 2.0, px, pz);

      const primeMultiplier = primeMultiplierAt(this.gameState, px, pz);

      const driftEarnings = slip * this.driftDuration * (this.host.player.speed / 15) * dt * (primeMultiplier * 0.0005) * this.waves.wave;
      if (driftEarnings > 0) {
        this.driftCashGained += driftEarnings;
        this.gameState.driftCash.set(this.driftCashGained);
      }
    } else {
      // Encerrou o drift. Avalia se foi um drift lucrativo
      if (this.driftCashGained > 0.01) {
        if (this.host.player.traumaTimer > 0 || this.host.player.driftSpinT > 0) {
          this.gameState.pushGain('DRIFT', 'FALHOU', 'fail');
        } else {
          this.wallet.cash += this.driftCashGained;
          this.gameState.cash.set(this.wallet.cash);
          this.gameState.pushGain('DRIFT', `+$${this.driftCashGained.toFixed(2)}`, 'drift');
          // FASE 2: registra o ganho no servidor (clamp + ledger, run ativa).
          this.runs.enfileirar({type: 'drift', amount: this.driftCashGained});
        }
      }
      this.driftDuration = 0;
      this.driftCashGained = 0;
      this.gameState.driftCash.set(0);
    }
  }

  /** Bônus de alta velocidade; devolve se alimentou a onda neste quadro (`highSpeedFedWave`). */
  updateHighSpeed(dt: number, px: number, pz: number): boolean {
    // --- NOVO: BÔNUS POR ALTA VELOCIDADE (A CADA 1 SEGUNDO > 70 KM/H / ~19.44 M/S) ---
    const minSpeedThreshold = CONFIG.HIGH_SPEED_THRESHOLD;
    const isHighSpeed = !this.host.onFoot &&
      !this.host.stealthMode &&
      this.host.player.groundSpeed() >= minSpeedThreshold &&
      (this.host.player.onViaduct || this.city.isOnRoad(px, pz)) &&
      this.host.player.traumaTimer <= 0;

    // Flag do quadro: o bloco de excesso de velocidade só alimenta a onda quando este não alimentou.
    const highSpeedFedWave = isHighSpeed;
    if (highSpeedFedWave) {
      this.highSpeedDuration += dt;

      // Alimenta a barra de onda proporcionalmente ao tempo em alta velocidade
      this.waves.addWaveProgress(2.0 * dt, px, pz);

      // A cada 1 segundo completo sustentado acima de 70 km/h
      if (this.highSpeedDuration >= 1.0) {
        this.highSpeedDuration -= 1.0; // Consome 1 segundo e mantém o excedente de dt

        const primeMultiplier = primeMultiplierAt(this.gameState, px, pz);

        // Paga o valor de 1 segundo ponderado pelo excesso de velocidade, número primo e onda
        const speedRatio = this.host.player.groundSpeed() / minSpeedThreshold;
        const payout = speedRatio * (primeMultiplier * 0.004) * this.waves.wave;

        this.wallet.cash += payout;
        this.gameState.cash.set(this.wallet.cash);
        this.gameState.pushGain('VELOCIDADE', `+$${payout.toFixed(2)}`, 'speed');
        this.runs.enfileirar({type: 'speed', amount: payout});
      }
    } else {
      // Bateu (traumaTimer > 0), saiu do asfalto, reduziu a velocidade ou ativou o limitador: zera a contagem
      this.highSpeedDuration = 0;
    }
    return highSpeedFedWave;
  }

  bankCash(): void {
    if (this.wallet.cash <= 0) {
      this.gameState.toast('NENHUM DINHEIRO PARA DEPOSITAR', '#ff8a3d');
      return;
    }

    const streetRun = this.city.streetWorld !== null && this.runs.idAtual !== null;
    if (streetRun && this.authority.depositing) return;

    // A MATEMÁTICA do depósito (valor com bônus, crédito no cofre, mãos zeradas) mora na
    // carteira — pura, fora do laço e testável. Os EFEITOS (popup, aviso, chamada ao servidor)
    // continuam aqui: é o laço que fala com o HUD e com a API.
    const got = depositarLocal(this.wallet, CONFIG.BANK_BONUS);
    this.graphics.addPopupOverlay(this.host.player.pos.x, 3, this.host.player.pos.y, `DEPOSITADO ${got.toFixed(2)}`, '#3dff9e');
    const bonusText = CONFIG.BANK_BONUS > 0 ? ` (bônus ${CONFIG.BANK_BONUS * 100}%)` : '';
    this.gameState.toast(`COFRE +${got.toFixed(2)}${bonusText}`, '#3dff9e');

    // ONLINE: o depósito é registrado no SERVIDOR (ledger da economia),
    // amarrado à run ativa (Fase 2), e o saldo oficial volta na resposta.
    if (streetRun) {
      void this.authority.deposit();
    } else if (this.auth.autenticado() && !this.city.streetWorld) {
      this.api.deposit(this.runs.idAtual ?? undefined).toPromise()
        .then((r) => this.host.reconciliarCarteira({cash: r!.cash, banked: r!.banked}))
        .catch(() => undefined);
    }

    this.graphics.pickupBurst(this.host.player.pos.x, this.host.player.pos.y, 0x3dff9e);
  }
}
