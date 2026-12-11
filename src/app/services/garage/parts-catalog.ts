import { CONFIG } from '../../models/constants';
import type { PartDef, PartMods, PartSlot, PartTier } from '../../models/part';
import type { TireType } from '../../models/types';
import { precoDaPeca } from './parts-pricing';
import { TIRE_META } from './tire-meta';

/**
 * CATÁLOGO DE PEÇAS (fallback offline + apresentação).
 *
 * O PREÇO e os MODIFICADORES são regra: online vêm do `part_catalog` do
 * servidor (`/catalog` → `parts`). Aqui ficam os mesmos números como espelho
 * para o jogo rodar sem API, e o que NUNCA precisa do servidor para existir:
 * nome, apelido de oficina, ícone e a frase do mecânico.
 *
 * `PART_META` é indexado por id. Uma peça que o servidor mande e o front não
 * conheça é exibida como "PEÇA SEM NOME" em vez de quebrar a bancada — mas o
 * ideal é que os dois catálogos andem juntos (mesma disciplina do CarDex).
 */

interface PartSeed {
  id: string;
  slot: PartSlot;
  tier: PartTier;
  name: string;
  short: string;
  flavor: string;
  icon: string;
  mods: PartMods;
  /** Pneus têm preço de tabela fixo (o mesmo do catálogo do servidor); peças usam a régua. */
  price?: number;
}

const SEEDS: readonly PartSeed[] = [
  // ── MOTOR ──────────────────────────────────────────────────────────────────
  {
    id: 'engine-cam', slot: 'engine', tier: 1, icon: '🔧',
    name: 'Comando de Admissão', short: 'COMANDO 276',
    flavor: 'Comando 276°, marcha lenta tremendo no ponto. O vizinho já sabe que você chegou — e o carro também.',
    mods: { maxSpeed: 4, accel: 3 },
  },
  {
    id: 'engine-head', slot: 'engine', tier: 2, icon: '⚙️',
    name: 'Cabeçote Fluxado', short: 'CABEÇOTE',
    flavor: 'Passou no banco de fluxo de verdade, não no achismo do fórum. Custa caro; o ponteiro agradece.',
    mods: { maxSpeed: 7, accel: 5 },
  },
  {
    id: 'engine-forged', slot: 'engine', tier: 3, icon: '🧰',
    name: 'Bloco Forjado 2.0', short: 'FORJADO',
    flavor: 'Pistão forjado e biela de aço. Feito para aguentar aquilo que você ainda não teve coragem de fazer.',
    mods: { maxSpeed: 10, accel: 7 },
  },
  {
    id: 'engine-race', slot: 'engine', tier: 4, icon: '🏎️',
    name: 'Bloco de Competição', short: 'PROTÓTIPO',
    flavor: 'Sai da caixa com mapa próprio e etiqueta de aviso. Traduzindo: não é para ir ao mercado — e o motor sabe.',
    mods: { maxSpeed: 13, accel: 10, hp: -3 },
  },

  // ── TURBO ──────────────────────────────────────────────────────────────────
  {
    id: 'turbo-junk', slot: 'turbo', tier: 1, icon: '💨',
    name: 'Soprador de Sucata', short: 'SUCATA',
    flavor: 'Achado num desmanche, aspa fria. Assobia mais do que sopra — e você vai amar cada assobio.',
    mods: { accel: 5, maxSpeed: 1, hp: -1 },
  },
  {
    id: 'turbo-street', slot: 'turbo', tier: 2, icon: '🌀',
    name: 'Turbo de Rua', short: 'TURBO RUA',
    flavor: 'Meia barra de pressão, sem drama. O suficiente para o carro acordar antes do semáforo abrir.',
    mods: { accel: 8, maxSpeed: 2, hp: -2 },
  },
  {
    id: 'turbo-twin', slot: 'turbo', tier: 3, icon: '🌪️',
    name: 'Twin-Scroll', short: 'TWIN',
    flavor: 'Duas volutas, resposta curta. O lag virou lenda contada por quem nunca andou num carro desses.',
    mods: { accel: 12, maxSpeed: 3, hp: -3 },
  },
  {
    id: 'turbo-race', slot: 'turbo', tier: 4, icon: '🔥',
    name: 'Pressão de Competição', short: '1.6 BAR',
    flavor: '1,6 bar e uma luz no painel que você aprendeu a ignorar. O motor que se vire — você quer é o empurrão.',
    mods: { accel: 16, maxSpeed: 4, hp: -4 },
  },

  // ── NITRO ──────────────────────────────────────────────────────────────────
  // O nitro não é stat do carro: mexe no boost (Shift). `boostPower` aumenta o
  // multiplicador do boost e `boostDuration` faz o frasco render mais segundos.
  {
    id: 'nitro-junk', slot: 'nitro', tier: 1, icon: '💥',
    name: 'Botijão de Desmanche', short: 'SUCATA',
    flavor: 'Botijão de churrasqueira com válvula de encanamento. O mecânico assina o serviço mas não assina embaixo.',
    mods: { boostPower: 4, boostDuration: 12 },
  },
  {
    id: 'nitro-street', slot: 'nitro', tier: 2, icon: '💨',
    name: 'Kit Úmido de Rua', short: 'ÚMIDO',
    flavor: 'Injeção úmida, solenoide de verdade e a garrafa presa no lugar certo. O botão do Shift finalmente faz jus ao nome.',
    mods: { boostPower: 8, boostDuration: 24 },
  },
  {
    id: 'nitro-direct', slot: 'nitro', tier: 3, icon: '🧪',
    name: 'Direct Port', short: 'DIRECT',
    flavor: 'Um bico por cilindro e linha de aço trançado. A pressão chega igual em todos — e o ponteiro sobe igual em todos.',
    mods: { boostPower: 12, boostDuration: 36 },
  },
  {
    id: 'nitro-proto', slot: 'nitro', tier: 4, icon: '🚀',
    name: 'Protótipo N2O', short: 'N2O',
    flavor: 'Garrafa de competição, aquecedor, purga e um adesivo que ninguém entende. Vai acabar rápido — mas acaba bonito.',
    mods: { boostPower: 16, boostDuration: 45 },
  },

  // ── FREIO ──────────────────────────────────────────────────────────────────
  {
    id: 'brake-pad', slot: 'brake', tier: 1, icon: '🛑',
    name: 'Pastilha Cerâmica', short: 'CERÂMICA',
    flavor: 'Menos poeira na roda, mais mordida no pedal. O primeiro upgrade que todo mundo deveria fazer antes do motor.',
    mods: { brake: 6, maxLateralG: 2 },
  },
  {
    id: 'brake-vented', slot: 'brake', tier: 2, icon: '🛞',
    name: 'Disco Ventilado', short: 'VENTILADO',
    flavor: 'Furação em espiral e pinça de série. Esquenta, reclama, mas não desiste no meio da serra.',
    mods: { brake: 10, maxLateralG: 4 },
  },
  {
    id: 'brake-sixpot', slot: 'brake', tier: 3, icon: '🧲',
    name: 'Pinça de Seis Pistões', short: '6 PISTÕES',
    flavor: 'Seis pistões apertando um disco só. O carro para antes de você pedir — e o cinto cobra a diferença.',
    mods: { brake: 15, maxLateralG: 6 },
  },
  {
    id: 'brake-endurance', slot: 'brake', tier: 4, icon: '🏁',
    name: 'Freio de Endurance', short: 'ENDURANCE',
    flavor: 'Refrigerado a ar, pastilha de competição. Feito para vinte e quatro horas de castigo — e pesado como quarenta.',
    mods: { brake: 20, maxLateralG: 8, mass: 2 },
  },

  // ── SUSPENSÃO ──────────────────────────────────────────────────────────────
  {
    id: 'susp-coil', slot: 'suspension', tier: 1, icon: '🪛',
    name: 'Kit de Rosca', short: 'ROSCA',
    flavor: 'Baixinho e firme na altura certa — o suficiente para raspar em toda lombada da cidade e chamar de estilo.',
    mods: { grip: 4, maxLateralG: 4 },
  },
  {
    id: 'susp-coilover', slot: 'suspension', tier: 2, icon: '🔩',
    name: 'Coilover Ajustável', short: 'COILOVER',
    flavor: 'Compressão e retorno na mão. Você vai regular duas vezes, achar o ponto e nunca mais encostar no botão.',
    mods: { grip: 7, maxLateralG: 7 },
  },
  {
    id: 'susp-bars', slot: 'suspension', tier: 3, icon: '📐',
    name: 'Barras Estabilizadoras', short: 'BARRAS',
    flavor: 'Menos rolagem, mais confiança. No asfalto a traseira acompanha o volante; na terra, ela pula junto.',
    mods: { grip: 10, maxLateralG: 10, offroad: 15 },
  },
  {
    id: 'susp-track', slot: 'suspension', tier: 4, icon: '🏁',
    name: 'Suspensão de Pista', short: 'PISTA',
    flavor: 'Rígida como trilho de trem. No asfalto liso é outra máquina; fora dele, é outro problema — e dos grandes.',
    mods: { grip: 14, maxLateralG: 14, offroad: 25 },
  },

  // ── CHASSI ─────────────────────────────────────────────────────────────────
  {
    id: 'chassis-strip', slot: 'chassis', tier: 1, icon: '🪶',
    name: 'Alívio de Peso', short: 'ALÍVIO',
    flavor: 'Banco traseiro fora, estepe fora, som fora. O carro ficou mais leve e, estranhamente, mais honesto.',
    mods: { mass: -4, maxLateralG: 2 },
  },
  {
    id: 'chassis-alloy', slot: 'chassis', tier: 2, icon: '🧱',
    name: 'Alumínio no Capô', short: 'ALUMÍNIO',
    flavor: 'Capô e portas em alumínio. Ninguém vê da calçada, mas você sente em cada entrada de curva.',
    mods: { mass: -7, maxLateralG: 3, hp: -2 },
  },
  {
    id: 'chassis-cage', slot: 'chassis', tier: 3, icon: '🏗️',
    name: 'Gaiola Soldada', short: 'GAIOLA',
    flavor: 'Tubo de aço soldado no lugar certo, reforço nas torres. Pesa como uma âncora — mas se entortar, você sai andando e conta a história.',
    mods: { mass: 2, maxLateralG: 6, hp: 8 },
  },
  {
    id: 'chassis-monocoque', slot: 'chassis', tier: 4, icon: '🛡️',
    name: 'Monocoque de Competição', short: 'MONOCOQUE',
    flavor: 'Estrutura tubular e fibra no lugar de chapa. Leve como uma pena, frágil como um segredo — e um seguro que não cobre.',
    mods: { mass: -14, maxLateralG: 8, hp: -2 },
  },

  // ── CÂMBIO ─────────────────────────────────────────────────────────────────
  // O slot da escolha "arrancada vs final" (TUNNING P0.2): curto e longo
  // TROCAM atributos; o close-ratio equilibra; o sequencial é o topo caro.
  {
    id: 'gearbox-short', slot: 'gearbox', tier: 1, icon: '⛓️',
    name: 'Câmbio Curto', short: 'CURTO',
    flavor: 'Relação de morro e semáforo: o giro sobe rápido e a saída sai no grito. Na reta, o conta-giros pede água.',
    mods: { accel: 8, maxSpeed: -3 },
  },
  {
    id: 'gearbox-long', slot: 'gearbox', tier: 2, icon: '🛣️',
    name: 'Câmbio Longo', short: 'LONGO',
    flavor: 'Marchas de estrada: cada troca estica mais que o horizonte. Sai de baixo preguiçoso, mas no topo ele simplesmente não para.',
    mods: { maxSpeed: 8, accel: -3 },
  },
  {
    id: 'gearbox-close', slot: 'gearbox', tier: 3, icon: '⚙️',
    name: 'Close-Ratio', short: 'CLOSE',
    flavor: 'Escadinha de competição: nunca cai de giro entre uma marcha e outra. Não é o mais esperto em nada — e é ótimo em tudo.',
    mods: { accel: 5, maxSpeed: 2 },
  },
  {
    id: 'gearbox-seq', slot: 'gearbox', tier: 4, icon: '🏎️',
    name: 'Sequencial de Competição', short: 'SEQUENCIAL',
    flavor: 'Alavanca de corrida, troca em milissegundos e um estalo que arrepia. O preço? Melhor sentar antes de perguntar.',
    mods: { accel: 9, maxSpeed: 4 },
  },
];

/**
 * PNEUS entram no MESMO catálogo de peças: comprar cria UMA instância, que
 * equipa em UM carro e pode ser movida para a mochila/outro carro. O pneu de
 * rua não tem instância — slot vazio significa "de fábrica".
 *
 * O efeito é derivado do `CONFIG.TIRE_UPGRADES` (mesma fonte do fallback
 * offline): multiplicar aderência/curva e, no drift, soltar a traseira.
 */
interface TireSeedInfo {
  id: Exclude<TireType, 'street'>;
  tier: PartTier;
  short: string;
  flavor: string;
}

const TIRE_SEEDS_INFO: readonly TireSeedInfo[] = [
  {
    id: 'sport', tier: 1, short: 'SPORT',
    flavor: 'Composto macio, ombro reforçado. A curva deixa de ser negociação.',
  },
  {
    id: 'semi-slick', tier: 2, short: 'SEMI',
    flavor: 'Sulco raso e borracha que gruda. Só não conte com ele na chuva — nem na terra.',
  },
  {
    id: 'drift', tier: 2, short: 'DRIFT',
    flavor: 'Traseira solta de propósito. Quem entende, sorri; quem não entende, freia.',
  },
  {
    id: 'slick', tier: 3, short: 'SLICK',
    flavor: 'Sem sulco nenhum. No asfalto seco é outro carro; na terra, é um trenó.',
  },
];

const TIRE_SEEDS: readonly PartSeed[] = TIRE_SEEDS_INFO.map((t) => {
  const info = CONFIG.TIRE_UPGRADES[t.id];
  const grip = Math.round((info.gripMult - 1) * 100);
  const drift = Math.round(((info.driftGripMult ?? info.gripMult) - 1) * 100);
  // Composto de asfalto cobra na terra (TUNNING P0.1): positivo = PIOR offroad.
  const offroad = Math.round(((info.offroadMult ?? 1) - 1) * 100);
  const mods: PartMods = {};
  if (grip) {
    mods.grip = grip;
    mods.maxLateralG = grip;
  }
  if (drift) mods.driftGrip = drift;
  if (offroad) mods.offroad = offroad;
  return {
    id: t.id,
    slot: 'tire',
    tier: t.tier,
    name: info.name,
    short: t.short,
    flavor: t.flavor,
    icon: TIRE_META[t.id]?.icon ?? '🛞',
    mods,
    price: TIRE_META[t.id]?.fallbackPrice ?? 0,
  };
});

const ALL_SEEDS: readonly PartSeed[] = [...SEEDS, ...TIRE_SEEDS];

/** Metadados de apresentação por id (o servidor só manda slot/tier/preço/mods). */
export const PART_META: Readonly<Record<string, Omit<PartDef, 'price' | 'mods'>>> = Object.fromEntries(
  ALL_SEEDS.map((s) => [s.id, {
    id: s.id, slot: s.slot, tier: s.tier, name: s.name, short: s.short, flavor: s.flavor, icon: s.icon,
  }]),
);

/** Catálogo offline completo (peças usam a régua; pneus usam o preço de tabela). */
export const PART_CATALOG: readonly PartDef[] = ALL_SEEDS.map((s) => ({
  id: s.id,
  slot: s.slot,
  tier: s.tier,
  name: s.name,
  short: s.short,
  flavor: s.flavor,
  icon: s.icon,
  mods: s.mods,
  price: s.price ?? precoDaPeca(s.slot, s.tier, s.mods),
}));

export const PART_BY_ID: ReadonlyMap<string, PartDef> = new Map(PART_CATALOG.map((p) => [p.id, p]));

/** Peças de um slot, do mais barato ao mais caro (ordem da oficina). */
export function partsOfSlot(slot: PartSlot): readonly PartDef[] {
  return PART_CATALOG.filter((p) => p.slot === slot).sort((a, b) => a.tier - b.tier);
}
