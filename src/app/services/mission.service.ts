import { Injectable, signal, computed, inject } from '@angular/core';
import { GameStateService } from './game-state.service';
import { GarageService } from './garage.service';
import { AuthService } from './auth.service';
import { Mission, FrontierMission } from '../models/mission.model';
import { CONFIG } from '../models/constants';
import { ApiMission } from './api/api.types';

@Injectable({
  providedIn: 'root'
})
export class MissionService {
  private readonly gameState = inject(GameStateService);
  private readonly garage = inject(GarageService);
  private readonly auth = inject(AuthService);

  // Lista polimórfica de todas as missões instanciadas
  private _missions = signal<Mission[]>([]);
  
  // UI State
  private _isPhoneOpen = signal<boolean>(false);

  // Public getters
  public isPhoneOpen = this._isPhoneOpen.asReadonly();
  public readonly missions = this._missions.asReadonly();

  // Retorna a próxima missão de fronteira que não foi completada
  public activeFrontierMission = computed(() => {
    return this._missions().find(m => m.type === 'frontier' && m.state === 'active') || null;
  });

  public isAllCompleted = computed(() => {
    return this._missions().every(m => m.state === 'completed');
  });

  constructor() {
    this.initializeMissions();
  }

  public hidratar(missoes: ApiMission[]): void {
    const porId = new Map(missoes.map((m) => [m.id, m]));
    const atuais = this._missions();
    for (const m of atuais) {
      const remota = porId.get(m.id);
      if (remota) m.state = remota.state;
    }
    this._missions.set([...atuais]);
  }

  private initializeMissions(): void {
    const initialMissions: Mission[] = [];

    const frontierCount = CONFIG.PRIME_MULTIPLIERS.length;
    for (let i = 1; i <= frontierCount; i++) {
      initialMissions.push(new FrontierMission(i));
    }
    
    this._missions.set(initialMissions);
  }

  public togglePhone(): void {
    this._isPhoneOpen.update(v => !v);
  }

  public closePhone(): void {
    this._isPhoneOpen.set(false);
  }

  public concluirDoServidor(concluidas: { id: string; km: number; reward: number }[]): void {
    const atuais = this._missions();
    let mudou = false;
    for (const c of concluidas) {
      const m = atuais.find((x) => x.id === c.id);
      if (m && m.state !== 'completed') {
        m.state = 'completed';
        mudou = true;
        this.gameState.toast(
          `FRONTEIRA KM ${c.km} ALCANÇADA! +R$ ${c.reward} DEPOSITADOS NO COFRE`, '#ffd23f',
        );
      }
    }
    if (mudou) this._missions.set([...atuais]);
  }

  public updateProgress(playerX: number, playerZ: number): void {
    if (this.auth.autenticado() || this.auth.testDrive?.()) return; // servidor-autoritativo (Fase 2)
    const homeX = this.gameState.homeChunkX() * 80;
    const homeY = this.gameState.homeChunkY() * 80;
    const distInKm = Math.floor(Math.hypot(playerX - homeX, playerZ - homeY) / 1000);

    let missionsUpdated = false;
    const currentMissions = this._missions();

    for (const mission of currentMissions) {
      if (mission.state === 'active') {
        const justCompleted = mission.checkProgress(distInKm, this.gameState);
        if (justCompleted) {
          mission.grantRewards(this.gameState, this.garage);
          missionsUpdated = true;
          this.gameState.flash('#3dff9e');
        }
      }
    }

    if (missionsUpdated) { this._missions.set([...currentMissions]) }
  }
}
