/**
 * FAIXA TÉRREA: uma tira de 14 m x 14 m (14 m = o período de repetição do material) cuja
 * faixa INFERIOR de 3 m é o que a caixa de térreo do `BuildingKit` amostra: a caixa tem 3 m
 * de altura e UV por autoUV, então só o intervalo v = 0..3/14 do tile chega à tela. Desenhar
 * a loja nesses 3 m é o que transforma o térreo chapado de hoje em vitrine, toldo e placa.
 * Quatro baías de 3,5 m: vitrine, porta dupla, vitrine com toldo e portão de enrolar.
 */
/** Período da tira de térreo (o mesmo 14 m dos estilos pintados) e a faixa de loja. */
export const STORE_PERIOD_M = 14;
export const STORE_BAND_M = 3;

export const STORE_BAYS = 4;

export interface StoreThemeConfig {
  readonly wallBase: string;
  readonly wallAlt: string;
  readonly masonryStyle: 'ashlar' | 'brick' | 'stone' | 'concrete';
  readonly jointColor?: string;
  readonly plinthColor: string;
  readonly fasciaColor: string;
  readonly signColors: readonly [string, string, string];
  readonly signTextColor: string;
  readonly frameColor: string;
  readonly awningColors: readonly [string, string, string];
  readonly shutterColor: string;
  readonly pilasterColor: string;
}

export const STORE_THEMES: Readonly<Record<string, StoreThemeConfig>> = {
  yellow: {
    wallBase: '#cfbd8e',
    wallAlt: '#c4b182',
    masonryStyle: 'ashlar',
    jointColor: 'rgba(105, 88, 55, 0.40)',
    plinthColor: '#4a3d2e',
    fasciaColor: '#5c4a36',
    signColors: ['#20382c', '#541c22', '#1c2838'],
    signTextColor: '#f4e4bc',
    frameColor: '#36281e',
    awningColors: ['#781e24', '#244c34', '#1c304a'],
    shutterColor: '#968872',
    pilasterColor: '#baa87c',
  },
  brick: {
    wallBase: '#944e3c',
    wallAlt: '#844232',
    masonryStyle: 'brick',
    jointColor: 'rgba(55, 26, 18, 0.45)',
    plinthColor: '#362824',
    fasciaColor: '#462620',
    signColors: ['#1c3626', '#4e181c', '#282422'],
    signTextColor: '#f4ead4',
    frameColor: '#26201e',
    awningColors: ['#1c3826', '#6a1820', '#26303e'],
    shutterColor: '#5e5854',
    pilasterColor: '#7c3e30',
  },
  stone: {
    wallBase: '#c6c0b2',
    wallAlt: '#b8b2a4',
    masonryStyle: 'stone',
    jointColor: 'rgba(110, 105, 95, 0.35)',
    plinthColor: '#464648',
    fasciaColor: '#545456',
    signColors: ['#222428', '#1c2834', '#302820'],
    signTextColor: '#f2eee6',
    frameColor: '#24262a',
    awningColors: ['#1c2838', '#2a2a2c', '#223228'],
    shutterColor: '#8a8a8e',
    pilasterColor: '#aea89c',
  },
  burgundy: {
    wallBase: '#7c4840',
    wallAlt: '#6a3a34',
    masonryStyle: 'ashlar',
    jointColor: 'rgba(60, 28, 24, 0.45)',
    plinthColor: '#342220',
    fasciaColor: '#4a2622',
    signColors: ['#2e1816', '#1a2c22', '#28201e'],
    signTextColor: '#eec88a',
    frameColor: '#281816',
    awningColors: ['#20402e', '#6c181c', '#322820'],
    shutterColor: '#664e4a',
    pilasterColor: '#6e3c36',
  },
  teal: {
    wallBase: '#567078',
    wallAlt: '#486068',
    masonryStyle: 'ashlar',
    jointColor: 'rgba(38, 56, 62, 0.40)',
    plinthColor: '#243036',
    fasciaColor: '#32424a',
    signColors: ['#1a262e', '#302416', '#222e36'],
    signTextColor: '#e8f0f2',
    frameColor: '#1e2a32',
    awningColors: ['#ba8426', '#142838', '#243c34'],
    shutterColor: '#6e7e86',
    pilasterColor: '#4a646c',
  },
  concrete: {
    wallBase: '#82807c',
    wallAlt: '#72706c',
    masonryStyle: 'concrete',
    jointColor: 'rgba(50, 50, 50, 0.35)',
    plinthColor: '#2c2c2e',
    fasciaColor: '#424244',
    signColors: ['#202226', '#1c2a38', '#3e2418'],
    signTextColor: '#f4f4f4',
    frameColor: '#202022',
    awningColors: ['#243040', '#78241e', '#202022'],
    shutterColor: '#646870',
    pilasterColor: '#6a6864',
  },
};
