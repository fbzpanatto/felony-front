// Ronin MK4 — constantes de proporção.
// Todas as alturas saem do blueprint do JZA80 (1275 mm de altura total):
// cintura a 0.735 H, teto a 0.98 H, capô na ponta a 0.575 H. É a cintura alta
// que separa um cupê dos anos 90 de um cupê dos anos 70 — o vidro lateral tem
// só ~27% da altura do carro.
export const SHELL_INSET = 0.045;
export const SHELL_BEVEL = 0;

export const BOTTOM_RATIO = 0.116;
export const NOSE_RATIO = 0.525;
export const COWL_RATIO = 0.625;
export const BELT_RATIO = 0.625;
export const DECK_RATIO = 0.635;
export const ROOF_RATIO = 0.97;

/** Comprimentos em frações da metade do carro. */
export const COWL_Z = 0.3;
export const ROOF_FRONT_Z = 0.017;
export const ROOF_REAR_Z = 0.342;
export const GLASS_REAR_Z = 0.742;
export const CABIN_REAR_Z = 0.771;

export const CABIN_WIDTH_RATIO = 0.9;
export const CABIN_BEVEL = 0.022;
/** base da cabine mergulhada no corpo: some a emenda do vidro com a cintura */
export const CABIN_BASE_DROP = 0.085;

export const WHEEL_TUCK = 0.2;
export const WHEEL_HALF_FACTOR = 0.5;
export const WELL_CLEARANCE = 0.05;
export const LINER_INSET = 0.006;
export const LINER_THICK = 0.02;

export const ARCH_RX = 1.08;
export const ARCH_RY = 1.02;
export const ARCH_HOLE_FLARE = 0.03;
export const ARCH_DIVISIONS = 20;
/** espessura da aba do para-lama e quanto ela avança para fora da carroçaria */
export const ARCH_LIP = 0.028;
export const ARCH_LIP_GAP = 0.004;

export const PANE_STEP = 0.006;
export const TRIM_STEP = 0.004;
