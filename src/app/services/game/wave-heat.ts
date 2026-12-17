import { CONFIG, ESCAPE_BOUNTY_REASON_MULT, TOLL_RUN_HEAT } from '../../models/constants';
import { coolHeat } from '../../models/escalation';
import { EvasionReason } from '../../models/types';
import { clamp } from '../../models/utils';
import { AudioService } from '../audio.service';
import { CityService, ServiceZone } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { PoliceService } from '../police.service';
import { RunService } from '../run.service';
import { primeMultiplierAt } from './economy';
import { LoopHost } from './loop-host';
import { Carteira } from './wallet';

const RED_LIGHT_LIMIT = 5;

export class WaveHeat {
  inHideout = false;
  evasionProgress = 0;
  searchLeft = -1;
  heat = 0;
  // s com heat ≥ 1 na perseguição atual: base do prêmio de fuga. Zera na fuga, no fim da partida e na nova.
  pursuitTime = 0;
  unseen = 0;
  wave = 1;
  waveProgress = 0;
  combo = 1;
  comboTimer = 0;
  busted = 0;
  hintTimer = 0;
  heatWhenSeen = 0;
  // Fuga completa zerou o heat: o piso da onda fica suspenso até alguém avistar o jogador de novo.
  floorSuspended = false;
  // Esconderijo estilo Most Wanted: parado sob cobertura acelera o cooldown; sobre uma
  // zona de cobertura a prisão só vale se você for encurralado (não só por estar parado).
  wasHiding = false;    // estava no esconderijo no quadro anterior (para o aviso ao ser avistado)
  private devPursuit = false;
  private calm = true;
  private provokePaidAt = -Infinity;
  private redLightViolations = 0;
  onCoverSpot = false;  // em cima de uma zona de cobertura neste quadro (protege da prisão "lento")

  resetForNewRun(): void {
    // A onda NÃO volta — só uma run nova a zera.
    this.devPursuit = false;
    this.wave = 1;
    this.waveProgress = 0;
    this.heat = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.inHideout = false;
    this.evasionProgress = 0;
    this.heatWhenSeen = 0;
    this.floorSuspended = false;
    this.pursuitTime = 0;
    this.busted = 0;
    this.unseen = 0;
    this.calm = true;
    this.provokePaidAt = -Infinity;
    this.redLightViolations = 0;
    this.gameState.provokeSeq.set(0);
  }

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'onFoot' | 'footVel' | 'footY' | 'stealthMode' | 'elapsed' | 'gameOver'>,
    private readonly wallet: Carteira,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly police: PoliceService,
    private readonly city: CityService,
    private readonly runs: RunService,
  ) {}

  /**
   * Fuga completa: zera heat e suspende o piso da onda. No modo normal paga o prêmio de fuga
   * (dinheiro quente) pela fração do modo (ESCAPE_BOUNTY_REASON_MULT); a perseguição recomeça do zero.
   */
  completeEvasion(reason: EvasionReason): void {
    const mult = ESCAPE_BOUNTY_REASON_MULT[reason];
    if (!this.devPursuit && mult > 0 && !this.host.player.temporaryPolice) {
      const px = this.host.player.pos.x, pz = this.host.player.pos.y;
      const raw = this.pursuitTime * CONFIG.ESCAPE_BOUNTY_PER_SEC * this.wave * primeMultiplierAt(this.gameState, px, pz) * 0.01;
      const bounty = Math.min(CONFIG.ESCAPE_BOUNTY_MAX, raw) * mult;
      if (bounty >= 0.01) {
        this.wallet.cash += bounty;
        this.gameState.cash.set(this.wallet.cash);
        this.gameState.toast(`ESCAPOU! +$${bounty.toFixed(2)}`, '#ffd23f');
        this.graphics.addPopupOverlay(px, 4.5, pz, `+$${bounty.toFixed(2)}`, '#ffd23f', 1.5);
        this.runs.enfileirar({type: 'escape', amount: bounty});
      }
    }
    this.devPursuit = false;
    this.pursuitTime = 0;
    this.heat = 0;
    this.heatWhenSeen = 0;
    this.evasionProgress = 0;
    this.floorSuspended = true;
  }

  addWaveProgress(amount: number, px: number, pz: number): void {
    if (this.host.player.temporaryPolice) return;
    this.waveProgress += amount;
    if (this.waveProgress >= 100) {
      this.waveProgress -= 100;
      this.wave++;
      this.police.setWave(this.wave);
      this.graphics.addPopupOverlay(px, 4.5, pz, `ONDA ${this.wave}!`, '#ff3d3d');
      this.audio.blip('busted');
      if (this.heat < 1) this.heat = 1;
      this.calm = false;
      // O piso sobe com a onda: quem estava parado no piso antigo não esfria até 0 por ter subido de onda.
      this.heat = Math.max(this.heat, this.police.escalation.heatFloor);
    }
  }

  devSetWanted(level: number, x: number, z: number): void {
    this.devPursuit = level > 0;
    this.heat = this.heatWhenSeen = level;
    this.calm = this.floorSuspended = level === 0;
    this.unseen = this.evasionProgress = this.pursuitTime = this.busted = 0;
    this.searchLeft = -1;
    if (level > 0) this.police.report(x, z);
  }

  patrolWitness(px: number, pz: number): void {
    if (this.heat >= 1 || this.host.onFoot) return;
    if (!this.police.witnessCrime(px, pz)) return;
    this.heat = Math.max(this.heat, 1);
    this.unseen = 0;
    this.police.report(px, pz);
    this.graphics.addPopupOverlay(px, 4.5, pz, 'FLAGRANTE! VIATURA VIU A INFRAÇÃO', '#ff2b2b');
    this.audio.blip('busted');
  }


  checkRedLight(px: number, pz: number): void {
    const { player, onFoot } = this.host;
    if (onFoot || this.heat > 0 || player.speed <= 0) return;
    if (!this.city.streetWorld?.signals.crossedRed(px, pz, player.angle, player.halfLen)) return;
    this.redLightViolations++;
    if (this.redLightViolations < RED_LIGHT_LIMIT) {
      this.graphics.addPopupOverlay(px, 3.5, pz, `INFRAÇÃO (${this.redLightViolations}/${RED_LIGHT_LIMIT})`, '#ff8a3d');
      return;
    }
    this.redLightViolations = 0;
    this.heat = 2;
    this.unseen = 0;
    this.heatWhenSeen = this.heat;
    this.calm = false;
    this.police.report(px, pz);
    if (this.payProvoke()) return;
    this.gameState.provoked(0);
    this.audio.blip('busted');
  }

  runToll(px: number, pz: number): void {
    if (this.host.onFoot) return;
    this.heat = Math.max(this.heat, TOLL_RUN_HEAT);
    this.unseen = 0;
    this.heatWhenSeen = this.heat;
    this.calm = false;
    this.police.report(px, pz);
    this.graphics.addPopupOverlay(px, 4.5, pz, 'PEDÁGIO FURADO!', '#ff2b2b');
    this.audio.blip('busted');
  }

  /** Combo, avistamento, barra de evasão e heat/onda por excesso; devolve `seen`. */
  updateEvasion(dt: number, px: number, pz: number, highSpeedFedWave: boolean): boolean {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    const visible = this.police.seesPlayer();
    const seen = visible || this.police.hasContact();

    // --- LÓGICA DE EVASÃO E PROGRESSO ---
    if (seen) {
      if (this.heat > 0 && this.heat < 1 && visible) this.heat = 1;
      this.unseen = 0;
      this.heatWhenSeen = this.heat; // Grava o pico de heat no momento em que te viram
      this.floorSuspended = false;   // avistado: a caçada voltou e o piso da onda volta a valer
    } else {
      this.unseen += dt;
    }

    this.evasionProgress = 0;
    this.searchLeft = -1;
    if (!seen && this.heat > 0) {
      // A barra enche até o piso da onda; ali, com o rastro frio, a fuga completa zera o heat.
      const target = this.floorSuspended ? 0 : this.police.escalation.heatFloor;
      const range = this.heatWhenSeen - target;
      this.evasionProgress = range > 0 ? clamp(100 - ((this.heat - target) / range) * 100, 0, 100) : 100;
      if (target > 0) {
        const trail = this.police.trailProgress();
        this.evasionProgress = Math.min(this.evasionProgress, trail * 100);
        if (this.heat <= target + 0.01) this.searchLeft = (1 - trail) * (CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME);
      }
    }

    if (!this.host.onFoot) {
      const spd = Math.abs(this.host.player.speed);
      if (spd > CONFIG.SPEED_LIMIT && !this.host.stealthMode) this.patrolWitness(px, pz);
      if (seen && spd > CONFIG.SPEED_LIMIT && !this.host.stealthMode) {
        this.heat = Math.min(CONFIG.HEAT_MAX, this.heat + CONFIG.HEAT_PER_SPEEDING * dt * (spd / CONFIG.SPEED_LIMIT) * this.police.escalation.reaggro);
      }
      // A barra de onda (progresso pro caos) enche mesmo se ninguém estiver vendo.
      // Só quando o bônus de alta velocidade NÃO alimentou neste quadro (fora do asfalto, em trauma
      // etc.); senão a barra encheria duas vezes por quadro.
      if (!highSpeedFedWave && spd > CONFIG.SPEED_LIMIT
        && !this.host.stealthMode) {
        this.addWaveProgress((spd - CONFIG.SPEED_LIMIT) * 0.1 * dt, px, pz);
      }
    }
    return seen;
  }

  /** Esconderijo (zona de cobertura); devolve a zona de serviço sob o jogador (`sv`). */
  updateHideout(px: number, pz: number, seen: boolean): ServiceZone | null {
    // Esconderijo (Most Wanted): parado sob cobertura (cofre/oficina/casa) e sem ser visto, o
    // cooldown acelera. Se uma viatura te avista ali, o esfriamento para e a caça RETOMA no
    // mesmo nível de heat — nada de prisão só por estar parado no esconderijo.
    const level = this.host.onFoot ? this.host.footY : this.host.player.roadY;
    const sv = this.city.serviceAt(px, pz, level);
    const onCover = !!sv && CONFIG.HELI_COVER_SERVICES.includes(sv.type);
    const speedNow = this.host.onFoot ? Math.hypot(this.host.footVel.x, this.host.footVel.y) : Math.abs(this.host.player.speed);

    this.inHideout = onCover && !seen && speedNow < CONFIG.HIDEOUT_MAX_SPEED;

    if (this.wasHiding && seen && this.heat >= 1) {
      this.gameState.toast('ACHARAM VOCÊ!', '#ff2b2b');
    }

    this.wasHiding = this.inHideout;
    this.onCoverSpot = onCover;
    return sv;
  }

  private payProvoke(): boolean {
    if (this.host.player.temporaryPolice || this.host.onFoot || this.host.elapsed - this.provokePaidAt < CONFIG.PROVOKE_BONUS_CD) return false;
    this.provokePaidAt = this.host.elapsed;
    const px = this.host.player.pos.x, pz = this.host.player.pos.y;
    const bonus = CONFIG.PROVOKE_BONUS;
    this.wallet.cash += bonus;
    this.gameState.cash.set(this.wallet.cash);
    this.gameState.provoked(bonus);
    this.graphics.addPopupOverlay(px, 4.5, pz, '+$' + bonus, '#ffd23f', 1.5);
    this.graphics.addShake(0.6);
    this.audio.blip('busted');
    this.runs.enfileirar({type: 'provoke', amount: bonus});
    return true;
  }

  /** Tempo de perseguição, esfriamento e fuga completa; corpo do `fixedUpdate` do laço. */
  updateCooling(dt: number, seen: boolean): void {
    if (this.heat <= 0) this.calm = true;
    else if (this.heat >= 1 && this.calm) {
      this.calm = false;
      this.payProvoke();
    }
    if (this.heat >= 1 && !this.host.player.temporaryPolice) this.pursuitTime += dt;

    const heatBefore = this.heat;
    this.heat = coolHeat(this.heat, this.unseen, dt, this.police.escalation, this.inHideout, !this.floorSuspended);

    // FUGA COMPLETA: esfriou até o piso da onda sem ser visto e o esquadrão já desistiu da busca.
    if (!seen && this.heat > 0 && this.heat <= this.police.escalation.heatFloor && this.police.trailCold()) {
      this.completeEvasion('escape');
    } else if (heatBefore > 0 && this.heat === 0) {
      this.completeEvasion('escape');
    }
  }

  updateBusted(dt: number, px: number, pz: number): void {
    if (this.host.state !== 'PLAYING') return;

    // On foot, baton damage handles arrest; nearby cars must not fill this meter.
    if (this.host.onFoot) {
      this.busted = Math.max(0, this.busted - CONFIG.BUSTED_DRAIN * dt);
      return;
    }

    // Prisão é o FIM da perseguição, não um raspão: conta só viatura perto E com LOS até o
    // jogador, e só enche com ele lento (< BUSTED_SPEED) ou preso (cerco fechado ou girando
    // depois de um PIT). Emparelhado a 180 km/h não prende mais.
    const player = this.host.player;
    const reversing = !!this.city.streetWorld && player.speed < 0;
    const speed = reversing
      ? Math.max(0, -(player.vel.x * Math.sin(player.angle) + player.vel.y * Math.cos(player.angle)))
      : Math.abs(player.speed);
    // Sobre uma zona de cobertura, estar apenas parado NÃO prende (esconderijo): ali só o
    // encurralamento (cerco fechado / giro pós-PIT) enche a barra. Fora dela, lento prende.
    const captureSpeed = reversing ? CONFIG.BUSTED_REVERSE_SPEED : CONFIG.BUSTED_SPEED;
    const slowNow = speed < captureSpeed && !this.onCoverSpot;
    let near = 0;
    const pinned = this.heat >= 1 && this.police.playerPinned();
    if (this.heat >= 1 && (slowNow || pinned)) {
      near = this.police.bustPressure(px, pz, CONFIG.BUSTED_DIST);
    }

    if (near > 0) {
      const slow = slowNow ? 1.6 : 1;
      const fill = Math.min(CONFIG.BUSTED_FILL * near * slow, CONFIG.BUSTED_FILL_CAP);
      const pressure = reversing && !pinned ? 1 - Math.min(1, speed / captureSpeed) : 1;
      this.busted = Math.min(CONFIG.BUSTED_MAX, this.busted + fill * pressure * dt);

      if (this.busted >= CONFIG.BUSTED_MAX) {
        this.host.gameOver(this.host.onFoot ? 'PRESO A PÉ' : 'PRESO PELA POLÍCIA');
        return;
      }
      if (this.busted > 55 && this.hintTimer <= 0) {
        this.hintTimer = 2.0;
        this.graphics.addPopupOverlay(px, 3.5, pz, 'ELES ESTÃO TE CERCANDO!', '#ff2b2b');
      }
    } else {
      this.busted = Math.max(0, this.busted - CONFIG.BUSTED_DRAIN * dt);
    }
  }
}
