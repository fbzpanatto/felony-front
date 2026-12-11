import type { PartMods, PartSlot } from '../../models/part';
import { PART_BY_ID } from './parts-catalog';

export function partArt(slot: PartSlot, partId?: string): string {
  return partId && PART_BY_ID.has(partId)
    ? `hud/parts/models/${partId}.webp`
    : `hud/parts/${slot}.webp`;
}

/** Linha pronta para a UI: "VEL. MÁXIMA +7%". */
export interface ModLine {
  label: string;
  value: string;
  /** true quando o número ajuda o carro (em peso, MENOS é melhor). */
  positivo: boolean;
}

const ROTULO: Readonly<Record<keyof PartMods, string>> = {
  maxSpeed: 'VEL. MÁXIMA',
  accel: 'ACELERAÇÃO',
  brake: 'FREIO',
  grip: 'PEGADA DO PNEU',
  maxLateralG: 'CAPACIDADE NA CURVA',
  driftGrip: 'ADERÊNCIA TRASEIRA NO DRIFT',
  offroad: 'FORA DE ESTRADA',
  steerMax: 'ESTERÇO MÁX.',
  hp: 'LATARIA (PV)',
  mass: 'PESO',
  boostPower: 'NITRO — POTÊNCIA',
  boostDuration: 'NITRO — DURAÇÃO',
};

/** Ordem de leitura: o que o jogador sente primeiro. */
const ORDEM: readonly (keyof PartMods)[] = [
  'maxSpeed', 'accel', 'brake', 'grip', 'maxLateralG', 'driftGrip', 'offroad', 'steerMax', 'mass', 'hp',
  'boostPower', 'boostDuration',
];

/**
 * Traduz modificadores em linhas de UI. A bancada e a oficina mostram a MESMA
 * ficha — antes cada tela teria a sua e uma acabaria dizendo "+4%" onde a
 * outra diz "−4%" (peso é o caso clássico).
 */
export function modLines(mods: PartMods): ModLine[] {
  const linhas: ModLine[] = [];
  for (const chave of ORDEM) {
    const valor = mods[chave];
    if (!valor) continue;
    if (chave === 'driftGrip' && valor < 0) {
      linhas.push({
        label: 'TRASEIRA MAIS SOLTA NO DRIFT',
        value: `${Math.abs(valor)}% menos aderência`,
        positivo: true,
      });
      continue;
    }
    // Peso e offroad andam ao contrário: MENOS é melhor. O offroad positivo
    // aparece em vermelho de propósito — é o custo da peça de pista, não bônus.
    const beneficio = chave === 'mass' || chave === 'offroad' ? valor < 0 : valor > 0;
    linhas.push({
      label: ROTULO[chave],
      value: `${valor > 0 ? '+' : '−'}${Math.abs(valor)}%`,
      positivo: beneficio,
    });
  }
  return linhas;
}

/** Soma a build inteira para o cabeçalho ("+13% VEL · +10% ACE"). */
export function sumModLines(mods: readonly PartMods[]): ModLine[] {
  const total: PartMods = {};
  for (const m of mods) {
    for (const chave of Object.keys(m) as (keyof PartMods)[]) {
      total[chave] = (total[chave] ?? 0) + (m[chave] ?? 0);
    }
  }
  return modLines(total);
}
