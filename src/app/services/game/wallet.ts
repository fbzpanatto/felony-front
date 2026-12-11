/**
 * A CARTEIRA DA PARTIDA — dinheiro em mãos e no cofre, com a matemática das regras.
 *
 * CONTRATO
 *
 *   - **O que É:** o estado da carteira (UM objeto) e as OPERAÇÕES sobre ele — quanto vale um
 *     depósito, o que um depósito faz, como reconciliar com a verdade do servidor.
 *   - **O que NÃO é:** não conhece o laço, o HUD, a API nem o jogador. Não publica sinal e não
 *     escreve em tela — quem chama é que publica.
 *   - **Por que existe:** enquanto `cash` e `banked` eram dois campos soltos do `game-loop`,
 *     qualquer função que mexesse neles só podia ser extraída recebendo o serviço INTEIRO — o
 *     "`this` disfarçado" que o `PLANO-REFATORACAO` §5 proíbe (pior que não extrair). Com UM
 *     objeto, a função recebe o objeto e nada mais do laço. É o pré-requisito nomeado na
 *     Parada de D3.
 *
 * `reconciliar` é o coração do dinheiro honesto: o saldo local é sempre
 * **servidor + o que ainda está em voo** (a fila de eventos do `run.service`), nunca negativo.
 * O "+ pendente" existe para o HUD não piscar para trás quando um evento foi reportado mas a
 * confirmação do servidor ainda não voltou.
 */

export interface Carteira {
  /** Dinheiro em mãos — volátil por partida: o que não foi depositado morre no fim dela. */
  cash: number;
  /** Dinheiro no cofre — é o que sobrevive ao fim da partida. */
  banked: number;
}

export function novaCarteira(cash = 0, banked = 0): Carteira {
  return { cash, banked };
}

/** Valor creditado ao depositar: as mãos × (1 + bônus), arredondado a centavos. */
export function valorDoDeposito(carteira: Carteira, bonus: number): number {
  return Math.round(carteira.cash * (1 + bonus) * 100) / 100;
}

/**
 * Depósito LOCAL (otimista): o cofre recebe com bônus e as mãos zeram. Devolve o valor
 * creditado, para quem quiser mostrar.
 *
 * É um adiantamento para o jogador não ver o dinheiro "sumir" da tela enquanto a resposta do
 * servidor não chega — o saldo OFICIAL volta por `reconciliar`, e é ele que manda no fim.
 */
export function depositarLocal(carteira: Carteira, bonus: number): number {
  const got = valorDoDeposito(carteira, bonus);
  carteira.banked += got;
  carteira.cash = 0;
  return got;
}

/** Reconciliação: verdade do servidor + o que está em voo, nunca negativo. */
export function reconciliar(
  carteira: Carteira,
  doServidor: { cash: number; banked: number },
  emVoo: { cash: number; banked: number },
): void {
  carteira.cash = Math.max(0, doServidor.cash + emVoo.cash);
  carteira.banked = Math.max(0, doServidor.banked + emVoo.banked);
}

/**
 * Fiança offline: debita o cofre localmente.
 *
 * ONLINE quem calcula é o SERVIDOR (5% do cofre, regra de `game_rules`) — este caminho só
 * cobre o modo sem conexão, para a prisão não sair de graça quando não há API.
 */
export function debitarDoCofre(carteira: Carteira, valor: number): void {
  carteira.banked -= valor;
}
