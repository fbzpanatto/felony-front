import { ApiRunTickResponse } from '../api/api.types';
import { AudioService } from '../audio.service';
import { GarageService } from '../garage.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { MissionService } from '../mission.service';
import { RunService } from '../run.service';
import { Vehicle } from '../../models/vehicle';
import { Carteira, reconciliar } from './wallet';

/**
 * A CONVERSA COM O SERVIDOR — o que o jogo pede e o que ele faz com a resposta.
 *
 * CONTRATO
 *
 *   - **O que É:** as três conversas de uma partida com a API — abrir a run (`abrirRun`), aplicar
 *     o que o tick confirmou (`aplicarTick`) e reconciliar a carteira (`reconciliarCarteira`).
 *   - **O que NÃO é:** não conhece o laço nem o estado dele. O que precisa entra por `DepsSync`,
 *     uma lista **explícita e estreita** — não o serviço inteiro. Essa é a diferença entre
 *     extrair e disfarçar o `this` (ver a nota de D1 no `PLANO-REFATORACAO` §5): passando o
 *     laço, a função alcança qualquer campo e o arquivo novo não vale nada.
 *   - **A carteira entra por parâmetro** (`game/wallet.ts`, que é de quem chama) e a publicação
 *     dos sinais do HUD sai por callback: **quem fala com a UI é o laço**, não este módulo.
 *
 * O que este módulo concentra é a parte que erra em silêncio: **qual instância é válida**, o
 * que cada resposta do tick autoriza, e como o saldo local volta à verdade do servidor sem
 * piscar na tela do jogador.
 */

export interface DepsSync {
  /** A carteira da partida (dona dos números); este módulo só a opera. */
  wallet: Carteira;
  /** Veículo do jogador — usado para creditar PF na instância e para ancorar os efeitos. */
  player: Vehicle | null;
  /** A pé o tick também vem `sem_registro`, mas aí o aviso de carro sem registro não se aplica. */
  aPe: boolean;
  gameState: GameStateService;
  garage: GarageService;
  mission: MissionService;
  graphics: GraphicsService;
  audio: AudioService;
  runs: RunService;
  /** Publica a carteira nos sinais do HUD. Quem publica é o laço — a UI é dele. */
  publicarCarteira: () => void;
}

/**
 * Abre a run no servidor.
 *
 * A REGRA que mora aqui: só é instância válida o que existe na garagem; um id solto só passa se
 * tiver cara de uuid (é o caso da instância recém-guardada, antes de a garagem recarregar). Um
 * TIPO do CarDex ("sedan") não é instância — mandá-lo como instância faria o servidor recusar.
 */
export function abrirRun(deps: DepsSync, vehicleId: string): void {
  if (!vehicleId) {
    deps.runs.iniciar(null, 'normal');
    return;
  }
  const instancia = deps.garage.getStoredCar(vehicleId);
  const idValido = instancia ? instancia.id : (vehicleId.includes('-') ? vehicleId : null);
  deps.runs.iniciar(idValido, 'normal');
}

/**
 * Aplica o que o tick do servidor confirmou. Ordem preservada do original: PF, missões e só
 * então a carteira (a reconciliação é sempre a última — é ela que manda no saldo).
 */
export function aplicarTick(deps: DepsSync, r: ApiRunTickResponse): void {
  const player = deps.player;
  // PF por distância: o servidor creditou — reflete na instância local.
  const creditado = r.creditedVehicleId ?? (typeof player?.instanceId === 'string' ? player.instanceId : null);
  if (player && creditado && r.frontierPoints !== null) {
    deps.garage.aplicarPfServidor(creditado, r.frontierPoints, r.distKm, r.pfEarned, r.newKms);
    if (r.pfEarned > 0) {
      deps.gameState.toast(`FRONTEIRA ALCANÇADA! +${r.pfEarned} PF PARA O VEÍCULO!`, '#ebd723');
      deps.graphics.addPopupOverlay(player.pos.x, 4.2, player.pos.y, `+${r.pfEarned} PF (FRONTEIRA)`, '#ebd723');
      deps.audio.blip('powerup');
    }
  }
  const aviso = r.progressStatus ? deps.garage.avisoDeProgresso(r.progressStatus, player !== null && !deps.aPe && !player.temporaryPolice, player?.type ?? null) : null;
  if (aviso) deps.gameState.toast(aviso, '#ff9f1c');
  // Missões de fronteira concluídas no servidor (recompensa já no cofre).
  if (r.missionsCompleted.length > 0) {
    deps.mission.concluirDoServidor(r.missionsCompleted);
    deps.gameState.flash('#3dff9e');
  }
  reconciliarCarteira(deps, r.wallet);
}

/**
 * Reconcilia o saldo local com a verdade do servidor, preservando os eventos ainda não
 * confirmados (fila/em voo) para o HUD não "piscar" para trás.
 */
export function reconciliarCarteira(deps: DepsSync, w: { cash: number; banked: number }): void {
  reconciliar(deps.wallet, w, { cash: deps.runs.pendenteCash, banked: deps.runs.pendenteBanked });
  deps.publicarCarteira();
}

export function encerrarRunAtual(runs: Pick<RunService, 'encerrar'>, heat: number): Promise<unknown> {
  return runs.encerrar(heat > 0 ? 'arrested' : 'quit');
}
