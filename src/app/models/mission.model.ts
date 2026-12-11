import { GameStateService } from '../services/game-state.service';
import { GarageService } from '../services/garage.service';
import { CONFIG } from './constants';

export type MissionState = 'locked' | 'available' | 'active' | 'completed';

export abstract class Mission {
  public id: string;
  public type: string;
  public state: MissionState = 'locked';

  constructor(id: string, type: string) {
    this.id = id;
    this.type = type;
  }

  abstract get title(): string;
  abstract get description(): string;
  abstract get rewardText(): string;

  /**
   * Verifica se as condições da missão foram cumpridas passivamente ou ativamente.
   * Retorna true se a missão acabou de ser completada.
   */
  abstract checkProgress(playerDistKm: number, gameState: GameStateService): boolean;

  /**
   * Concede a recompensa financeira ou destrava recursos.
   */
  abstract grantRewards(gameState: GameStateService, garage: GarageService): void;
}

export class FrontierMission extends Mission {
  public targetKm: number;
  private primeMultiplier: number;
  private rewardCash: number;

  constructor(kmIndex: number) {
    super(`pf_${kmIndex}`, 'frontier');
    this.targetKm = kmIndex;
    
    // O array PRIME_MULTIPLIERS vai do índice 0 ao 99 (100 elementos)
    // Se o km for maior que o tamanho, fixamos no último
    const safeIndex = Math.min(Math.max(kmIndex - 1, 0), CONFIG.PRIME_MULTIPLIERS.length - 1);
    this.primeMultiplier = CONFIG.PRIME_MULTIPLIERS[safeIndex];
    
    // Recompensa: 10x o multiplicador primo
    this.rewardCash = 10 * this.primeMultiplier;
    
    // Missões de fronteira são ativas por padrão
    this.state = 'active';
  }

  get title(): string {
    return `Fronteira Km ${this.targetKm}`;
  }

  get description(): string {
    return `Afaste-se ${this.targetKm}km do ponto inicial para expandir sua fronteira e coletar a recompensa.`;
  }

  get rewardText(): string {
    return `R$ ${this.rewardCash}`;
  }

  checkProgress(playerDistKm: number, gameState: GameStateService): boolean {
    if (this.state !== 'active') return false;

    // Concluída passivamente quando o jogador atinge ou ultrapassa o KM alvo
    // A condição natural é que ele chega na "fronteira" (que é o raio em km)
    if (playerDistKm >= this.targetKm) {
      this.state = 'completed';
      return true;
    }
    return false;
  }

  grantRewards(gameState: GameStateService, garage: GarageService): void {
    gameState.banked.set(gameState.banked() + this.rewardCash);
    gameState.toast(`FRONTEIRA KM ${this.targetKm} ALCANÇADA! +R$ ${this.rewardCash} DEPOSITADOS NO COFRE`, '#ffd23f');
  }
}
