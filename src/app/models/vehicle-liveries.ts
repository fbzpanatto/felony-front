import { VEHICLE_PAINTS } from './vehicle-paints';
import { SEMI_BRAND_IDS, TRUCK_BRANDS } from './traffic-brands';

export { trafficLiveryId, TRUCK_BRANDS } from './traffic-brands';

/**
 * CORES BASE OFICIAIS DAS LIVERIES DE VEÍCULO.
 *
 * Uma cor por marca/livery, na MESMA ORDEM do `liveryId`. Esta tabela é a FONTE ÚNICA:
 *
 *   - o construtor de `Vehicle` usa para definir `color` — que entra na CHAVE da malha (é o que
 *     o pré-aquecimento aquece), no ícone do minimapa e no CarDex;
 *   - a fábrica usa para PINTAR a carroceria ao montar a malha.
 *
 * ⚠️ POR QUE ESTE ARQUIVO EXISTE: essas duas pontas já tiveram tabelas próprias e elas
 * divergiram. O caminhão da GoPostal era PINTADO de branco (valor da fábrica) enquanto o jogo
 * o registrava como azul (valor do construtor) — o veículo aparecia de uma cor e o sistema
 * achava outra, e a chave da malha mentia. Com uma tabela só, o defeito não pode voltar.
 *
 * REGRA DA COR: tem de ser o tom DOMINANTE da livery desenhada em `services/vehicles/liveries.ts`.
 * É isso que faz carroceria e faixa parecerem UM veículo — pintura com adesivo colado em cima
 * aparece. (Pedido do dono: a cor base obedece à livery/marca.)
 *
 * A ORDEM dos índices casa com os `liveryId` que a `PoliceService`/trânsito sorteiam. Mexer
 * na ordem é mexer na identidade visual de cada marca — e no que o pré-aquecimento aquece.
 */

export const VAN_PALETTE = VEHICLE_PAINTS.van;
export const VAN_ORANGE = VAN_PALETTE[0];

export type SemiFont = 'sans' | 'serif' | 'script' | 'round';

export interface SemiLivery {
  id: string;
  name: string;
  tag: string;
  slogan: string;
  bg: string;
  fg: string;
  accent: string;
  font?: SemiFont;
  italic?: boolean;
}

const artwork: Record<typeof SEMI_BRAND_IDS[number], Omit<SemiLivery, 'id'>> = {
  'corroios': { name: 'CORRÓIOS', tag: 'ENCOMENDAS', slogan: 'SUA ENCOMENDA, NOSSA AVENTURA', bg: '#ffd400', fg: '#0b3a8c', accent: '#0b3a8c' },
  'sedeixa': { name: 'SEDEIXA', tag: 'EXPRESSO', slogan: 'ENTREGA QUANDO DER', bg: '#0b3a8c', fg: '#ffd400', accent: '#ffd400', italic: true },
  'magaloca': { name: 'MAGALOCA', tag: 'VAREJO', slogan: 'VEM SER FELIZ (EM 24X SEM JUROS DE MENTIRA)', bg: '#0086ff', fg: '#ffffff', accent: '#ff2d78', font: 'round' },
  'amazoff': { name: 'amazoff', tag: 'DELIVERY', slogan: 'DO A AO ZZZ', bg: '#232f3e', fg: '#ffffff', accent: '#ff9900', font: 'round' },
  'volksvagui': { name: 'VOLKSVÁGUI PEÇAS', tag: 'AUTOPEÇAS', slogan: 'PEÇA GENUÍNA, ENTREGA DUVIDOSA', bg: '#001e50', fg: '#ffffff', accent: '#ffffff' },
  'pirellada': { name: 'PIRELLADA', tag: 'PNEUS', slogan: 'POTÊNCIA NÃO É NADA SEM FREIO', bg: '#111111', fg: '#ffd200', accent: '#e30613', italic: true },
  'petrobraco': { name: 'PETROBRAÇO', tag: 'COMBUSTÍVEIS', slogan: 'O PETRÓLEO É NOSSO, O PREÇO É SEU', bg: '#008542', fg: '#ffffff', accent: '#fdc82f' },
  'ipirangou': { name: 'IPIRANGOU', tag: 'REDE DE POSTOS', slogan: 'PERGUNTA LÁ NO POSTINHO', bg: '#ffcc00', fg: '#003da5', accent: '#003da5', italic: true },
  'fiasco': { name: 'FIASCO', tag: 'AUTOMÓVEIS', slogan: 'MOVIDO À FÉ', bg: '#b10d2b', fg: '#ffffff', accent: '#ffffff' },
  'translouca': { name: 'TRANSLOUCA', tag: 'TRANSPORTES & MUDANÇAS', slogan: 'SE NÃO CHEGOU, TÁ NA ESTRADA', bg: '#f4f4f4', fg: '#222222', accent: '#ff6a00' },
  'dhell': { name: 'DHELL', tag: 'EXPRESS', slogan: 'EXCELÊNCIA. SÓ QUE NÃO.', bg: '#ffcc00', fg: '#d40511', accent: '#d40511', italic: true },
  'fedeu': { name: 'FedEu', tag: 'EXPRESS', slogan: 'QUANDO TEM QUE CHEGAR... FEDEU', bg: '#ffffff', fg: '#4d148c', accent: '#ff6600' },
  'upss': { name: 'upss', tag: 'ENTREGAS', slogan: 'O QUE O MARROM PODE FAZER POR VOCÊ? NADA.', bg: '#351c15', fg: '#ffb500', accent: '#ffb500', font: 'round' },
  'loguei': { name: 'loguei', tag: 'ENTREGA URBANA', slogan: 'SAIU PARA ENTREGA DESDE TERÇA', bg: '#00baff', fg: '#ffffff', accent: '#003a70', font: 'round' },
  'jadeu': { name: 'JÁDEU LOG', tag: 'TRANSPORTADORA', slogan: 'JÁ DEU O PRAZO, MAS A GENTE TENTA', bg: '#e2001a', fg: '#ffffff', accent: '#ffffff', italic: true },
  'braspressa': { name: 'BRASPRESSA', tag: 'ENCOMENDAS', slogan: 'COM PRESSA, MAS SEM COMPROMISSO', bg: '#00337f', fg: '#ffffff', accent: '#ffd200', italic: true },
  'rodonave': { name: 'RODONAVE ESPACIAL', tag: 'TRANSPORTES', slogan: 'ENTREGAMOS ATÉ EM MARTE (FRETE À PARTE)', bg: '#0d1b4c', fg: '#ffffff', accent: '#e94e1b' },
  'tntnt': { name: 'TNTNT', tag: 'CARGA EXPLOSIVA', slogan: 'SUA ENCOMENDA CHEGA COM IMPACTO', bg: '#ff6200', fg: '#ffffff', accent: '#111111' },
  'totalespera': { name: 'TOTAL ESPERA', tag: 'LOGÍSTICA', slogan: 'PACIÊNCIA É NOSSO PRODUTO', bg: '#7b1fa2', fg: '#ffffff', accent: '#ffc400', italic: true },
  'mercades': { name: 'MERCADÊS', tag: 'CAMINHÕES & FEIRA', slogan: 'A ESTRELA DO HORTIFRÚTI', bg: '#1b1b1b', fg: '#e8e8e8', accent: '#c0c0c0', font: 'serif' },
  'vorvo': { name: 'VORVO', tag: 'CAMINHÕES', slogan: 'SEGURANÇA PARA QUEM ESTÁ DENTRO. SÓ.', bg: '#1d3557', fg: '#ffffff', accent: '#c0c6cc', font: 'serif' },
  'toyotada': { name: 'TOYOTADA', tag: 'PICAPES', slogan: 'INDESTRUTÍVEL, EXCETO PELA TABELA FIPE', bg: '#eb0a1e', fg: '#ffffff', accent: '#ffffff' },
  'chevrole': { name: 'CHEVROLÉ', tag: 'CONCESSIONÁRIA', slogan: 'ACHE UM ROLÊ, ACHE UM CHEVROLÉ', bg: '#1f1f1f', fg: '#d6a843', accent: '#d6a843' },
  'forde': { name: 'Forde', tag: 'PEÇAS DE REPOSIÇÃO', slogan: 'FOI-SE EMBORA, MAS AS PEÇAS FICARAM', bg: '#e8edf3', fg: '#00274d', accent: '#003478', font: 'script' },
  'renold': { name: 'RENOLD', tag: 'AUTOMÓVEIS', slogan: 'A PAIXÃO É NOSSA, O BARULHO É SEU', bg: '#ffcc33', fg: '#111111', accent: '#111111' },
  'escandala': { name: 'ESCÂNDALA', tag: 'CAMINHÕES PESADOS', slogan: 'O REI DA ESTRADA E DO PEDÁGIO', bg: '#041e42', fg: '#ffffff', accent: '#c8102e', font: 'serif' },
  'michelao': { name: 'MICHELÃO', tag: 'PNEUS', slogan: 'O BONECO DE PNEU QUE NUNCA MALHOU', bg: '#27509b', fg: '#fce500', accent: '#fce500', italic: true },
  'goodyeah': { name: 'GOODYEAH', tag: 'PNEUS', slogan: 'RODANDO DESDE QUE O ASFALTO DEIXOU', bg: '#004990', fg: '#fdd100', accent: '#fdd100', italic: true },
  'hondaqui': { name: 'HONDAQUI', tag: 'MOTOS & GERADORES', slogan: 'A MOTO DO MOTOBOY DO SEU MOTOBOY', bg: '#cc0000', fg: '#ffffff', accent: '#ffffff' },
  'bostch': { name: 'BOSTCH', tag: 'FERRAMENTAS', slogan: 'INVENTADO PARA A VIDA (ÚTIL DE 13 MESES)', bg: '#ffffff', fg: '#e20015', accent: '#e20015' },
  'xeu': { name: 'XÉU', tag: 'COMBUSTÍVEIS', slogan: 'ABASTEÇA A CONCHINHA', bg: '#ffd500', fg: '#dd1d21', accent: '#dd1d21' },
  'mobio': { name: 'Móbio', tag: 'LUBRIFICANTES', slogan: 'ÓLEO PARA MOTOR E PARA PASTEL', bg: '#ffffff', fg: '#1a3d8f', accent: '#ed1c24', font: 'round' },
  'guarana': { name: 'GUARANÁ ANTÁRTIDA', tag: 'REFRIGERANTES', slogan: 'PINGUIM APROVADO', bg: '#006b3f', fg: '#ffffff', accent: '#e4002b', italic: true },
  'pepsiu': { name: 'pepsiu', tag: 'REFRIGERANTES', slogan: 'PODE SER? NÃO PODE.', bg: '#004b93', fg: '#ffffff', accent: '#e32934', font: 'round' },
  'nestre': { name: 'Nestrê', tag: 'ALIMENTOS', slogan: 'O NINHO TEM TRÊS. VOCÊ É O QUARTO.', bg: '#e9e4d8', fg: '#63513d', accent: '#63513d', font: 'script' },
  'sadiada': { name: 'SADIADA', tag: 'FRIOS', slogan: 'S DE SALSICHA, A DE AMOR', bg: '#e30613', fg: '#ffffff', accent: '#ffffff', font: 'script' },
  'perdidao': { name: 'PERDIDÃO', tag: 'CONGELADOS', slogan: 'A AVE QUE SE PERDEU NO CAMINHO', bg: '#00843d', fg: '#ffffff', accent: '#ffd100' },
  'heinekenga': { name: 'Heinekenga', tag: 'CERVEJARIA', slogan: 'ABRA SUA MENTE. E A GELADEIRA.', bg: '#00703c', fg: '#ffffff', accent: '#e4002b', font: 'serif' },
  'brama': { name: 'BRAMA', tag: 'CERVEJA', slogan: 'A NÚMERO UM DA SEGUNDA-FEIRA', bg: '#b4121b', fg: '#f6c343', accent: '#f6c343', font: 'serif' },
  'eskol': { name: 'ESKOL', tag: 'CERVEJA', slogan: 'A CERVEJA QUE DESCE QUADRADO', bg: '#ffd800', fg: '#0055a5', accent: '#0055a5', italic: true },
  'redboi': { name: 'RED BOI', tag: 'ENERGÉTICO', slogan: 'TE DÁ ASAS, CHIFRES E INSÔNIA', bg: '#1d2a63', fg: '#ffffff', accent: '#ffcc00' },
  'mcdonaldo': { name: "McDONALDO'S", tag: 'LANCHONETE', slogan: 'AMO MUITO TUDO ISSO (E O COLESTEROL)', bg: '#da291c', fg: '#ffc72c', accent: '#ffc72c' },
  'burguerkingo': { name: 'BURGUER KINGO', tag: 'LANCHES NA BRASA', slogan: 'DO SEU JEITO, NO NOSSO TEMPO', bg: '#f5ebdc', fg: '#502314', accent: '#d62300', font: 'round' },
  'ifome': { name: 'iFome', tag: 'DELIVERY DE COMIDA', slogan: 'BATEU A FOME? BATEU O APP.', bg: '#ea1d2c', fg: '#ffffff', accent: '#ffffff', font: 'round' },
  'casasbahiada': { name: 'CASAS BAHIADA', tag: 'MÓVEIS & ELETRO', slogan: 'DEDICAÇÃO TOTAL A VOCÊ (E AO CARNÊ)', bg: '#0033a0', fg: '#ffffff', accent: '#ffd400' },
  'carrefuro': { name: 'Carrefuro', tag: 'HIPERMERCADO', slogan: 'TEM TUDO, MENOS VAGA NO ESTACIONAMENTO', bg: '#ffffff', fg: '#1e3c8c', accent: '#e2001a', font: 'round' },
  'paodeacucar': { name: 'PÃO DE AÇÚCAR MASCAVO', tag: 'SUPERMERCADOS', slogan: 'O QUE FAZ VOCÊ FALIDO?', bg: '#ffffff', fg: '#1e7b34', accent: '#1e7b34', font: 'serif' },
  'havaianadas': { name: 'havaianadas', tag: 'CALÇADOS', slogan: 'TODO MUNDO USA. NINGUÉM DEVOLVE.', bg: '#ffe600', fg: '#003b8e', accent: '#00a651', font: 'round' },
  'bancodobrasiu': { name: 'BANCO DO BRASIU', tag: 'TRANSPORTE DE VALORES', slogan: 'TODO SEU. DO SEU JEITO. DO NOSSO TAMBÉM.', bg: '#fcfc30', fg: '#003da5', accent: '#003da5' },
  'escuro': { name: 'escuro', tag: 'TELEFONIA', slogan: 'SINAL? ONDE? EM LUGAR NENHUM.', bg: '#1a1a1a', fg: '#ffffff', accent: '#da291c', font: 'round' },
  'sprunk': { name: 'Sprunk', tag: 'REFRIGERANTES', slogan: 'A TASTE OF THINGS TO COME', bg: '#00a651', fg: '#fff200', accent: '#fff200', font: 'round' },
  'ecola': { name: 'eCola', tag: 'REFRIGERANTES', slogan: 'DELICIOUSLY INFECTIOUS', bg: '#e31837', fg: '#ffffff', accent: '#ffffff', font: 'script' },
  'gopostal': { name: 'GoPostal', tag: 'CORREIO EXPRESSO', slogan: 'WE AIM NOT TO LOSE IT', bg: '#ffffff', fg: '#002f6c', accent: '#c60c30' },
  'logger': { name: 'Logger', tag: 'CERVEJA', slogan: 'LIGHT BEER, HEAVY NIGHT', bg: '#3e2723', fg: '#f57f17', accent: '#f57f17', font: 'serif' },
  'friboi': { name: 'FRI-BOI BANDIDO', tag: 'FRIGORÍFICO', slogan: 'CARNE DE PRIMEIRA, QUALIDADE BANDIDO', bg: '#660000', fg: '#ffffff', accent: '#ffd700' },
  'mercadosolto': { name: 'Mercado Solto', tag: 'MARKETPLACE', slogan: 'O MELHOR TÁ CHEGANDO (OU NÃO)', bg: '#ffe600', fg: '#2d327d', accent: '#2d327d', font: 'round' },
  'jamaicanas': { name: 'JAMAICANAS', tag: 'LOJAS', slogan: 'TUDO COM ATÉ 99% DE DESCONTO', bg: '#e60014', fg: '#ffffff', accent: '#ffffff' },
  'ambreja': { name: 'AMBREJA', tag: 'BEBIDAS', slogan: 'DESDE A ÚLTIMA SEXTA-FEIRA', bg: '#ff9900', fg: '#0f2a4a', accent: '#0f2a4a' },
  'nudebank': { name: 'nudeBank', tag: 'BANCO DIGITAL', slogan: 'SEM ANUIDADE, SEM ROUPA', bg: '#820ad1', fg: '#ffffff', accent: '#ffffff', font: 'round' },
  'itao': { name: 'itaó', tag: 'BANCO', slogan: 'FEITO COM VOCÊ', bg: '#ec7000', fg: '#ffffff', accent: '#001569', italic: true },
  'caixao': { name: 'BANCO CAIXÃO', tag: 'BANCO', slogan: 'VEM PRA CAIXÃO VOCÊ TAMBÉM', bg: '#005ca9', fg: '#ffffff', accent: '#f37021' },
  'itaipavia': { name: 'ITAIPAVIA', tag: 'CERVEJARIA', slogan: 'GELADA? DEPENDE DO FREEZER', bg: '#c8102e', fg: '#ffffff', accent: '#d4af37', font: 'serif' },
  'schinfra': { name: 'SCHINFRA', tag: 'CERVEJA', slogan: 'EXPERIMENTA, VAI. NINGUÉM TÁ VENDO.', bg: '#e3051b', fg: '#ffffff', accent: '#ffffff' },
  'coronha': { name: 'CORONHA', tag: 'CERVEJA IMPORTADA', slogan: 'COM LIMÃO ELA PIORA', bg: '#0a2d6e', fg: '#f6d26b', accent: '#f6d26b', font: 'serif' },
  'jackdaniela': { name: "JACK DANIELA'S", tag: 'UÍSQUE', slogan: 'OLD Nº 0 • ENVELHECIDO NO PORTA-MALAS', bg: '#111111', fg: '#ffffff', accent: '#ffffff', font: 'serif' },
  'ipioca': { name: 'IPIOCA DA ROÇA', tag: 'CACHAÇARIA', slogan: 'ENVELHECIDA EM BARRIL DE PICLES', bg: '#f1e3b5', fg: '#5a3b1c', accent: '#5a3b1c', font: 'serif' },
  'cachaca52': { name: 'CACHAÇA 52', tag: 'AGUARDENTE', slogan: 'UMA BOA IDEIA. A SEGUNDA NEM TANTO.', bg: '#ffffff', fg: '#c8102e', accent: '#c8102e' },
  'monstro': { name: 'MONSTRO', tag: 'ENERGÉTICO', slogan: 'LIBERE A FERA (E A TAQUICARDIA)', bg: '#0d0d0d', fg: '#7ed321', accent: '#7ed321', italic: true },
  'nescaos': { name: 'NESCAOS', tag: 'ACHOCOLATADO', slogan: 'ENERGIA QUE DÁ ENJOO', bg: '#0b7a3b', fg: '#ffd400', accent: '#ffd400', italic: true },
  'bauduvida': { name: 'BAUDÚVIDA', tag: 'PANETONES', slogan: 'TEM UVA PASSA? TEM DÚVIDA.', bg: '#1d3f8f', fg: '#ffffff', accent: '#e5b13a', font: 'serif' },
  'miojao': { name: 'MIOJÃO', tag: 'MACARRÃO INSTANTÂNEO', slogan: '3 MINUTOS DE PREPARO, 3 HORAS DE CULPA', bg: '#e60012', fg: '#ffffff', accent: '#ffe100' },
  'quibom': { name: 'QUIBOM', tag: 'SORVETES', slogan: 'DERRETE ANTES DE CHEGAR', bg: '#2c6fd6', fg: '#ffffff', accent: '#e4002b', font: 'round' },
  'garotao': { name: 'GAROTÃO', tag: 'CHOCOLATES', slogan: 'A CAIXA AMARELA DA DISCÓRDIA', bg: '#fcd200', fg: '#c4161c', accent: '#c4161c' },
  'lactacao': { name: 'lactação', tag: 'CHOCOLATES', slogan: 'EU TE AMO, MAS DIVIDO NÃO', bg: '#4b1e6b', fg: '#ffffff', accent: '#e8c463', font: 'round' },
  'hellmaes': { name: "HELLMÃE'S", tag: 'MAIONESE', slogan: 'A MAIONESE QUE SUA MÃE ESCONDE', bg: '#ffffff', fg: '#0a3a8c', accent: '#f2c500', font: 'serif' },
  'elmaxips': { name: 'ELMA XIPS', tag: 'SALGADINHOS', slogan: '80% AR, 20% ESPERANÇA', bg: '#d7141a', fg: '#ffd200', accent: '#ffd200', italic: true },
  'piracanjuda': { name: 'PIRACANJUDA', tag: 'LATICÍNIOS', slogan: 'O LEITE QUE AJUDA (ÀS VEZES)', bg: '#004b9b', fg: '#ffffff', accent: '#f3c300' },
  'danonao': { name: 'DANONÃO', tag: 'IOGURTES', slogan: 'VALE POR UM BIFINHO DE SOJA', bg: '#ffffff', fg: '#004aad', accent: '#e4002b', font: 'round' },
  'pontoquente': { name: 'PONTO QUENTE', tag: 'ELETRODOMÉSTICOS', slogan: 'O PINGUIM TÁ SUANDO', bg: '#0062b1', fg: '#ffffff', accent: '#ffffff' },
  'rennervosa': { name: 'RENNERVOSA', tag: 'MODA', slogan: 'VOCÊ TEM SEU ESTILO. A FILA TAMBÉM.', bg: '#e4002b', fg: '#ffffff', accent: '#ffffff', font: 'serif' },
  'riachuela': { name: 'RIACHUELA', tag: 'MODA POPULAR', slogan: 'PARCELA ATÉ A CUECA', bg: '#111111', fg: '#ffffff', accent: '#ff7a00' },
  'leroi': { name: 'LEROI MERLINDO', tag: 'CONSTRUÇÃO', slogan: 'FAÇA VOCÊ MESMO (E CHAME UM PEDREIRO)', bg: '#78be20', fg: '#ffffff', accent: '#1b1b1b' },
  'kalungada': { name: 'KALUNGADA', tag: 'PAPELARIA', slogan: 'CANETA QUE FALHA NA PROVA', bg: '#0055a5', fg: '#ffffff', accent: '#ffd700', italic: true },
  'sentauro': { name: 'SENTAURO', tag: 'ESPORTES', slogan: 'TÊNIS PARA QUEM SÓ SENTA', bg: '#e30613', fg: '#ffffff', accent: '#ffffff', italic: true },
  'xein': { name: 'XEIN', tag: 'MODA ONLINE', slogan: 'CHEGOU! SÓ QUE TAMANHO PP.', bg: '#000000', fg: '#ffffff', accent: '#ff4d8d' },
  'aliexpresso': { name: 'AliExpresso', tag: 'IMPORTADOS', slogan: 'CHEGA EM 90 DIAS ÚTEIS DE CAFÉ', bg: '#e62e04', fg: '#ffffff', accent: '#ffd400', font: 'round' },
  'polishopping': { name: 'POLISHOPPING', tag: 'TELEVENDAS', slogan: 'MAS ESPERA, AINDA TEM MAIS!', bg: '#ffffff', fg: '#d6001c', accent: '#1d1d1b', italic: true },
  'hyundai': { name: 'HYUNDAÍ?', tag: 'AUTOMÓVEIS', slogan: 'E DAÍ? E HYUNDAÍ.', bg: '#002c5f', fg: '#ffffff', accent: '#aacae6', italic: true },
  'peujo': { name: 'PEUJÔ', tag: 'AUTOMÓVEIS', slogan: 'O LEÃO QUE MIA NA SUBIDA', bg: '#101820', fg: '#e8e8e8', accent: '#c8c8c8', font: 'serif' },
  'mitsubicho': { name: 'MITSUBICHO', tag: '4X4', slogan: 'SOBE O MORRO, DESCE O PREÇO', bg: '#ffffff', fg: '#111111', accent: '#e60012' },
  'jipe': { name: 'JIPE', tag: 'OFF-ROAD', slogan: 'VAI ONDE O GUINCHO NÃO VAI', bg: '#4b5320', fg: '#f2f2f2', accent: '#f2f2f2' },
  'iveco': { name: 'IVECÓ', tag: 'CAMINHÕES', slogan: 'PODE ME CHAMAR DE VECÓ', bg: '#00539b', fg: '#ffffff', accent: '#ffffff', italic: true },
  'daffo': { name: 'DAFFO', tag: 'CAMINHÕES', slogan: 'HOLANDÊS QUE NÃO SOBE SERRA', bg: '#e9eef5', fg: '#003b7d', accent: '#c8102e', italic: true },
  'random': { name: 'RANDOM', tag: 'IMPLEMENTOS RODOVIÁRIOS', slogan: 'CADA CARRETA, UMA SURPRESA', bg: '#1a1a1a', fg: '#ffffff', accent: '#ffcc00' },
  'semparar': { name: 'SEM PARAR NUNCA', tag: 'PEDÁGIO', slogan: 'PASSA DIRETO NA CANCELA (E NO EXTRATO)', bg: '#ffd400', fg: '#111111', accent: '#111111', italic: true },
  'mourada': { name: 'MOURADA', tag: 'BATERIAS', slogan: 'ACABA NA HORA H', bg: '#0050a0', fg: '#ffffff', accent: '#ffcc00' },
  'vivomorto': { name: 'vivo morto', tag: 'TELEFONIA', slogan: 'CONECTADOS ATÉ O BOLETO', bg: '#660099', fg: '#ffffff', accent: '#ffffff', font: 'round' },
  'timbum': { name: 'TIMBUM', tag: 'TELEFONIA', slogan: 'VOCÊ, SEM LIMITES. O SINAL, COM.', bg: '#004691', fg: '#ffffff', accent: '#e30613' },
  'oie': { name: 'oiê', tag: 'INTERNET', slogan: 'SIMPLES ASSIM: CAIU DE NOVO', bg: '#ffffff', fg: '#111111', accent: '#ff3399', font: 'round' },
  'portoinseguro': { name: 'PORTO INSEGURO', tag: 'SEGUROS', slogan: 'SEU CARRO PROTEGIDO, EXCETO DE TUDO', bg: '#0046c0', fg: '#ffffff', accent: '#00a9e0' },
  'bradescoisa': { name: 'BRADESCOISA', tag: 'BANCO', slogan: 'PRESENTE NA SUA VIDA (E NA SUA CONTA)', bg: '#cc092f', fg: '#ffffff', accent: '#ffffff' },
  'santanderrapa': { name: 'SANTANDERRAPA', tag: 'BANCO', slogan: 'O QUE A GENTE PODE TIRAR DE VOCÊ HOJE?', bg: '#ec0000', fg: '#ffffff', accent: '#ffffff' },
  'picpei': { name: 'PicPei', tag: 'CARTEIRA DIGITAL', slogan: 'PAGOU? PEI. SUMIU.', bg: '#11c76f', fg: '#ffffff', accent: '#0a4d2e', font: 'round' },
  'ubernada': { name: 'Ubernada', tag: 'APLICATIVO', slogan: 'SEU MOTORISTA ESTÁ A 2 MIN DESDE ONTEM', bg: '#000000', fg: '#ffffff', accent: '#ffffff', font: 'round' },
  'problemas99': { name: '99 PROBLEMAS', tag: 'MOBILIDADE', slogan: 'MAS O CARRO NÃO É UM', bg: '#ffdd00', fg: '#111111', accent: '#111111' },
  'rapidinho': { name: 'RAPIDINHO', tag: 'ENTREGAS', slogan: 'CHEGA RAPIDINHO. FRIO, MAS CHEGA.', bg: '#ff441f', fg: '#ffffff', accent: '#ffffff', font: 'round' },
  'ypepe': { name: 'YPÊPÊ', tag: 'LIMPEZA', slogan: 'LIMPA ATÉ A CONSCIÊNCIA', bg: '#00843d', fg: '#ffffff', accent: '#ffd100', font: 'round' },
  'omomo': { name: 'OMOMÔ', tag: 'SABÃO EM PÓ', slogan: 'SE SUJAR FAZ BEM, SE LAVAR FAZ MAL', bg: '#0055b8', fg: '#ffffff', accent: '#e4002b' },
  'bombrium': { name: 'BOMBRIUM', tag: 'PRODUTOS DE LIMPEZA', slogan: '1001 UTILIDADES, NENHUMA FUNCIONA', bg: '#e30613', fg: '#ffffff', accent: '#ffd400' },
  'tigrao': { name: 'TIGRÃO', tag: 'TUBOS E CONEXÕES', slogan: 'VAZA, MAS COM PERSONALIDADE', bg: '#0067b1', fg: '#ffffff', accent: '#f39200' },
  'sujinil': { name: 'SUJINIL', tag: 'TINTAS', slogan: 'A COR QUE VOCÊ NÃO PEDIU', bg: '#f7f7f7', fg: '#b5121b', accent: '#2a6ebb', font: 'round' },
};

export const VAN_BRANDS = ['mercadosolto', 'aliexpresso', 'loguei', 'amazoff', 'corroios', 'gopostal', 'jamaicanas'] as const;

export function vanBrandIndex(roll: number): number {
  return roll < 0.4 ? Math.floor(roll * VAN_BRANDS.length / 0.4) : -1;
}

export const VAN_BRAND_PAINTS = VAN_BRANDS.map(id => {
  if (id === 'gopostal') return 0xfafafa;
  return parseInt(artwork[id].bg.slice(1), 16);
});

export const SEMI_LIVERIES: readonly SemiLivery[] = SEMI_BRAND_IDS.map(id => ({ id, ...artwork[id] }));
export const SEMI_LIVERY_COLORS: readonly number[] = SEMI_LIVERIES.map((l) => parseInt(l.bg.slice(1), 16));

/** Cor do cavalo/baú de cada marca do caminhão pequeno, na ordem de `TRUCK_BRANDS`. */
export const TRUCK_LIVERY_COLORS: readonly number[] = TRUCK_BRANDS.map((i) => SEMI_LIVERY_COLORS[i]);
