/**
 * Fachadas do prédio: [parede, detalhe, neon_unused, classe].
 * O 3º e o 4º elementos existem só para preservar a assinatura original
 * (drawFacadeGlow destrutura `[, , neon, cls]` mas não usa).
 * 8 variações de tecido urbano GTA IV: brownstone, concreto, industrial, beige,
 * marrom-escuro, grafite, verde-cinza, terracota apagada.
 */
export const FACADE_PALETTE: ReadonlyArray<readonly [string, string, string, string]> = [
  ['#5a4a42', '#3f342e', '#8a6a3a', 'low'],    // brownstone
  ['#4a4a4e', '#35353a', '#8a6a3a', 'low'],    // concreto cinza-escuro
  ['#4a4844', '#33312e', '#8a6a3a', 'low'],
  ['#5c5348', '#42392f', '#8a6a3a', 'low'],    // beige sujo
  ['#3a3630', '#282420', '#8a6a3a', 'mid'],    // marrom-escuro
  ['#4a4844', '#33312e', '#8a6a3a', 'mid'],    // grafite
  ['#3e4a45', '#2a332f', '#8a6a3a', 'mid'],    // verde-cinza
  ['#5a4a3a', '#3f3328', '#8a6a3a', 'high'],   // terracota apagada
];

/**
 * FAMÍLIAS DE FACHADA (facades.ts): cores por família, não por tile.
 * Cada família recebe 4 variantes de parede (as 4 sementes do atlas) mais a
 * cor de detalhe (peitoril/verga/cornija), a cor de vidro do dia e o acento
 * (toldo, azulejo, veneziana, faixa de loja) que dá a identidade do tecido.
 * Mantém a faixa de saturação GTA IV: parede 10-25%, acento saturado só em
 * detalhe pequeno (toldo, placa, azulejo), como em `FACADE_PALETTE`.
 */
export interface FacadeFamilyColors {
  readonly walls: readonly [string, string, string, string];
  readonly detail: string;
  readonly glass: string;
  readonly accent: string;
}

export const FACADE_FAMILIES: Readonly<Record<string, FacadeFamilyColors>> = {
  office: {
    walls: ['#bdb4a2', '#c8bfae', '#ada493', '#b5ab98'],
    detail: '#f0e8d6', glass: '#2a3a46', accent: '#5c7a8a',
  },
  glasstower: {
    walls: ['#5b7686', '#66808f', '#4f6a7a', '#708a99'],
    detail: '#dfe6ea', glass: '#22323e', accent: '#8fa9b8',
  },
  warehouse: {
    walls: ['#94907f', '#a29d8b', '#86826f', '#9a9584'],
    detail: '#e6e0cf', glass: '#2b3a42', accent: '#a86a3c',
  },
  deco: {
    walls: ['#e0d0aa', '#e8dab8', '#d3c19a', '#dbc9a4'],
    detail: '#f5efdd', glass: '#33383f', accent: '#b25a2e',
  },
  tenement: {
    walls: ['#9c6248', '#a86c50', '#8f5540', '#a2604a'],
    detail: '#e8ddc6', glass: '#2a3138', accent: '#c2703a',
  },
  rowhouse: {
    walls: ['#c96a44', '#d99a44', '#9c7c55', '#b45a3c'],
    detail: '#f2ead6', glass: '#2c3339', accent: '#3f6a58',
  },
  veranda: {
    walls: ['#ded4be', '#e7dfcb', '#d2c6ae', '#e0d7c2'],
    detail: '#f6f0e0', glass: '#2f3d46', accent: '#3f8a74',
  },
  shuttered: {
    walls: ['#b09a78', '#a89070', '#bda887', '#9c8666'],
    detail: '#f0e6d0', glass: '#2b3238', accent: '#4f7a5e',
  },
  shoplow: {
    walls: ['#b0a080', '#a89878', '#b8a98b', '#9e8e6e'],
    detail: '#f0e8d4', glass: '#2b3238', accent: '#c26232',
  },
};

/** Vidro durante o dia: reflete cinza, não céu azul. */
export const WINDOW_DAY     = '#1a1e22';
export const WINDOW_DAY_ALT = '#151a1e';
export const WINDOW_DAY_HI  = '#20242a';

/** Vidro aceso à noite: âmbar sujo, não dourado. */
export const WINDOW_NIGHT    = '#c88a3a';
export const WINDOW_NIGHT_HI = '#b8965a';
