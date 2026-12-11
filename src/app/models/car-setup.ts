import type { PartMods } from './part';

/**
 * ACERTO DO CARRO (setup) — os sliders de 5 paradas do TUNNING (P0.6 / §5.4)
 * e o DRAWER AVANÇADO da Fase 2 (§5.4.3): relação final, molas, altura,
 * barras, cambagem, balanço de freio e bloqueio do diferencial.
 *
 * Peça é hardware; acerto é intenção. Cada eixo vai de -2 a +2 com o CENTRO
 * como padrão seguro: quem nunca mexer não perde nada. O setup é POR CARRO
 * (peça é compartilhada, personalidade é do carro), grátis, e o servidor é o
 * dono da faixa válida — o front aplica localmente para a física responder na
 * hora e o servidor valida/devolve o `effectiveSpec`.
 *
 * A ordem de aplicação do spec é: base → PF → PEÇAS → SETUP. Os modificadores
 * do setup seguem a MESMA convenção das peças (percentuais que somam antes de
 * multiplicar), então entram pelo mesmo `applyPartMods` — um único ponto de
 * aplicação, e o juiz de traço enxerga exatamente o mesmo carro.
 *
 * FASE 2 (modelo, decisão §8 do TUNNING): o avançado é um DELTA sobre os
 * três eixos, guardado no MESMO documento `setup`. Mexer num slider simples
 * reescreve o grupo avançado dele (o macro escreve o estado fino — ver
 * `GRUPO_DO_EIXO`); campo avançado ≠ 0 marca o eixo como CUSTOM. Campo cuja
 * PEÇA não está instalada não vale nada: a poda acontece na APLICAÇÃO
 * (`desbloqueios`), nunca no JSON — reinstalou a peça, o acerto volta.
 *
 * ⚠️ ESPELHO: `felony-backend/src/seed/setup.data.ts` tem as MESMAS constantes
 * e fórmulas (o servidor valida e aplica no juiz). Mudou aqui, mude lá —
 * `tests/setup.spec.ts` do backend cobra a paridade dos números.
 */

/** Os três eixos do modo simples. Inteiros de -2 a +2; 0 = centro (fábrica). */
export interface CarSetup {
  /** -2 = arrancada … +2 = final (troca aceleração por velocidade máxima). */
  marcha: number;
  /** -2 = estável/presa … +2 = solta/drift (curva vs drift, o "diferencial"). */
  curva: number;
  /** -2 = conforto/terra … +2 = firme/pista (grip de asfalto vs uso fora dela). */
  suspensao: number;
  /** Fase 2: ajuste fino por campo. Ausente/vazio = tudo de fábrica. */
  advanced?: AdvancedSetup;
}

/**
 * O AJUSTE AVANÇADO (TUNNING §5.4.3/§5.4.5). Cada campo é um passo inteiro
 * (sem campo livre): -2..2, exceto `diffLock` (0..100, centro 50 = neutro).
 * Campo só vale se a PEÇA que o libera estiver instalada (ver
 * `SETUP_AVANCADO_DESBLOQUEIO`) — efeito FLAT, sem envelope: a peça já
 * "pagou" ao abrir o campo.
 */
export interface AdvancedSetup {
  /** CÂMBIO — relação final: + = longa (mais final, menos arranque). */
  finalDrive?: number;
  /** SUSPENSÃO — mola dianteira: + = rígida (subesterça, traseira pregada). */
  springFront?: number;
  /** SUSPENSÃO — mola traseira: + = rígida (responde mais, traseira solta). */
  springRear?: number;
  /** SUSPENSÃO — altura: + = mais BAIXO (mais G no asfalto, pior na terra). */
  rideHeight?: number;
  /** CURVA — barra estabilizadora dianteira: + = rígida (G com traseira pregada). */
  arbFront?: number;
  /** CURVA — barra estabilizadora traseira: + = rígida (G com traseira solta). */
  arbRear?: number;
  /** CURVA — cambagem dianteira: + = mais negativa (mais G, pior fora de estrada). */
  camberFront?: number;
  /** CURVA — cambagem traseira: + = mais negativa (mais G, pior fora de estrada). */
  camberRear?: number;
  /** FREIO — balanço: + = traseiro (rotacional, menos eficiente). */
  brakeBias?: number;
  /** CURVA — bloqueio do diferencial 0..100 (50 = neutro): + = tração e G, solta a traseira. */
  diffLock?: number;
}

export type AdvancedField = keyof AdvancedSetup;

export const SETUP_PADRAO: Readonly<CarSetup> = Object.freeze({ marcha: 0, curva: 0, suspensao: 0 });

export function setupPadrao(): CarSetup {
  return { ...SETUP_PADRAO };
}

export type SetupAxis = 'marcha' | 'curva' | 'suspensao';

/**
 * Efeito de CADA parada do slider, em % sobre o spec efetivo. Pequeno de
 * propósito (TUNNING §5.4.6): o acerto refina a peça, não substitui — nos
 * extremos soma no máximo ~4–6% no atributo principal.
 *
 * Sinais: para `marcha`, positivo = marcha LONGA (mais final, menos arranque).
 * Para `curva`, positivo = solta/drift (perde G, ganha resposta e drift).
 * Para `suspensao`, positivo = pista (ganha grip, piora fora de estrada —
 * `offroad` positivo = PIOR, mesma convenção das peças).
 */
export const SETUP_EFEITO_POR_CLIQUE = {
  marcha: { accel: -2, maxSpeed: 1.5 },
  curva: { maxLateralG: -2, steerMax: 1, driftGrip: -2 },
  suspensao: { grip: 2, maxLateralG: 1, offroad: 3 },
} as const;

/**
 * FASE 2 — efeito de CADA passo avançado, em % (TUNNING §5.4.3, decisão §8).
 * Mesma convenção das peças e dos eixos simples; os sinais seguem a física
 * do `Vehicle` (`driftGrip` MAIOR = traseira pregada no drift; `offroad`
 * positivo = PIOR). Para `diffLock` o passo é o índice (valor − 50) / 25,
 * então 0% = -2 e 100% = +2 — 50% é o neutro de fábrica e não gera mods.
 *
 * A tabela é FLAT (sem envelope): o campo só EXISTE quando a peça ajustável
 * está instalada — o bônus da peça é ter aberto o ajuste.
 *
 * ⚠️ Formato travado pelo teste de paridade: UM campo por linha.
 */
export const SETUP_AVANCADO_POR_CLIQUE = {
  finalDrive: { accel: -1, maxSpeed: 0.75 },
  springFront: { steerMax: -0.5, driftGrip: 0.5 },
  springRear: { steerMax: 0.5, driftGrip: -0.5 },
  rideHeight: { maxLateralG: 0.5, offroad: 2 },
  arbFront: { maxLateralG: 0.5, driftGrip: 0.5 },
  arbRear: { maxLateralG: 0.5, driftGrip: -0.5 },
  camberFront: { maxLateralG: 0.5, offroad: 0.5 },
  camberRear: { maxLateralG: 0.5, offroad: 0.5 },
  brakeBias: { brake: -0.5, driftGrip: -0.5 },
  diffLock: { maxLateralG: 0.5, driftGrip: -1, offroad: -1 },
} as const;

/**
 * FASE 2 — o tier MÍNIMO da peça que libera cada campo (TUNNING §5.4.4: "a
 * peça abre o envelope"). O slot de cada campo é fixo (`SLOT_DO_AVANCADO`):
 * câmbio de competição (T3) libera a relação final; coilover (T2) libera
 * molas e altura; suspensão de pista (T3) libera barras e cambagem; freio
 * esportivo (T2) libera o balanço; pneu de composto (T2+) libera o bloqueio
 * do diferencial — como o diferencial é o SLIDER de curva e não uma peça
 * (decisão 3 do §8), quem abre o bloqueio é a mesma peça que amplia o
 * envelope da curva.
 *
 * ⚠️ Formato travado pelo teste de paridade: UM campo por linha.
 */
export const SETUP_AVANCADO_DESBLOQUEIO = {
  finalDrive: 3,
  springFront: 2,
  springRear: 2,
  rideHeight: 2,
  arbFront: 3,
  arbRear: 3,
  camberFront: 3,
  camberRear: 3,
  brakeBias: 2,
  diffLock: 2,
} as const;

/** Slot cuja peça instalada libera o campo avançado. */
export const SLOT_DO_AVANCADO: Readonly<Record<AdvancedField, 'gearbox' | 'suspension' | 'brake' | 'tire'>> = {
  finalDrive: 'gearbox',
  springFront: 'suspension',
  springRear: 'suspension',
  rideHeight: 'suspension',
  arbFront: 'suspension',
  arbRear: 'suspension',
  camberFront: 'suspension',
  camberRear: 'suspension',
  brakeBias: 'brake',
  diffLock: 'tire',
};

export const CAMPOS_AVANCADOS = Object.keys(SETUP_AVANCADO_POR_CLIQUE) as AdvancedField[];

/** Presets de um clique (TUNNING §5.4.2): escrevem os três eixos de uma vez. */
export interface SetupPreset {
  id: string;
  label: string;
  setup: CarSetup;
}

export const SETUP_PRESETS: readonly SetupPreset[] = [
  { id: 'rua',   label: 'RUA',   setup: { marcha: 0,  curva: 0,  suspensao: -1 } },
  { id: 'pista', label: 'PISTA', setup: { marcha: 1,  curva: -1, suspensao: 2 } },
  { id: 'drift', label: 'DRIFT', setup: { marcha: -1, curva: 2,  suspensao: 1 } },
  { id: 'fuga',  label: 'FUGA',  setup: { marcha: 2,  curva: -1, suspensao: 1 } },
];

/**
 * Tiers instalados nos slots relevantes ao acerto (0 = slot vazio). O
 * envelope do modo simples usa câmbio/pneu/suspensão; o freio entra na Fase
 * 2 pelo balanço de frenagem.
 */
export interface SetupTiers {
  gearbox: number;
  tire: number;
  suspension: number;
  brake: number;
}

/**
 * O ENVELOPE (TUNNING §5.4.4): o slider nunca fica bloqueado, mas a peça
 * ajustável instalada AMPLIA o efeito de cada clique — é o que faz comprar
 * peça ajustável "abrir" o carro. Multiplicador por eixo, a partir dos tiers
 * instalados (0 = sem peça no slot).
 */
export interface SetupEnvelope {
  marcha: number;
  curva: number;
  suspensao: number;
}

export function envelopeDoSetup(tiers: { gearbox: number; tire: number; suspension: number }): SetupEnvelope {
  return {
    // Câmbio instalado: cada clique de marcha vale +50%.
    marcha: 1 + (tiers.gearbox >= 1 ? 0.5 : 0),
    // Pneu de composto (T2+) abre o grip da curva; suspensão de pista (T3+) também.
    curva: 1 + (tiers.tire >= 2 ? 0.25 : 0) + (tiers.suspension >= 3 ? 0.25 : 0),
    // Coilover (T2+) em diante: cada clique de suspensão vale +50%.
    suspensao: 1 + (tiers.suspension >= 2 ? 0.5 : 0),
  };
}

/**
 * FASE 2 — quais campos avançados estão liberados pelas peças instaladas
 * (tier ≥ o mínimo da tabela). Campo bloqueado NÃO gera modificador — a
 * poda é na aplicação, então um JSON adulterado não vira buff escondido (o
 * juiz de traço faz a mesma poda no servidor).
 */
export function desbloqueiosDoAvancado(tiers: SetupTiers): Record<AdvancedField, boolean> {
  const out = {} as Record<AdvancedField, boolean>;
  for (const campo of CAMPOS_AVANCADOS) {
    out[campo] = tiers[SLOT_DO_AVANCADO[campo]] >= SETUP_AVANCADO_DESBLOQUEIO[campo];
  }
  return out;
}

/** Passo efetivo de um campo: o próprio valor, exceto diffLock ((v−50)/25). */
function passoDoCampo(campo: AdvancedField, valor: number): number {
  return campo === 'diffLock' ? (valor - 50) / 25 : valor;
}

/**
 * Modificadores do AJUSTE AVANÇADO (Fase 2), na convenção das peças. Campos
 * bloqueados (peça não instalada) contribuem ZERO — a poda é na aplicação.
 */
export function modsDoAvancado(
  advanced: AdvancedSetup | undefined,
  desbloqueios: Record<AdvancedField, boolean>,
): PartMods {
  const mods: PartMods = {};
  if (!advanced) return mods;
  const add = (chave: keyof PartMods, valor: number) => {
    if (valor) mods[chave] = (mods[chave] ?? 0) + valor;
  };
  for (const campo of CAMPOS_AVANCADOS) {
    const valor = advanced[campo];
    // `undefined` = campo não mexido. O ZERO só é neutro nos campos -2..2 —
    // diffLock 0 (aberto) é um acerto VÁLIDO: quem decide é o passo.
    if (valor === undefined || valor === null || !desbloqueios[campo]) continue;
    const passo = passoDoCampo(campo, valor);
    if (!passo) continue;
    for (const [stat, porPasso] of Object.entries(SETUP_AVANCADO_POR_CLIQUE[campo])) {
      add(stat as keyof PartMods, passo * (porPasso as number));
    }
  }
  return mods;
}

/**
 * Modificadores do setup na convenção das peças — entram no spec pelo mesmo
 * `applyPartMods`, junto com as peças. Centro (0,0,0) sem avançado devolve
 * {}: o carro fica exatamente de fábrica (a promessa do "centro é sempre
 * seguro").
 *
 * `desbloqueios` (Fase 2): quem chama conhece as peças do carro (a física e
 * o dyno SEMPRE passam). Omitido = tudo liberado (só teste de tabela usa).
 */
export function modsDoSetup(
  setup: CarSetup,
  envelope: SetupEnvelope = { marcha: 1, curva: 1, suspensao: 1 },
  desbloqueios?: Record<AdvancedField, boolean>,
): PartMods {
  const e = SETUP_EFEITO_POR_CLIQUE;
  const mods: PartMods = {};
  const add = (chave: keyof PartMods, valor: number) => {
    if (valor) mods[chave] = (mods[chave] ?? 0) + valor;
  };
  add('accel', setup.marcha * e.marcha.accel * envelope.marcha);
  add('maxSpeed', setup.marcha * e.marcha.maxSpeed * envelope.marcha);
  add('maxLateralG', setup.curva * e.curva.maxLateralG * envelope.curva);
  add('steerMax', setup.curva * e.curva.steerMax * envelope.curva);
  add('driftGrip', setup.curva * e.curva.driftGrip * envelope.curva);
  add('grip', setup.suspensao * e.suspensao.grip * envelope.suspensao);
  add('maxLateralG', setup.suspensao * e.suspensao.maxLateralG * envelope.suspensao);
  add('offroad', setup.suspensao * e.suspensao.offroad * envelope.suspensao);
  if (setup.advanced) {
    const libera = desbloqueios ?? (Object.fromEntries(CAMPOS_AVANCADOS.map((c) => [c, true])) as Record<AdvancedField, boolean>);
    const fino = modsDoAvancado(setup.advanced, libera);
    for (const [chave, valor] of Object.entries(fino)) add(chave as keyof PartMods, valor as number);
  }
  return mods;
}

const eixo = (v: unknown): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 0;
  return Math.min(2, Math.max(-2, n));
};

/**
 * Normaliza o bloco avançado: inteiros em -2..2 (diffLock: múltiplo de 25
 * entre 0 e 100). Zeros e o neutro (diffLock 50) são REMOVIDOS — "sem campo"
 * = "de fábrica". Sem campo válido, devolve `undefined`.
 */
export function normalizarAvancado(bruto: unknown): AdvancedSetup | undefined {
  if (typeof bruto !== 'object' || bruto === null) return undefined;
  const obj = bruto as Record<string, unknown>;
  const out: AdvancedSetup = {};
  for (const campo of CAMPOS_AVANCADOS) {
    const cru = obj[campo];
    if (cru === undefined || cru === null) continue;
    if (campo === 'diffLock') {
      const n = Math.round(Number(cru) / 25) * 25;
      if (!Number.isFinite(n)) continue;
      const v = Math.min(100, Math.max(0, n));
      if (v !== 50) out.diffLock = v;
      continue;
    }
    const v = eixo(cru);
    if (v !== 0) out[campo] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Normaliza um setup vindo de fora (API ou estado antigo): inteiro e na faixa
 * -2..2. O servidor valida de novo — aqui é só para a UI nunca desenhar lixo.
 */
export function normalizarSetup(bruto: unknown): CarSetup {
  const obj = (bruto ?? {}) as Record<string, unknown>;
  const setup: CarSetup = { marcha: eixo(obj['marcha']), curva: eixo(obj['curva']), suspensao: eixo(obj['suspensao']) };
  const advanced = normalizarAvancado(obj['advanced']);
  if (advanced) setup.advanced = advanced;
  return setup;
}

export * from './car-setup-ui';
