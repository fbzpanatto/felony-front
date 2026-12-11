/**
 * APRESENTAÇÃO DOS PNEUS — o que não é regra de negócio.
 *
 * Preço, nome oficial e multiplicadores vêm do `tire_catalog` do servidor.
 * Ícone e texto de venda são do front (o servidor não tem opinião sobre emoji).
 * Ficam num arquivo só porque DUAS telas mostram pneu agora: a oficina e o
 * slot de pneu da bancada. Antes vivia dentro do componente da oficina.
 */
export interface TireMeta {
  icon: string;
  desc: string;
  /** Preço em reais quando o jogo roda sem API (espelho do seed). */
  fallbackPrice: number;
}

export const TIRE_META: Readonly<Record<string, TireMeta>> = {
  street: {
    icon: '🚗', fallbackPrice: 0,
    desc: 'Pneu padrão. Equilíbrio razoável, mas sem especialidade.',
  },
  sport: {
    icon: '🏎️', fallbackPrice: 500,
    desc: 'Grip melhorado para curvas mais firmes em alta velocidade.',
  },
  'semi-slick': {
    icon: '🏁', fallbackPrice: 1500,
    desc: 'Alta performance no asfalto seco. Gruda no chão.',
  },
  slick: {
    icon: '🔥', fallbackPrice: 3000,
    desc: 'Aderência máxima para competições de arrancada.',
  },
  drift: {
    icon: '💨', fallbackPrice: 2000,
    desc: 'Baixa aderência para facilitar manobras e derrapagens.',
  },
};

