import { CONFIG } from '../../models/constants';
import type { PartMods, PartSlot, PartTier } from '../../models/part';

/**
 * PREÇO DAS PEÇAS — a mesma régua para todas, ancorada no que o jogo JÁ cobra.
 *
 * Três ideias, nesta ordem:
 *
 * 1. **Quanto vale a peça?** Cada ponto percentual vale diferente conforme o
 *    atributo. Aderência e velocidade máxima são o que o jogador sente; freio é
 *    menos glamouroso; peso é ouro (o carro empurra, não é empurrado). A soma
 *    ponderada vira um "poder" em % de aderência equivalente.
 *
 * 2. **Quanto custa esse poder?** A curva é a DOS PNEUS QUE JÁ EXISTEM:
 *    +15% de aderência = $500 (Sport), +30% = $1.500 (Semi-Slick), +45% =
 *    $3.000 (Slick). Interpolar essa reta é o que impede a peça nova de nascer
 *    mais cara por dólar que o pneu que o jogador já compra há meses.
 *
 * 3. **Quanto custa a RARIDADE?** Cada peça ocupa um slot e é uma instância
 *    única (motor, turbo, pneu...). O fator de slot e o de tier existem para um
 *    motor de protótipo não sair mais barato que um pneu slick — a progressão
 *    precisa de degraus.
 *
 * O resultado é arredondado em $10 para não parecer planilha.
 */

/** Peso de cada 1% de modificador, em % de aderência equivalente. */
const PESO_DO_ATRIBUTO: Readonly<Record<keyof PartMods, number>> = {
  maxSpeed: 1.0,
  accel: 0.85,
  brake: 0.55,
  grip: 1.0,
  maxLateralG: 0.85,
  driftGrip: 0.85,
  // Peso é invertido na conta: -4% de massa vale +4 × 1.3.
  mass: 1.3,
  hp: 0.35,
  // Offroad é PENALIDADE (positivo = pior na terra): invertido como o peso.
  // steerMax só aparece no acerto (que não é vendido), mas o peso fica pronto.
  offroad: 0.5,
  steerMax: 0.8,
  // Nitro vale pelo que entrega: potência é velocidade de verdade enquanto o
  // frasco está aberto (caro); duração é conforto de uso (barato).
  boostPower: 1.2,
  boostDuration: 0.35,
};

/** Quanto mais exclusivo o slot, mais caro por ponto de poder. */
const FATOR_DO_SLOT: Readonly<Record<PartSlot, number>> = {
  engine: 2.0,
  turbo: 2.2,
  // Câmbio é a escolha "arrancada vs final": acessível para ser a primeira
  // decisão, com o sequencial pesando no bolso.
  gearbox: 1.8,
  brake: 1.4,
  suspension: 1.5,
  chassis: 1.6,
  // Nitro é um frasco consumível na prática: prêmio de slot baixo.
  nitro: 1.2,
  // Pneus usam preço de tabela do catálogo, não a régua.
  tire: 1,
};

/** Engenharia de cada degrau: o tier 4 não custa 4× o tier 1 à toa. */
const FATOR_DO_TIER: Readonly<Record<PartTier, number>> = { 1: 1.0, 2: 1.35, 3: 1.8, 4: 2.4 };

/**
 * Âncoras da curva de preço (bonus de aderência em %, preço em reais).
 * Espelham `TIRE_CATALOG` do backend: Sport 15%/$500, Semi-Slick 30%/$1.500,
 * Slick 45%/$3.000. Mudou o pneu no seed? Mude aqui — e vice-versa.
 */
const ANCORAS_DE_PODER: readonly (readonly [number, number])[] = [
  [0, 0], [15, 500], [30, 1500], [45, 3000],
];

/**
 * Quanto o jogador realista fatura por minuto de "risco sustentado".
 *
 * Derivado das PRÓPRIAS fórmulas de pagamento do jogo (não é chute):
 *  - contramão a 25 m/s: 25/15 × 0,005 = 0,00833 por primo × onda;
 *  - alta velocidade a 25 m/s: 25/19,44 × 0,004 = 0,00514;
 *  - fina a cada ~8 s: 0,01 / 8 = 0,00125;
 *  - drift: ~0,0007 (média observada da integral de slip × duração).
 *  Total teórico ≈ 0,0154/s. Ninguém sustenta 100% disso (trânsito, curva,
 *  tiro da polícia): 35% de uptime é o número honesto → 0,33 por primo × onda
 *  POR MINUTO. Bate com o orçamento anti-cheat de $50/s do backend.
 */
const RENDA_POR_PRIMO_ONDA_MINUTO = 0.33;

/** Fronteira em que cada tier foi desenhado para ser comprado (mostrada na UI). */
export const TIER_FRONTEIRA: Readonly<Record<PartTier, { km: number; wave: number }>> = {
  1: { km: 2, wave: 2 },
  2: { km: 5, wave: 3 },
  3: { km: 10, wave: 5 },
  4: { km: 20, wave: 8 },
};

/**
 * GATE DE CARREIRA por tier (TUNNING P0.5): T1/T2 sempre à venda; T3 abre na
 * fronteira km 10 e T4 na km 20. O servidor cobra na compra
 * (`TIER_GATE_KM` no backend); aqui é só para a oficina mostrar o cadeado.
 */
export const TIER_GATE_KM: Readonly<Record<PartTier, number>> = { 1: 0, 2: 0, 3: 10, 4: 20 };

/** Poder da peça em % de aderência equivalente (pode ser negativo em peça ruim). */
export function poderDaPeca(mods: PartMods): number {
  let poder = 0;
  for (const chave of Object.keys(mods) as (keyof PartMods)[]) {
    const valor = mods[chave] ?? 0;
    // mass e offroad são invertidos: alívio de peso é ganho; piora offroad é perda.
    poder += chave === 'mass' || chave === 'offroad' ? -valor * PESO_DO_ATRIBUTO[chave] : valor * PESO_DO_ATRIBUTO[chave];
  }
  return poder;
}

/** Trecho linear da curva dos pneus (extrapola 1%/ $100 depois do slick). */
function precoDoPoder(poder: number): number {
  const p = Math.max(0, poder);
  for (let i = 1; i < ANCORAS_DE_PODER.length; i++) {
    const [x0, y0] = ANCORAS_DE_PODER[i - 1];
    const [x1, y1] = ANCORAS_DE_PODER[i];
    if (p <= x1) return y0 + ((p - x0) / (x1 - x0)) * (y1 - y0);
  }
  const ultimo = ANCORAS_DE_PODER[ANCORAS_DE_PODER.length - 1];
  return ultimo[1] + (p - ultimo[0]) * 100;
}

/**
 * Preço de tabela de uma peça, em reais.
 *
 * É DETERMINÍSTICO: a oficina, a bancada e o servidor chegam ao mesmo número a
 * partir de (slot, tier, mods). O servidor continua sendo a autoridade da
 * COBRANÇA — o cliente só exibe.
 */
export function precoDaPeca(slot: PartSlot, tier: PartTier, mods: PartMods): number {
  const bruto = precoDoPoder(poderDaPeca(mods)) * FATOR_DO_SLOT[slot] * FATOR_DO_TIER[tier];
  return Math.max(100, Math.round(bruto / 10) * 10);
}

/** Primo da distância à casa (o mesmo `PRIME_MULTIPLIERS` de 100 posições). */
export function primoDaFronteira(km: number): number {
  const tabela = CONFIG.PRIME_MULTIPLIERS;
  const i = Math.min(Math.max(Math.floor(km), 0), tabela.length - 1);
  return tabela[i];
}

/**
 * Renda estimada em $/min para uma fronteira e uma onda.
 * Não é promessa: é a régua usada para explicar o preço no painel.
 */
export function rendaPorMinuto(km: number, wave: number): number {
  return RENDA_POR_PRIMO_ONDA_MINUTO * primoDaFronteira(km) * Math.max(1, wave);
}

/** Quantos minutos de fuga naquela fronteira/onda pagam a peça. */
export function minutosDeFuga(preco: number, km: number, wave: number): number {
  return preco / rendaPorMinuto(km, wave);
}

/** Texto curto de retorno ("≈ 51 min no km 2, onda 2") para a UI. */
export function paybackDaPeca(preco: number, tier: PartTier): { minutos: number; km: number; wave: number; texto: string } {
  const { km, wave } = TIER_FRONTEIRA[tier];
  const minutos = Math.round(minutosDeFuga(preco, km, wave));
  return { minutos, km, wave, texto: `≈ ${minutos} min de fuga no km ${km}, onda ${wave}` };
}
