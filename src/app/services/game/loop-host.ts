import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';

/**
 * O QUE OS MÓDULOS DE `game/` PODEM LER DO LAÇO — e nada além disso.
 *
 * CONTRATO
 *
 *   - **O que É:** a lista dos valores VIVOS que continuam no `GameLoopService` (o carro do
 *     jogador, que troca a cada roubo; o estado da partida; o relógio; o modo discreto; a pé) e
 *     dos efeitos que só o laço decide (`gameOver`). O laço monta UM objeto destes no construtor,
 *     com getters — nada é copiado, nada é alocado por quadro.
 *   - **O que NÃO é:** não é o serviço. Cada módulo declara `Pick<LoopHost, ...>` com exatamente o
 *     que usa, então o tipo mostra a dependência e o compilador recusa o resto.
 */
export interface LoopHost {
  /** Veículo do jogador (getter: o laço troca a instância ao roubar um carro; o setter é do pé). */
  player: Vehicle;
  /** 'MENU' | 'PLAYING' | 'BUSTED' — o estado da partida no laço. */
  readonly state: string;
  readonly onFoot: boolean;
  /** Velocidade a pé (o mesmo vetor do laço, mutado no lugar). */
  readonly footVel: THREE.Vector2;
  readonly footY: number;
  /** Limitador/modo discreto ligado. */
  stealthMode: boolean;
  /** s de simulação desde o início da partida (relógio dos semáforos). */
  readonly elapsed: number;
  /** Teclas seguradas (o MESMO objeto dos listeners do laço). */
  readonly keys: { [key: string]: boolean };
  /** Distância percorrida na partida (HUD); o pé soma a caminhada. */
  distance: number;
  /** Fim de jogo pelo motivo dado (só o laço encerra a partida). */
  gameOver(reason: string): void;
  /** Reconcilia a carteira com o saldo do servidor (corpo em `game/server-sync.ts`). */
  reconciliarCarteira(w: { cash: number; banked: number }): void;
  /** Recalcula o topo do carro do jogador (base do teto das viaturas) após trocar de carro. */
  refreshPlayerBaseTop(): void;
}
