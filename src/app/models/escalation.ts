import { CONFIG } from './constants';

/**
 * Escalada da perseguição por ONDA, aberta: vale para qualquer W ≥ 1. Até a última linha de
 * WAVE_ESCALATION (onda 5) ela é a própria tabela — QUANTIDADE de viaturas; dali em diante as
 * viaturas já estão perto do teto e ela sobe em INTENSIDADE pela curva waveIntensity, que
 * satura. Todo campo é monótono em W e tem teto.
 */
export interface WaveEscalation {
  wave: number;
  intensity: number;          // k(W) ∈ [0, 1): 0 até a onda 5, satura depois
  units: number;              // teto de viaturas móveis desta onda (copCap)
  extraUnits: number;         // viaturas móveis além do alvo derivado do heat
  aggrBonus: number;          // somado ao aggr do perfil de heat
  copTop: number;             // m/s: teto de velocidade do interceptor (≤ WAVE_COP_SPEED_MAX)
  tacticUnlockShift: number;  // níveis de heat a menos para corte (ambusher) e flanco/cerco
  heliHeat: number;           // heat a partir do qual o heli é despachado
  coolMult: number;           // × HEAT_COOL_RATE (≤ 1: onda alta esfria mais devagar)
  laylow: number;             // s sem ser visto antes de o heat começar a esfriar
  heatFloor: number;          // ★ abaixo dos quais o heat não esfria (0 = sem piso)
  reaggro: number;            // × ganho de heat por infração (≥ 1)
  escapeLock: number;         // WAVE_ESCAPE_FLOOR·k(W) ∈ [0, 1): 0 = fuga neutra
  pitBonus: number;           // somado à chance de PIT por janela
  pitCooldown: number;        // s entre PITs da mesma viatura
  boxTrigger: number;         // m/s: abaixo disso o esquadrão começa o cerco
  boxHold: number;            // m/s: histerese — cercando, só larga acima disso
  hazardCdMult: number;       // × intervalo entre bloqueios (≤ 1)
  spikeHeat: number;          // heat a partir do qual o viaduto pode receber spikes
  heliLose: number;           // s escondido do heli até ele desistir
}

/** k(W) = 1 − e^(−(W − onda da última linha)/WAVE_INTENSITY_TAU); 0 dentro da tabela. */
export function waveIntensity(w: number): number {
  const over = Math.max(0, w - CONFIG.WAVE_ESCALATION.length);
  return 1 - Math.exp(-over / CONFIG.WAVE_INTENSITY_TAU);
}

/** Teto de viaturas móveis: MAX_POLICE + ⌊(W − 1)·WAVE_UNITS_STEP⌋, nunca acima de MAX_POLICE_HARD. */
export function copCap(w: number): number {
  return Math.min(CONFIG.MAX_POLICE_HARD, CONFIG.MAX_POLICE + Math.floor((w - 1) * CONFIG.WAVE_UNITS_STEP));
}

export function escalationFor(w: number): WaveEscalation {
  const W = Math.max(1, Math.floor(w));
  const rows = CONFIG.WAVE_ESCALATION;
  const last = rows[rows.length - 1];
  const row = rows[Math.min(W, rows.length) - 1];
  const past = Math.max(0, W - rows.length);   // ondas além da tabela
  const k = waveIntensity(W);
  const topSpec = CONFIG.VEHICLES.interceptor.maxSpeed;
  const escapeLock = Math.min(1, Math.max(0, CONFIG.WAVE_ESCAPE_FLOOR)) * k;
  const floorWaves = W - CONFIG.WAVE_HEAT_FLOOR_FROM + 1;
  return {
    wave: W,
    intensity: k,
    units: copCap(W),
    extraUnits: row.extraUnits + Math.floor(past * CONFIG.WAVE_UNITS_STEP),
    aggrBonus: row.aggrBonus + (CONFIG.WAVE_AGGR_MAX - last.aggrBonus) * k,
    copTop: Math.min(CONFIG.WAVE_COP_SPEED_MAX, topSpec + (CONFIG.WAVE_COP_SPEED_MAX - topSpec) * k),
    tacticUnlockShift: Math.min(CONFIG.WAVE_TACTIC_SHIFT_MAX,
      row.tacticUnlockShift + Math.floor(past / CONFIG.WAVE_TACTIC_SHIFT_EVERY)),
    heliHeat: W >= CONFIG.WAVE_HELI_EARLY_WAVE
      ? Math.max(CONFIG.HELI_MIN_HEAT, CONFIG.UNLOCK.heli - 1)
      : CONFIG.UNLOCK.heli,
    coolMult: (1 - escapeLock) / (1 + CONFIG.WAVE_COOL_MULT * (W - 1)),
    laylow: Math.min(CONFIG.WAVE_LAYLOW_MAX, CONFIG.LAYLOW_TIME + CONFIG.WAVE_LAYLOW_ADD * (W - 1)),
    heatFloor: floorWaves > 0 ? Math.min(CONFIG.WAVE_HEAT_FLOOR_MAX, CONFIG.WAVE_HEAT_FLOOR_STEP * floorWaves) : 0,
    reaggro: Math.min(CONFIG.WAVE_REAGGRO_MAX, 1 + CONFIG.WAVE_REAGGRO_MULT * (W - 1)),
    escapeLock,
    pitBonus: CONFIG.WAVE_PIT_BONUS * k,
    pitCooldown: CONFIG.COP_PIT_COOLDOWN * (1 - CONFIG.WAVE_PIT_CD_CUT * k),
    boxTrigger: CONFIG.COP_BOX_TRIGGER_SPEED + CONFIG.WAVE_BOX_SPEED_ADD * k,
    boxHold: CONFIG.COP_BOX_HOLD_SPEED + CONFIG.WAVE_BOX_SPEED_ADD * k,
    hazardCdMult: 1 - (1 - CONFIG.WAVE_HAZARD_CD_MULT) * k,
    spikeHeat: W >= CONFIG.WAVE_SPIKE_EARLY_WAVE
      ? Math.max(CONFIG.ROADBLOCK_HEAT, CONFIG.SPIKE_HEAT - 1)
      : CONFIG.SPIKE_HEAT,
    // Finito com WAVE_ESCAPE_FLOOR neutro: o heli nunca fica impossível de despistar.
    heliLose: (CONFIG.COP_HELI_LOSE + CONFIG.WAVE_HELI_LOSE_ADD * k) / (1 - escapeLock),
  };
}

/**
 * Um quadro de resfriamento do heat (o game loop chama; a simulação usa o mesmo). Depois de
 * e.laylow s sem ser visto, esfria a HEAT_COOL_RATE·e.coolMult. O piso e.heatFloor só segura
 * quem está nele ou acima: um heat abaixo do piso (casa/repintura zeraram e depois veio uma
 * batida) esfria até 0 normalmente. Na onda 1 é exatamente a regra antiga. `floorActive` false
 * (fuga completa, ninguém avistou o jogador desde então) ignora o piso.
 */
export function coolHeat(heat: number, unseen: number, dt: number, e: WaveEscalation, hideout = false, floorActive = true): number {
  // No esconderijo (parado sob cobertura, sem ser visto) o cooldown começa mais cedo e é mais
  // rápido — é a recompensa por se esconder bem. O piso da onda ainda segura: hideout te leva
  // até o piso depressa, não abaixo dele.
  const laylow = hideout ? Math.min(e.laylow, CONFIG.HIDEOUT_LAYLOW) : e.laylow;
  if (unseen <= laylow) return heat;
  const floor = floorActive && heat >= e.heatFloor ? e.heatFloor : 0;
  const rate = CONFIG.HEAT_COOL_RATE * e.coolMult * (hideout ? CONFIG.HIDEOUT_COOL_MULT : 1);
  return Math.max(floor, heat - rate * dt);
}
