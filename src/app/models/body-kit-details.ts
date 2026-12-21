import type { KitCar } from './body-kit';

type Details = readonly [street: string, sport: string];

export const KIT_DETAILS: Record<KitCar, Details> = {
  gol: ['Saias e para-choques na cor do carro', 'Dutos nas saias e asa no teto'],
  kaido: ['Friso lateral e lâmina fina', 'Intercooler e difusor curto'],
  countach: ['Lâmina em cunha e saias retas', 'Frisos angulares e grelhas traseiras'],
  charger69: ['Frisos cromados e spoiler baixo', 'Escapes laterais e spoiler inclinado'],
  fuoco: ['Lâmina curva e escape triplo', 'Aletas curtas e difusor traseiro'],
  dmc: ['Saias metálicas e grade dupla', 'Anéis e frisos em cobre'],
  chevette: ['Cromados e faróis amarelos', 'Spoiler curto e frente mais baixa'],
  pickup: ['Estribos e grade horizontal', 'Trilhos e spoiler na caçamba'],
  muscle: ['Spoiler rente e duas ponteiras', 'Asa baixa e escapes laterais'],
  tofu86: ['Para-choques em dois tons e faróis âmbar', 'Spoiler inclinado e tirantes frontais'],
  delta: ['Arcos retos e faróis âmbar', 'Quatro faróis de rali e para-barros'],
  escort: ['Arcos arredondados e faróis circulares', 'Respiros no capô e para-barros'],
  hatch: ['Grade fina e aba no teto', 'Faróis de neblina e escape central duplo'],
  shogun: ['Boca frontal larga e escape único', 'Tomada central no capô e difusor'],
  sedan: ['Saias com frisos e luzes finas', 'Difusor curto e grade de quatro barras'],
  taxi: ['Acabamento azul e luzes âmbar', 'Saias quadriculadas e spoiler curto'],
  bavarian: ['Grade dupla e quatro ponteiras', 'Saídas de ar atrás das rodas dianteiras'],
  ttrs: ['Escapes ovais e friso metálico', 'Difusor com moldura em grafite'],
  ttrscup: ['Saias de pista e aletas frontais', 'Respiros nos arcos e tirantes vermelhos'],
  apex: ['Boca oval e faróis redondos', 'Escape central duplo e spoiler curvo'],
  kanjo: ['Frente chanfrada e saias inclinadas', 'Dutos nas saias e aletas frontais'],
  ronin: ['Grade aberta e escape de saída única', 'Dutos laterais e difusor baixo'],
  esprit: ['Arcos arredondados e saias altas', 'Respiros laterais e ponteiras duplas'],
  kansainx: ['Grade dupla e faróis auxiliares', 'Quatro faróis e saias ventiladas'],
  powerrage: ['Arcos facetados e saias em dois tons', 'Aletas e para-lamas ventilados'],
};
