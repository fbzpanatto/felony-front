import { separateAlongRoad } from './place-support';
import { Vehicle } from '../../models/vehicle';
import { driveLaunchFactor } from '../../models/vehicle-physics';
import { vehicleContact } from '../traffic/trailer-contact';
import { CONFIG } from '../../models/constants';
import { SpatialGrid, clamp } from '../../models/utils';
import { AudioService } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { policeShove } from '../police/street/street-shove';
import { PoliceService } from '../police.service';
import { RunService } from '../run.service';
import { TrafficService } from '../traffic.service';
import { crashReact, spinKick } from '../traffic/crash-react';
import { primeMultiplierAt } from './economy';
import { LoopHost } from './loop-host';
import { Carteira } from './wallet';
import { WaveHeat } from './wave-heat';
import { DriveInput } from './player-driving';

const IMPACT_SPEED = 0.5;
const SHOVE_RESISTANCE = 1.5;

/**
 * T05 — contato exige corpos sobrepostos na VERTICAL: um carro no tabuleiro e outro
 * na avenida embaixo compartilham (x, z) sem nunca se tocar. A grade espacial
 * continua horizontal; a altura é verificada antes de resolver contato ou dano.
 */
export function verticalOverlap(v: Vehicle, o: Vehicle): boolean {
  if (v.isTrailer || o.isTrailer) {
    const vPitch = v.halfLen * Math.abs(v.roadGrade);
    const oPitch = o.halfLen * Math.abs(o.roadGrade);
    return v.roadY - vPitch <= o.roadY + o.spec.hgt + oPitch
      && o.roadY - oPitch <= v.roadY + v.spec.hgt + vPitch;
  }
  const dv = Math.abs(v.roadY - o.roadY);
  return dv < (v.spec.hgt + o.spec.hgt) / 2 + 0.35;
}

export class VehicleCollisions {
  hitCooldown = 0;
  playerDamageCooldown = 0;
  grid = new SpatialGrid<Vehicle>(24);
  private readonly _allVehicles: Vehicle[] = [];

  constructor(
    private readonly host: Pick<LoopHost, 'player'>,
    private readonly wallet: Carteira,
    private readonly waves: WaveHeat,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly police: PoliceService,
    private readonly traffic: TrafficService,
    private readonly runs: RunService,
    private readonly input: () => DriveInput,
  ) {}

  private playerRams(other: Vehicle): boolean {
    const p = this.host.player;
    const ctl = this.input();
    if (!ctl.throttle && p.speed > -1) return false;
    const dx = other.pos.x - p.pos.x, dz = other.pos.y - p.pos.y;
    const d = Math.hypot(dx, dz);
    return d > 0 && (p.vel.x * dx + p.vel.y * dz) / d > 1;
  }

  private shoveMobility(target: Vehicle, nx: number, nz: number): number | null {
    const player = this.host.player;
    const ctl = this.input();
    if (!player.alive || ctl.handbrake || (ctl.brake && player.braking)) return null;

    const reverse = player.spec.cls === 'heavy' ? 0.75 : 0.55;
    const drive = ctl.throttle * driveLaunchFactor(player.spec, Math.abs(player.speed))
      - ctl.brake * (ctl.reverseThrottle ?? reverse);
    const alignment = Math.sin(player.angle) * nx + Math.cos(player.angle) * nz;
    const thrust = player.mass * player.spec.accel * player.speedMult * drive * alignment;
    if (thrust <= 0) return null;

    const load = target.mass + (target.trailer?.mass ?? target.tractor?.mass ?? 0);
    return Math.max(0, 1 - SHOVE_RESISTANCE * load / thrust) * target.mass / load;
  }

  private spinOnHit(t: Vehicle, other: Vehicle, ix: number, iz: number): void {
    const player = this.host.player;
    if (t === player && other.mass > player.mass) spinKick(t, other, ix, iz, CONFIG.PLAYER_SPIN_GAIN);
    else if (t.role === 'police' && other === player) spinKick(t, other, ix, iz, CONFIG.TRAFFIC_SPIN_GAIN);
  }

  /** Grade com o jogador (vivo ou em chamas), o trânsito e a polícia; era repetida duas vezes no `fixedUpdate`. */
  rebuildGrid(): void {
    this.grid.clear();
    if (this.host.player.alive || this.host.player.fireTimer > 0) {
      this.grid.insert(this.host.player, this.host.player.pos.x, this.host.player.pos.y);
    }
    for (const t of this.traffic.list()) this.grid.insert(t, t.pos.x, t.pos.y);
    for (const c of this.police.list()) this.grid.insert(c, c.pos.x, c.pos.y);
  }

  /** Reconstrói `_allVehicles` sem alocar: reutiliza o array de campo. */
  buildAllVehicles(): void {
    this._allVehicles.length = 0;
    if (this.host.player) this._allVehicles.push(this.host.player);
    const traffic = this.traffic.list();
    for (const car of traffic) {
      car.receivingShove = false;
      this._allVehicles.push(car);
    }
    const cops = this.police.list();
    for (let i = 0; i < cops.length; i++) this._allVehicles.push(cops[i]);
  }

  collideVehicles(dt: number): void {
    if (this.hitCooldown > 0) this.hitCooldown -= dt;
    if (this.playerDamageCooldown > 0) this.playerDamageCooldown -= dt;

    // --- Constantes de balanceamento do dano ao jogador ---
    // Cap por batida: impede que um único impacto drene mais de ~1/3 do tanque médio.
    // Cooldown: impede que uma ram colada (vários contatos em 1 s) vire dano contínuo.
    // Thresholds de morte instantânea: altos o bastante para só dispararem em batida catastrófica.
    const PLAYER_MAX_HIT = Math.min(CONFIG.PLAYER_HIT_CAP, this.host.player.maxHp * CONFIG.PLAYER_HIT_CAP_PCT);
    const PLAYER_DAMAGE_CD = CONFIG.PLAYER_HIT_CD;
    const INSTANT_DEATH_ANY = 38;        // m/s: qualquer veículo mata de uma vez (era 30)
    const INSTANT_DEATH_FRONTAL = 30;    // m/s: frontal em veículo pesado (era 20)

    for (const v of this._allVehicles) {
      if (!v.alive && v.fireTimer <= 0) continue;

      this.grid.query(v.pos.x, v.pos.y, (o: Vehicle) => {
        if (!o.alive && o.fireTimer <= 0) return;
        // Deduplicação de par sem Set<string>: o grid visita (v,o) e depois
        // (o,v); a guarda por id garante que só um dos dois passa — idêntico
        // ao Set<string> com pairId normalizado mas sem alocar nenhuma string.
        // Os ids são únicos por instância (Math.random().toString(36).slice(2)).
        if (v === o || v.id > o.id) return;
        if (v.trailer === o || o.trailer === v) return;
        // Prevent collision between player and newly stolen car (immunity persists until they physically separate)
        if (v === this.host.player && o.role === 'traffic' && o.justStolen) {
          const dist = Math.hypot(v.pos.x - o.pos.x, v.pos.y - o.pos.y);
          if (dist > v.halfLen + o.halfLen + 1.0) {
            o.justStolen = false;
          } else {
            return;
          }
        }
        if (o === this.host.player && v.role === 'traffic' && v.justStolen) {
          const dist = Math.hypot(v.pos.x - o.pos.x, v.pos.y - o.pos.y);
          if (dist > v.halfLen + o.halfLen + 1.0) {
            v.justStolen = false;
          } else {
            return;
          }
        }

        // T05: separados em altura, não há contato nem interação (fina, dano, empurrão).
        if (!verticalOverlap(v, o)) return;

        const coll = vehicleContact(v, o);

        if (!coll?.collide) {
          if (v === this.host.player || o === this.host.player) {
            const dx = o.pos.x - v.pos.x;
            const dz = o.pos.y - v.pos.y;
            const d = Math.hypot(dx, dz);

            let approach = 0;
            if (d > 0.001) {
              approach = ((v.vel.x - o.vel.x) * dx + (v.vel.y - o.vel.y) * dz) / d;
            }

            const other = v === this.host.player ? o : v;
            // Paga a fina apenas quando os carros estão se AFASTANDO (approach < -8) após o quase impacto
            // e se o jogador não tiver batido (traumaTimer <= 0). Só vale CIVIL: viatura (inclusive o
            // carro parado de bloqueio, que também é role 'police') não conta como fina.
            if (!this.host.player.temporaryPolice && other.role !== 'police' && !other.temporaryPolice && d < 4.5 && approach < -8 && this.host.player.speed > 16.6 && this.host.player.traumaTimer <= 0) {
              if (!other['nearMissed']) {
                other['nearMissed'] = true;
                this.audio.whoosh(this.host.player.speed / 40);
                if (other.role === 'traffic' && CONFIG.DRIVERS[other.driver].honk && other.honkCd <= 0) {
                  other.honkCd = 2.0;
                  this.audio.horn(d, other.temper + 0.3, other.type);
                }

                this.waves.addWaveProgress(5, other.pos.x, other.pos.y);

                const primeMultiplier = primeMultiplierAt(this.gameState, this.host.player.pos.x, this.host.player.pos.y);

                const payout = primeMultiplier * 0.01 * this.waves.wave;
                this.wallet.cash += payout;
                this.gameState.cash.set(this.wallet.cash);
                this.graphics.addPopupOverlay(other.pos.x, 3.5, other.pos.y, `+$${payout.toFixed(2)}`, '#2ff3ff', 1.5);
                // FASE 2: registra o ganho no servidor (clamp + ledger).
                this.runs.enfileirar({type: 'near_miss', amount: payout});
              }
            }
          }
          return;
        }

        const nx = -coll.nx, nz = -coll.nz;
        const approach = (v.vel.x - o.vel.x) * nx + (v.vel.y - o.vel.y) * nz;

        const pushV = policeShove(o, v, approach);
        const pushO = policeShove(v, o, approach);
        const soft = approach <= IMPACT_SPEED || pushV || pushO;
        const vMobility = pushV ? 1 : soft && o === this.host.player ? this.shoveMobility(v, -nx, -nz) : null;
        const oMobility = pushO ? 1 : soft && v === this.host.player ? this.shoveMobility(o, nx, nz) : null;
        const invV = (vMobility ?? 1) / v.mass;
        const invO = (oMobility ?? 1) / o.mass;
        const invSum = invV + invO;

        if (invSum <= 0 || !isFinite(invSum)) return;

        const corr = Math.max(coll.overlap - 0.01, 0) / invSum;
        if (isFinite(corr)) {
          separateAlongRoad(v, -nx * corr * invV, -nz * corr * invV);
          separateAlongRoad(o, nx * corr * invO, nz * corr * invO);
        }

        if (soft) {
          if (v === this.host.player || o === this.host.player) this.host.player.softContact(approach);
          if (approach <= 0 || (vMobility === null && oMobility === null)) return;
          const jn = approach / invSum;
          v.applyImpulse(-nx * jn * (vMobility ?? 1), -nz * jn * (vMobility ?? 1));
          o.applyImpulse(nx * jn * (oMobility ?? 1), nz * jn * (oMobility ?? 1));
          if (vMobility !== null && vMobility > 0 && v.role === 'traffic') {
            v.receivingShove = true;
            spinKick(v, o, -nx * jn * vMobility, -nz * jn * vMobility, CONFIG.TRAFFIC_SHOVE_SPIN_GAIN);
          }
          if (oMobility !== null && oMobility > 0 && o.role === 'traffic') {
            o.receivingShove = true;
            spinKick(o, v, nx * jn * oMobility, nz * jn * oMobility, CONFIG.TRAFFIC_SHOVE_SPIN_GAIN);
          }
          return;
        }

        const playerRam = (v === this.host.player && o.role !== 'police' && this.playerRams(o))
          || (o === this.host.player && v.role !== 'police' && this.playerRams(v));
        const jn = (1 + CONFIG.VEHICLE_RESTITUTION) * approach / invSum;
        v.applyImpulse(-nx * jn, -nz * jn, approach);
        o.applyImpulse(nx * jn, nz * jn, approach);
        this.spinOnHit(v, o, -nx * jn, -nz * jn);
        this.spinOnHit(o, v, nx * jn, nz * jn);
        if (v.role === 'traffic' && o.role !== 'traffic') crashReact(v, o, -nx * jn, -nz * jn, approach);
        if (o.role === 'traffic' && v.role !== 'traffic') crashReact(o, v, nx * jn, nz * jn, approach);

        const reducedMass = (v.mass * o.mass) / (v.mass + o.mass);
        const energy = 0.5 * reducedMass * approach * approach;
        let dmgV = (energy / v.mass) * CONFIG.DAMAGE_SCALE;
        let dmgO = (energy / o.mass) * CONFIG.DAMAGE_SCALE;

        // --- Morte instantânea (só em batida catastrófica) ---
        // Era 30 m/s para QUALQUER veículo (incluindo um civic parado): comum em perseguição.
        // Agora 38 m/s = 137 km/h de fechamento; frontal pesado sobe para 30 m/s (108 km/h).
        if (v === this.host.player || o === this.host.player) {
          const other = v === this.host.player ? o : v;
          const sign = v === this.host.player ? -1 : 1;
          const pfx = Math.sin(this.host.player.angle), pfz = Math.cos(this.host.player.angle);
          const frontal = sign * (pfx * nx + pfz * nz) < -0.7;
          const heavier = other.mass >= this.host.player.mass * 1.8 || other.spec.cls === 'heavy';
          if (other['role'] !== 'police' && (approach > INSTANT_DEATH_ANY || (frontal && approach > INSTANT_DEATH_FRONTAL && heavier))) {
            this.host.player.hp = 0;
            this.host.player.alive = false;
            this.graphics.addPopupOverlay(this.host.player.pos.x, 3.5, this.host.player.pos.y, 'IMPACTO FATAL', '#ff2b2b');
          }
        }

        // --- Cap + cooldown SÓ no dano ao JOGADOR ---
        // A viatura continua levando dano cheio (com o COP_DMG_VS_PLAYER dela, mais abaixo): derrubar
        // polícia segue recompensador. O jogador é que deixa de tomar 74 por hit a 28 m/s.
        const playerIsV = v === this.host.player;
        const playerIsO = o === this.host.player;
        if (playerIsV || playerIsO) {
          if (this.playerDamageCooldown > 0) {
            // Cooldown ativo: zera o dano ao jogador, física/impulso continua (acima).
            if (playerIsV) dmgV = 0; else dmgO = 0;
          } else {
            // Fora do cooldown: capa por hit e arma o cooldown.
            if (playerIsV) dmgV = Math.min(dmgV, PLAYER_MAX_HIT);
            else dmgO = Math.min(dmgO, PLAYER_MAX_HIT);
            this.playerDamageCooldown = PLAYER_DAMAGE_CD;
          }
        }

        const oldVAlive = v.alive;
        const oldOAlive = o.alive;

        if (v['role'] === 'police') dmgV *= copDamageTaken(o);
        if (o['role'] === 'police') dmgO *= copDamageTaken(v);

        const copMult = CONFIG.COP_IMPACT_MULT[clamp(Math.round(this.waves.heat) - 1, 0, 4)];
        if (playerIsV || playerIsO) {
          const pl = this.host.player;
          const other = playerIsV ? o : v;
          const s = playerIsV ? 1 : -1;
          const mult = copMult * playerHitZoneMult(Math.sin(pl.angle), Math.cos(pl.angle), s * nx, s * nz, Math.sin(other.angle), Math.cos(other.angle));
          if (playerIsV) dmgV *= mult; else dmgO *= mult;
        }

        if (dmgV > 0) v.damage(dmgV);
        if (dmgO > 0) o.damage(dmgO);

        // A viatura só se atordoa batendo NO JOGADOR. Antes qualquer encostão dava 0,6 s a 25%
        // da velocidade e ainda travava a ré (nextState exige c.stun <= 0): costurar o trânsito —
        // e o empurrão no civil, que é o trabalho dela — virava autoparalisia. Bater no civil
        // agora custa só dano, como no gênero.
        if (v['role'] === 'police' && o === this.host.player) this.police.stun(v, 0.6);
        if (o['role'] === 'police' && v === this.host.player) this.police.stun(o, 0.6);

        if (v === this.host.player || o === this.host.player) {
          if (this.hitCooldown <= 0) {
            const pDmg = v === this.host.player ? dmgV : dmgO;
            this.graphics.sparks(this.host.player.pos.x, this.host.player.pos.y, 0xff2b2b, Math.min(25, pDmg * 1.5));
            this.audio.crash(clamp(pDmg * 0.05, 0.1, 1.0));
            this.hitCooldown = 0.5;
          }
          const cop = v === this.host.player && o['role'] === 'police' ? o : (o === this.host.player && v['role'] === 'police' ? v : null);
          const justDied = (cop === o && oldOAlive && !o.alive) || (cop === v && oldVAlive && !v.alive);
          if (cop && justDied && !this.host.player.temporaryPolice) {
            this.waves.combo = Math.min(CONFIG.COMBO_MAX, this.waves.combo + 0.6);
            this.waves.comboTimer = CONFIG.COMBO_WINDOW;

            // 1. Atualiza a variável local e o Signal do Angular na hora
            this.wallet.cash += 75;
            this.gameState.cash.set(this.wallet.cash);

            // 2. Registra na telemetria da Run para persistência no servidor
            this.runs.enfileirar({type: 'takedown', amount: 75});

            this.gameState.toast('TAKEDOWN POLICIAL +$75', '#ffd23f');
            this.graphics.addPopupOverlay(cop.pos.x, 3.5, cop.pos.y, 'VIATURA DESTRUÍDA', '#ff2b2b');
          }
          const px = this.host.player.pos.x, pz = this.host.player.pos.y;
          if (playerRam && this.police.witnessCrime(px, pz)) {
            this.waves.patrolWitness(px, pz);
            this.waves.heat = Math.max(this.waves.heat,
              Math.min(CONFIG.HEAT_CRASH_CAP, this.waves.heat + CONFIG.HEAT_PER_CRASH * this.police.escalation.reaggro));
          }
        }

        const midX = (v.pos.x + o.pos.x) / 2;
        const midY = (v.pos.y + o.pos.y) / 2;
        this.graphics.sparks(midX, midY, 0xffd23f, Math.min(16, approach));
        if (v === this.host.player || o === this.host.player) this.graphics.addShake(Math.min(1.5, approach * 0.05));

        if (approach > 12) {
          this.audio.crash(approach / 40);
          this.graphics.debris(midX, midY, approach * 0.4);
        }

        if (approach > 22) {
          if (v['role'] !== 'police' && v !== this.host.player) this.graphics.explosion(v.pos.x, v.pos.y, 0xff8a3d, 14);
          if (o['role'] !== 'police' && o !== this.host.player) this.graphics.explosion(o.pos.x, o.pos.y, 0xff8a3d, 14);
          this.traffic.panicNear(midX, midY, 45);
        }
      });
    }
  }

  separateVehicles(): void {
    for (const v of this._allVehicles) {
      this.grid.query(v.pos.x, v.pos.y, (o: Vehicle) => {
        if (v === o || v.id >= o.id) return;
        if (v.trailer === o || o.trailer === v) return;
        // T05: o passe de separação também respeita a altura.
        if (!verticalOverlap(v, o)) return;

        const coll = vehicleContact(v, o);
        if (!coll?.collide) return;

        const nx = -coll.nx, nz = -coll.nz;
        const invV = 1 / v.mass;
        const invO = 1 / o.mass;
        const corr = Math.max(coll.overlap - 0.01, 0) / (invV + invO);

        separateAlongRoad(v, -nx * corr * invV, -nz * corr * invV);
        separateAlongRoad(o, nx * corr * invO, nz * corr * invO);
      });
    }
  }
}

export function playerHitZoneMult(pfx: number, pfz: number, tx: number, tz: number, ofx: number, ofz: number): number {
  const d = pfx * tx + pfz * tz;
  if (d > 0.7) return 1;
  if (d < -0.5) return CONFIG.PLAYER_HIT_REAR_MULT;
  if (-(ofx * tx + ofz * tz) > 0.7) return 1;
  return CONFIG.PLAYER_HIT_SCRAPE_MULT;
}

export function copDamageTaken(other: Vehicle): number {
  if (other.role === 'player') return CONFIG.COP_DMG_VS_PLAYER;
  return other.role === 'police' ? CONFIG.COP_DMG_VS_POLICE : CONFIG.COP_DMG_VS_TRAFFIC;
}
