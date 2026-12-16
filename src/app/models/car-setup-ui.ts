import type { AdvancedField, SetupAxis } from './car-setup';

// ── Metadados de UI (só o front conhece: nomes de intenção, não números) ────

export interface SetupAxisUi {
  key: SetupAxis;
  label: string;
  stops: readonly [string, string, string];
  /** Uma frase de consequência por parada — nada de camber/toe no simples. */
  dicas: readonly [string, string, string];
}

export const SETUP_AXES_UI: readonly SetupAxisUi[] = [
  {
    key: 'marcha',
    label: 'CÂMBIO',
    stops: ['ARRANCADA', 'NORMAL', 'VELOCIDADE'],
    dicas: ['Arranca mais rápido e perde velocidade final.', 'Resposta de fábrica.', 'Ganha velocidade final e demora mais para arrancar.'],
  },
  {
    key: 'curva',
    label: 'NA CURVA',
    stops: ['GRIP', 'NORMAL', 'DRIFT'],
    dicas: ['A traseira fica mais estável nas curvas.', 'Resposta de fábrica.', 'Facilita soltar a traseira com o freio de mão.'],
  },
  {
    key: 'suspensao',
    label: 'SUSPENSÃO',
    stops: ['TERRA', 'NORMAL', 'ASFALTO'],
    dicas: ['Perde menos velocidade na terra.', 'Resposta de fábrica.', 'Faz curvas mais rápido no asfalto e perde mais velocidade na terra.'],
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
  stops: readonly [string, string, string];
  dicas: readonly [string, string, string];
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
        stops: ['ARRANCADA', 'ORIGINAL', 'FINAL'],
        dicas: ['Arranca mais rápido e perde velocidade final.', 'relação de fábrica', 'Ganha velocidade final e demora mais para arrancar.'],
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
        stops: ['MACIA', 'ORIGINAL', 'RÍGIDA'],
        dicas: ['A frente vira mais e a traseira solta mais fácil.', 'mola de fábrica', 'A frente vira menos.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T2 (COILOVER)',
      },
      {
        key: 'springRear',
        label: 'MOLA TRASEIRA',
        stops: ['MACIA', 'ORIGINAL', 'RÍGIDA'],
        dicas: ['A traseira fica estável e o carro vira menos.', 'mola de fábrica', 'A traseira sai com mais facilidade.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T2 (COILOVER)',
      },
      {
        key: 'rideHeight',
        label: 'ALTURA',
        stops: ['ALTA', 'ORIGINAL', 'BAIXA'],
        dicas: ['Perde menos velocidade na terra e faz curvas mais devagar.', 'altura de fábrica', 'Faz curvas mais rápido e perde mais velocidade na terra.'],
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
        stops: ['MACIA', 'ORIGINAL', 'RÍGIDA'],
        dicas: ['Menos aderência e traseira mais solta.', 'barra de fábrica', 'Mais aderência e traseira mais estável.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 OU SUPERIOR',
      },
      {
        key: 'arbRear',
        label: 'BARRA TRASEIRA',
        stops: ['MACIA', 'ORIGINAL', 'RÍGIDA'],
        dicas: ['Menos aderência e traseira mais estável.', 'barra de fábrica', 'Mais aderência e traseira mais solta.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 OU SUPERIOR',
      },
      {
        key: 'camberFront',
        label: 'CAMBAGEM DIANTEIRA',
        stops: ['RETA', 'ORIGINAL', 'NEGATIVA'],
        dicas: ['Menos aderência na curva e menos arrasto na terra.', 'cambagem de fábrica', 'Mais aderência na curva e mais arrasto na terra.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 OU SUPERIOR',
      },
      {
        key: 'camberRear',
        label: 'CAMBAGEM TRASEIRA',
        stops: ['RETA', 'ORIGINAL', 'NEGATIVA'],
        dicas: ['Menos aderência na curva e menos arrasto na terra.', 'cambagem de fábrica', 'Mais aderência na curva e mais arrasto na terra.'],
        unlockLabel: 'ABRE COM SUSPENSÃO T3 OU SUPERIOR',
      },
      {
        key: 'diffLock',
        label: 'BLOQUEIO DO DIFERENCIAL',
        stops: ['ABERTO', 'EQUILIBRADO', 'TRAVADO'],
        dicas: ['Traseira mais estável e mais arrasto na terra.', 'diferencial de fábrica', 'Faz curvas mais rápido e facilita soltar a traseira.'],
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
        stops: ['FRENTE', 'NORMAL', 'TRASEIRA'],
        dicas: ['Freia mais forte e mantém a traseira estável.', 'balanço de fábrica', 'Freia menos e facilita girar o carro.'],
        unlockLabel: 'ABRE COM FREIO T2',
      },
    ],
  },
];
