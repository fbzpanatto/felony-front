/**
 * PALETA DO MUNDO.
 *
 * REGRA DESTE ARQUIVO: só cor de PRÉDIO, CHÃO, MOBILIÁRIO URBANO e DETALHE mora
 * aqui. Atmosfera (céu, sol, névoa, hemisférica) é governada por
 * `models/daytime.ts` — a tabela de keyframes —, e a cor do semáforo é
 * governada por `PALETTE.sig*` abaixo.
 *
 * Bloco de construção (Liberty City / GTA IV):
 *   Fachadas, telhados, chão de quadra, materiais base (concreto, tijolo,
 *   madeira, aço) — dessaturados na faixa 10–25% de saturação. Isso dá o "peso"
 *   de metrópole cinza que o dono pediu, sem mexer no clima do jogo.
 *
 * Bloco de atmosfera (Vice City / original):
 *   Céu azul, sol quente, hemisférica clara. Mantido para que o dia seja
 *   claro e o GTA IV fique só nos prédios.
 */

export const PALETTE = {
  // ── Concreto e pedra — MATERIAIS DE CONSTRUÇÃO (GTA IV) ─────────
  concrete:   0x6a6a68,
  concreteHi: 0x82807a,
  concreteLo: 0x4a4a48,
  asphalt:    0x222630,
  sidewalk:   0xCCCCCC,

  // ── Tijolo e ocre (GTA IV) ──────────────────────────────────────
  brick:      0x5a3a2e,
  brickDark:  0x3f2a22,
  sandstone:  0x8a7a62,
  wood:       0x4a3828,
  rust:       0x6a3a28,

  // ── Verde institucional (GTA IV) ────────────────────────────────
  leaf:       0x2a3524,
  turf:       0x2a3a28,
  patina:     0x5a6e5e,
  parkGreen:  0x3a4230,

  // ── Metal (GTA IV) ──────────────────────────────────────────────
  metal:      0x6a6a6a,
  metalDark:  0x3a3a3c,
  iron:       0x4a453e,
  steel:      0x8a8884,

  // ── Detalhe (GTA IV) ────────────────────────────────────────────
  dark:       0x222224,
  marble:     0x9a9690,
  glassDark:  0x1a2226,

  // ── Saturação reservada — LETREIROS, HIDRANTE, ZONA (GTA IV) ────
  accentRed:    0x8a2a24,
  accentAmber:  0xc89440,
  accentGreen:  0x4a6a3a,
  accentBlue:   0x3a5a72,
  accentWhite:  0xc8c4bc,

  // ── Atmosfera — ORIGINAL (Vice City) ────────────────────────────
  // Estes valores só são usados como default de init do renderer; a curva
  // real do dia vem de `models/daytime.ts` (SKY_KEYS).
  skyTop:     0x77bced,
  skyBottom:  0xd8ecff,
  fog:        0x6fb7ee,
  hemiSky:    0xbfd8ff,
  hemiGround: 0x4a5670,
  sunWarm:    0xfff6e0,
  moonCool:   0x6f8cff,

  // ── Semáforo — ORIGINAL (Vice City) ─────────────────────────────
  sigRed:    0xff2b2b,
  sigYellow: 0xffd23f,
  sigGreen:  0x3dff9e,

  // ── Zonas de serviço — GTA IV (overlay sutil) ───────────────────
  zoneSafe:   0x3a6a4a,
  zoneHome:   0x8a7a3a,
  zoneRepair: 0x3a5a6a,
  zoneBus:    0x8a7a3a,
} as const;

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
export const SHOP_WALLS: ReadonlyArray<readonly [string, string]> = [
  ['shopWallStone', 'shopTrimStone'],
  ['shopWallSand', 'shopTrimSand'],
  ['shopWallBrick', 'shopTrimBrick'],
  ['shopWallSlate', 'shopTrimSlate'],
  ['shopWallTeal', 'shopTrimTeal'],
  ['shopWallUmber', 'shopTrimUmber'],
  ['shopWallCream', 'shopTrimCream'],
  ['shopWallOlive', 'shopTrimOlive'],
  ['shopWallRose', 'shopTrimRose'],
  ['shopWallRust', 'shopTrimRust'],
  ['shopWallPale', 'shopTrimPale'],
  ['shopWallMustard', 'shopTrimMustard'],
];

export const HOUSE_LOOKS: ReadonlyArray<readonly [string, string, string]> = [
  ['houseWhite', 'houseTrimWood', 'houseRoofClay'],
  ['houseCream', 'houseTrimWhite', 'houseRoofSlate'],
  ['houseSage', 'houseTrimWhite', 'houseRoofBrown'],
  ['houseSky', 'houseTrimWhite', 'houseRoofSlate'],
  ['houseBlush', 'houseTrimWhite', 'houseRoofTeal'],
  ['houseClay', 'houseTrimCream', 'houseRoofBrown'],
  ['houseWood', 'houseTrimCream', 'houseRoofSlate'],
  ['houseWhite', 'houseTrimDark', 'houseRoofRed'],
  ['houseCream', 'houseTrimWood', 'houseRoofRed'],
];

export const WALLS_AMERICAN: ReadonlyArray<readonly [string, string]> = [
  ['amWallRed', 'amTrimRed'], ['amWallBrown', 'amTrimBrown'], ['amWallTan', 'amTrimTan'], ['amWallGrey', 'amTrimGrey'],
  ['amWallGreen', 'amTrimGreen'], ['shopWallBrick', 'shopTrimBrick'],
];

export const WALLS_EUROPEAN: ReadonlyArray<readonly [string, string]> = [
  ['euWallLime', 'euTrimLime'], ['euWallGrey', 'euTrimGrey'], ['euWallHoney', 'euTrimHoney'], ['euOchre', 'euTrimOchre'],
  ['euSienna', 'euTrimSienna'], ['euRose', 'euTrimRose'], ['euYellow', 'euTrimYellow'], ['euDutchBrick', 'euTrimDutch'],
];

export const WALLS_LATIN: ReadonlyArray<readonly [string, string]> = [
  ['laWhite', 'laBlue'], ['laWhite', 'laGreen'], ['laWallBlue', 'laTrimBlue'], ['laWallPink', 'laTrimPink'],
  ['laWallYellow', 'laTrimYellow'], ['laWallGreen', 'laTrimGreen'], ['laWallOchre', 'laTrimOchre'], ['laBrick', 'laTrimConcrete'],
];

export const HOUSE_LOOKS_AMERICAN: ReadonlyArray<readonly [string, string, string]> = [
  ['amHouseWhite', 'houseTrimDark', 'amRoofClay'], ['amHouseBlue', 'houseTrimWhite', 'amRoofDark'],
  ['amHouseYellow', 'houseTrimWhite', 'amRoofClay'], ['amHouseGrey', 'houseTrimWhite', 'amRoofDark'],
  ['amWallRed', 'houseTrimWhite', 'amRoofGreen'], ['amHouseWhite', 'houseTrimWood', 'amRoofGreen'],
];

export const HOUSE_LOOKS_EUROPEAN: ReadonlyArray<readonly [string, string, string]> = [
  ['euWallLime', 'euTrimLime', 'euZinc'], ['euRose', 'euTrimRose', 'euTerracotta'], ['euYellow', 'euTrimYellow', 'euTerracotta'],
  ['euDutchBrick', 'euTrimDutch', 'houseRoofSlate'], ['euOchre', 'euTrimOchre', 'euTerracotta'], ['euWallGrey', 'euTrimGrey', 'euZinc'],
];

export const HOUSE_LOOKS_LATIN: ReadonlyArray<readonly [string, string, string]> = [
  ['laWhite', 'laBlue', 'laClay'], ['laWallPink', 'laTrimPink', 'laClay'], ['laWallYellow', 'laTrimYellow', 'laClay'],
  ['laWallBlue', 'laTrimBlue', 'houseRoofClay'], ['laWallGreen', 'laTrimGreen', 'laClay'], ['laBrick', 'laTrimConcrete', 'houseRoofBrown'],
];

export const SHOP_SOLIDS: Readonly<Record<string, number>> = {
  centralStone: 0xcfad82, centralCornice: 0xd9ba91, centralBrick: 0xa0553b,
  centralOlive: 0x4c5037, centralBlue: 0x465e6c, centralBronze: 0x423f2d,
  centralWalnut: 0x6b4227, centralOak: 0xa37346, centralPlaster: 0xb98c5e,
  centralFloor: 0xb29574, centralShade: 0x574437, centralLinen: 0xffd08b,
  shopWallStone: 0x9d9892, shopTrimStone: 0xb9b4ac,
  shopWallSand: 0xb3a692, shopTrimSand: 0xcbc0ae,
  shopWallBrick: 0x6d4638, shopTrimBrick: 0x8e7a6c,
  shopWallSlate: 0x4e5a68, shopTrimSlate: 0x737d88,
  shopWallTeal: 0x3f5b60, shopTrimTeal: 0x66797c,
  shopWallUmber: 0x3f3d42, shopTrimUmber: 0x625f62,
  shopWallCream: 0xc2b28f, shopTrimCream: 0xd6cbb2,
  shopWallOlive: 0x6c6d55, shopTrimOlive: 0x8d8e78,
  shopWallRose: 0xa17a74, shopTrimRose: 0xbfa39c,
  shopWallRust: 0x87533a, shopTrimRust: 0xa8876f,
  shopWallPale: 0x7c919d, shopTrimPale: 0xa5b4bc,
  shopWallMustard: 0xa58745, shopTrimMustard: 0xc2ab74,
  cinemaBronze: 0xae8050,
  houseWhite: 0xd2ccbe, houseCream: 0xcbbb9a, houseSage: 0x8d9a80, houseSky: 0x8ca3b0,
  houseBlush: 0xbd978a, houseClay: 0xa4684c, houseWood: 0x69493a,
  houseTrimWhite: 0xe2dccf, houseTrimCream: 0xd2c5aa, houseTrimWood: 0x54392b, houseTrimDark: 0x34353a,
  houseRoofClay: 0x8c4a32, houseRoofSlate: 0x464b53, houseRoofTeal: 0x3f5e5e, houseRoofBrown: 0x5a4335,
  houseRoofRed: 0x6f3a30, houseDoor: 0x4a3226, houseChimney: 0x74493a,
  shopChimney: 0x6a4436,
  jpDeckGreen: 0x5d7468, amDeckSilver: 0x8b8c88, euDeckLead: 0x666d72, laDeckClay: 0x9a6a50, laDeckLime: 0xa89f8e, shopFlash: 0x8f8b82,
  roofPlanter: 0x7d5240, roofPlant: 0x5c7a50, roofVent: 0x6e7073, roofLinen: 0xd8d2c4, roofLinenBlue: 0x7f9bb0, roofPad: 0x9a968c, roofPot: 0x9a5c42,
  shopRoofLight: 0xa6a093, shopRoofGravel: 0x6a665f, shopTank: 0x8f9296, shopSolar: 0x1f2d44, shopWood: 0x6a4d39,
  tankWood: 0x6a4d39, tankFittings: 0x41494d,
  ruCopper: 0x5d7569, ruGold: 0xa28a54, ptTileBlue: 0xb5c3c7, ptTileGreen: 0xb6c3b8,
  cnTimberRed: 0x793d33,
  shopSteel: 0x7e8387, shopSkylight: 0x4a6470, shopCrossRed: 0xc0342c, shopCream: 0xd9d0bd,
  shopGlass: 0x2c3a46, shopFrame: 0x24262a, shopCurtain: 0xd8d0be, windowGlass: 0x2c3a46, shopInterior: 0x8a6947,
  marketFruitGold: 0xd6972b, marketFruitRed: 0xa24b32,
  kitMetal: 0x6a6e72, kitTrimCream: 0xd6ccb4, kitTrimDark: 0x3c3f42, kitTrimGreen: 0x3e5a48, kitTrimRed: 0x6a2c27, kitTrimBlue: 0x2f4a5c,
  shopShutter: 0x83868a, shopRoof: 0x5a5753, shopUnit: 0xb4b1a9, shopPipe: 0x5f6063,
  shopAwningRed: 0x8e443e, shopAwningTeal: 0x3c6263, shopAwningTan: 0xb4895c,
  shopPlatePink: 0xb84a78, shopPlateRed: 0xa8332e, shopPlateCream: 0xe6dcc6, shopPlateBlue: 0x2f6f86,
  shopPlateDark: 0x23252b,
  amWallRed: 0x7c3f30, amTrimRed: 0xb8a58f, amWallBrown: 0x5f4335, amTrimBrown: 0xc2b49c, amWallTan: 0xa98f6e, amTrimTan: 0xd1c4ac,
  amWallGrey: 0x6f6c68, amTrimGrey: 0xb7b2a8, amWallConcrete: 0xa29d94, amWallGreen: 0x4a5a4c, amTrimGreen: 0xc9c3b2,
  amHouseWhite: 0xd6d2c8, amHouseBlue: 0x7f95a6, amHouseYellow: 0xc9b27a, amHouseGrey: 0x8c8f8e, amRoofShingle: 0x4f4a46,
  amRoofDark: 0x37393d, amRoofClay: 0x9c4a34, amRoofGreen: 0x3f5144,
  euWallLime: 0xcfc4ae, euTrimLime: 0xe2d9c7, euWallGrey: 0xb7aea0, euTrimGrey: 0xd3cbbd, euWallHoney: 0xc2a36f, euTrimHoney: 0xdccaa4,
  euOchre: 0xb98a46, euTrimOchre: 0xdcc79d, euSienna: 0x9c5a3c, euTrimSienna: 0xd9c3a3, euRose: 0xb98474, euTrimRose: 0xe0cfc0,
  euYellow: 0xc9aa5e, euTrimYellow: 0xe3d6b4, euDutchBrick: 0x5e3a30, euTrimDutch: 0xdcd6ca, euZinc: 0x59616b, euTerracotta: 0xa7573a,
  euShutterGreen: 0x3f5a48, euShutterBrown: 0x5a4030, euIron: 0x22252a, euPlateGreen: 0x2f4a3c, euPlateBurgundy: 0x5c2a30,
  laWhite: 0xdcd6c8, laBlue: 0x2f6f7a, laWallBlue: 0x6f9bb0, laTrimBlue: 0xe2dccc, laWallPink: 0xc58f8a, laTrimPink: 0xe6d9cc,
  laWallYellow: 0xcfae5c, laTrimYellow: 0xe8dfc6, laWallGreen: 0x7fa28a, laTrimGreen: 0xe4decf, laWallOchre: 0xbb8748, laTrimOchre: 0xe6d8bc,
  laGreen: 0x3e6a52, laClay: 0xa5583a, laBrick: 0x8a4f37, laConcrete: 0x8f9296, laTrimConcrete: 0xb6b3ab, laPlateGreen: 0x2f6a4c,
  laRoughCream: 0xded2b6, laRoughSand: 0xc1ae8f, laBandOchre: 0xab7d4b, laBandOlive: 0x717950,
  parkWater: 0x3e6f7f, parkPath: 0xb7a98e, parkPathDark: 0x8e8373,
  parkRide: 0xc8743a, parkHedge: 0x4b6b3a, gasCanopy: 0xd7d3c8, gasBlue: 0x244785, gasGold: 0xf4bc24, gasDeck: 0x343c4b, lotAsphalt: 0x3b3d42, lotLine: 0xc9c6bb,
  carRed: 0x8c3a32, carBlue: 0x3f5a78, carWhite: 0xc9c6bd, carGrey: 0x5d6166, carYellow: 0xb59a45,
  contRed: 0x8e3f33, contBlue: 0x35587a, contGreen: 0x3f6650, contOrange: 0xb76a30, contGrey: 0x7a7e82,
  pitchGreen: 0x6f8247, pitchDark: 0x5f7240, pitchLine: 0xdddaca, seatRed: 0x8e443e, seatBlue: 0x3d5a6e, seatGreen: 0x3c6263, seatYellow: 0xb4895c,
  standConcrete: 0xa39a8a, standBrick: 0x8e5f4b,
  lawnGreen: 0x4f7d34, lawnLight: 0x4f7d34, lawnTuft: 0x4f7d34, grass: 0x4f7d34, parkWaterDeep: 0x2e5a6c, parkRock: 0x8a877e, parkGravel: 0xc4b89c, parkSoil: 0x5e4632, parkTile: 0xb9b3a4,
  courtConcrete: 0xa6a69e, poolWater: 0x3fa3bd, poolDeck: 0xcfc6b2, courtClay: 0xa85c3c, courtBlue: 0x3a6a8a, courtFence: 0x4a5a58, boatWhite: 0xe4e0d6, boatRed: 0xb5402f,
  domeWhite: 0xe8e4da, domeCopper: 0x6f9a87, tongueRed: 0x8e443e, umbrellaCream: 0xe8dcc0, umbrellaRed: 0xb84a3c, umbrellaBlue: 0x3e7a96, floodSteel: 0x96968d,
  treeGreen: 0x5a8040, treeDeep: 0x3f6a3c, treeSage: 0x7f9460, treePine: 0x355a48, treePalm: 0x6f9a48, treePink: 0xd99aa8, treeBlush: 0xe6b8bc,
  treeAmber: 0xc98a38, treeRust: 0xa8552e, treeYellow: 0xd8b63c, treeViolet: 0x8a70b0, treeBark: 0x5a4636, treeBarkDark: 0x40332b, treeBarkPale: 0x8a7a64,
  shrubGreen: 0x4f7a42, shrubOlive: 0x6a8246, hedgeLeaf: 0x4a7440, bloomWhite: 0xf0ece0,
};

export const SHOP_SIGNS: Readonly<Record<string, number>> = {
  signCyan: 0x66e8ff, signPink: 0xff6fa8, signAmber: 0xffc46a, signRed: 0xff5a4a, signWhite: 0xfff4e6,
};

export const SHOP_PLATES: ReadonlyArray<readonly [string, string]> = [
  ['shopPlatePink', 'signWhite'],
  ['shopPlateRed', 'signAmber'],
  ['shopPlateCream', 'signRed'],
  ['shopPlateBlue', 'signWhite'],
  ['shopPlateDark', 'signCyan'],
  ['shopPlateDark', 'signPink'],
];

export const PLATES_AMERICAN: ReadonlyArray<readonly [string, string]> = [
  ['shopPlateRed', 'signWhite'], ['shopPlateBlue', 'signWhite'], ['shopPlateCream', 'signRed'], ['shopPlateDark', 'signAmber'],
];

export const PLATES_EUROPEAN: ReadonlyArray<readonly [string, string]> = [
  ['euPlateGreen', 'signWhite'], ['euPlateBurgundy', 'signWhite'], ['shopPlateDark', 'signAmber'], ['shopPlateCream', 'shopPlateDark'],
];

export const PLATES_LATIN: ReadonlyArray<readonly [string, string]> = [
  ['shopPlatePink', 'signWhite'], ['shopPlateBlue', 'signAmber'], ['shopPlateCream', 'signRed'], ['laPlateGreen', 'signWhite'],
];
