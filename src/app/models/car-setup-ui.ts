import type { AdvancedField, SetupAxis } from './car-setup';

// ── Metadados de UI (só o front conhece: nomes de intenção, não números) ────

export interface SetupAxisUi {
  key: SetupAxis;
  label: string;
  /** As cinco paradas, de -2 a +2 (índice 2 = centro). */
  stops: readonly [string, string, string, string, string];
  /** Uma frase de consequência por parada — nada de camber/toe no simples. */
  dicas: readonly [string, string, string, string, string];
}

export const SETUP_AXES_UI: readonly SetupAxisUi[] = [
  {
    key: 'marcha',
    label: 'MARCHA',
    stops: ['ARRANCADA', 'CURTA', 'EQUILIBRADA', 'LONGA', 'FINAL'],
    dicas: [
      '+arranque, −final',
      '+arranque, −um pouco de final',
      'padrão de fábrica',
      '+final, −um pouco de arranque',
      '+final, −arranque',
    ],
  },
  {
    key: 'curva',
    label: 'NA CURVA',
    stops: ['SEGURA', 'PRESA', 'NORMAL', 'SOLTA', 'DRIFT'],
    dicas: [
      'carro mais seguro, traseira bem presa',
      'traseira presa, curva firme',
      'padrão de fábrica',
      'traseira começa a sair',
      'solta a traseira de propósito (espaço)',
    ],
  },
  {
    key: 'suspensao',
    label: 'SUSPENSÃO',
    stops: ['CONFORTO', 'RUA', 'ESPORTIVA', 'FIRME', 'PISTA'],
    dicas: [
      'melhor na terra, macia',
      'um pouco melhor na terra',
      'padrão de fábrica',
      'melhor no asfalto',
      'ótima no asfalto, ruim na terra',
    ],
  },
];

// ── FASE 2: metadados do drawer avançado (TUNNING §5.4.3) ───────────────────

/** Grupos do drawer, na ordem do painel do TUNNING. */
export type SetupAdvancedGroup = 'cambio' | 'suspensao' | 'curva' | 'freio';

/**
 * O MACRO reescreve o fino (decisão §8): ao mexer num eixo simples, os
 * campos avançados do grupo dele voltam a zero — o slider é a intenção
 * macro e não convive com um ajuste fino contraditório. O freio não tem
 * eixo simples (ficou para o avançado, decisão 7 do §8).
 */
export const GRUPO_DO_EIXO: Readonly<Record<SetupAxis, readonly AdvancedField[]>> = {
  marcha: ['finalDrive'],
  curva: ['arbFront', 'arbRear', 'camberFront', 'camberRear', 'diffLock'],
  suspensao: ['springFront', 'springRear', 'rideHeight'],
};

export interface SetupAdvancedFieldUi {
  key: AdvancedField;
  label: string;
  /** As cinco paradas — para diffLock, mapeadas a 0/25/50/75/100. */
  stops: readonly [string, string, string, string, string];
  dicas: readonly [string, string, string, string, string];
  /** O que libera o campo (texto do cadeado quando bloqueado). */
  unlockLabel: string;
}

export interface SetupAdvancedGroupUi {
  key: SetupAdvancedGroup;
  label: string;
  /** Eixo simples que o grupo refina (null = só existe no avançado). */
  axis: SetupAxis | null;
  fields: readonly SetupAdvancedFieldUi[];
}

export const SETUP_ADVANCED_UI: readonly SetupAdvancedGroupUi[] = [
  {
    key: 'cambio',
    label: 'CÂMBIO',
    axis: 'marcha',
    fields: [
      {
        key: 'finalDrive',
        label: 'RELAÇÃO FINAL',
        stops: ['ARRANCADA', 'CURTA', 'ORIGINAL', 'LONGA', 'FINAL'],
        dicas: [
          'muito +arranque, −final',
          '+arranque, −um pouco de final',
          'relação de fábrica',
          '+final, −um pouco de arranque',
          'muita +final, −arranque',
        ],
        unlockLabel: 'ABRE COM CÂMBIO T3 (CLOSE-RATIO/SEQUENCIAL)',
      },
    ],
  },
  {
    key: 'suspensao',
    label: 'SUSPENSÃO',
    axis: 'suspensao',
    fields: [
      {
        key: 'springFront',
        label: 'MOLA DIANTEIRA',
        stops: ['MACIA+', 'MACIA', 'ORIGINAL', 'RÍGIDA', 'RÍGIDA+'],
        dicas: [
          'dianteira livre: responde, traseira solta',
          'dianteira um pouco mais livre',
          'mola de fábrica',
          'vira menos, traseira pregada',
          'subesterço de verdade',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T2 (COILOVER)',
      },
      {
        key: 'springRear',
        label: 'MOLA TRASEIRA',
        stops: ['MACIA+', 'MACIA', 'ORIGINAL', 'RÍGIDA', 'RÍGIDA+'],
        dicas: [
          'traseira pregada, vira menos',
          'traseira um pouco mais pregada',
          'mola de fábrica',
          'responde mais, traseira solta',
          'sobresterço de verdade',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T2 (COILOVER)',
      },
      {
        key: 'rideHeight',
        label: 'ALTURA',
        stops: ['ALTA+', 'ALTA', 'ORIGINAL', 'BAIXA', 'BAIXA+'],
        dicas: [
          'muito melhor na terra, −G no asfalto',
          'melhor na terra',
          'altura de fábrica',
          '+G no asfalto, pior na terra',
          'raspando: máximo de G, terrível na terra',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T2 (COILOVER)',
      },
    ],
  },
  {
    key: 'curva',
    label: 'CURVA',
    axis: 'curva',
    fields: [
      {
        key: 'arbFront',
        label: 'BARRA DIANTEIRA',
        stops: ['MACIA+', 'MACIA', 'ORIGINAL', 'RÍGIDA', 'RÍGIDA+'],
        dicas: [
          '−G, traseira solta',
          'um pouco menos de G',
          'barra de fábrica',
          '+G, traseira pregada',
          'muito +G, traseira pregada',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 (PISTA)',
      },
      {
        key: 'arbRear',
        label: 'BARRA TRASEIRA',
        stops: ['MACIA+', 'MACIA', 'ORIGINAL', 'RÍGIDA', 'RÍGIDA+'],
        dicas: [
          '−G, traseira pregada',
          'um pouco menos de G',
          'barra de fábrica',
          '+G, traseira solta',
          'muito +G, traseira solta',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 (PISTA)',
      },
      {
        key: 'camberFront',
        label: 'CAMBAGEM DIANTEIRA',
        stops: ['RETA+', 'RETA', 'ORIGINAL', 'NEGATIVA', 'NEGATIVA+'],
        dicas: [
          '−G em curva, melhor na terra',
          'um pouco menos de G',
          'cambagem de fábrica',
          '+G em curva, pior na terra',
          'máximo de G dianteiro, ruim na terra',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 (PISTA)',
      },
      {
        key: 'camberRear',
        label: 'CAMBAGEM TRASEIRA',
        stops: ['RETA+', 'RETA', 'ORIGINAL', 'NEGATIVA', 'NEGATIVA+'],
        dicas: [
          '−G em curva, melhor na terra',
          'um pouco menos de G',
          'cambagem de fábrica',
          '+G em curva, pior na terra',
          'máximo de G traseiro, ruim na terra',
        ],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 (PISTA)',
      },
      {
        key: 'diffLock',
        label: 'BLOQUEIO DO DIFERENCIAL',
        stops: ['ABERTO', 'SOLTO', 'EQUILIBRADO', 'PRESO', 'TRAVADO'],
        dicas: [
          'controle total, ruim na terra',
          'mais controle no drift',
          'diferencial de fábrica',
          '+tração, traseira mais solta',
          'travado: tração e G, traseira solta',
        ],
        unlockLabel: 'ABRE COM PNEU T2 (COMPOSTO)',
      },
    ],
  },
  {
    key: 'freio',
    label: 'FREIO',
    axis: null,
    fields: [
      {
        key: 'brakeBias',
        label: 'BALANÇO DE FREIO',
        stops: ['DIANT.+', 'DIANT.', 'EQUILÍBRIO', 'TRAS.', 'TRAS.+'],
        dicas: [
          'muito estável e eficiente',
          'estável na freada',
          'balanço de fábrica',
          'rotacional na entrada',
          'giro de verdade, pouco eficiente',
        ],
        unlockLabel: 'ABRE COM FREIO T2',
      },
    ],
  },
];
