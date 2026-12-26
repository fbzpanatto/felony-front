import { camposRespawn } from './places/campos-town/town-services';
import { Injectable, inject } from '@angular/core';
import { catchError, concatMap, EMPTY, filter, firstValueFrom, map, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlsService } from './game/controls.service';
import { MOUSE_DEAD_ZONES, MOUSE_DEFAULT, MOUSE_RANGES, type MousePreference } from './game/mouse-steering';
import { PlayerApiService } from './api/player-api.service';
import { AuthService } from './auth.service';
import { GarageService } from './garage.service';
import { GameStateService } from './game-state.service';
import { MissionService } from './mission.service';
import { CollectiblesService } from './collectibles.service';

/**
 * Sincronização do progresso do jogador com o servidor.
 *
 * `hidratar()` baixa o agregado `GET /player/state` e aplica nos services
 * locais (garagem, carteira, missões). Chamado:
 *  - no boot, quando há sessão resolvida (app initializer);
 *  - após login/register (pelo painel de auth do menu).
 *
 * FASE 1: sincronização por "puxar estado" nos momentos-chave. Na Fase 2
 * (runs & anti-cheat) os ganhos dentro da partida passam a ser validados
 * pelo servidor em tempo real.
 */
@Injectable({ providedIn: 'root' })
export class PlayerSyncService {
  private readonly api = inject(PlayerApiService);
  private readonly auth = inject(AuthService);
  private readonly garage = inject(GarageService);
  private readonly gameState = inject(GameStateService);
  private readonly missions = inject(MissionService);
  private readonly collectibles = inject(CollectiblesService);
  private readonly controls = inject(ControlsService);
  private mouseSession = -1;
  private cameraSession = -1;

  constructor() {
    this.controls.camera.changes.pipe(
      filter(() => this.auth.autenticado()),
      map(camera => {
        this.cameraSession = this.auth.sessaoAtual;
        return { camera, session: this.cameraSession };
      }),
      concatMap(({ camera, session }) => {
        if (session !== this.auth.sessaoAtual || !this.auth.autenticado()) return EMPTY;
        return this.api.setDriveCamera(camera).pipe(timeout(12000), catchError(() => {
          if (session === this.auth.sessaoAtual) this.gameState.toast('CÂMERA NÃO SALVA NA CONTA', '#ff8a3d');
          return EMPTY;
        }));
      }),
      takeUntilDestroyed(),
    ).subscribe();
    this.controls.mouseChanges.pipe(
      map(preference => {
        this.mouseSession = this.auth.sessaoAtual;
        const save = this.auth.autenticado();
        this.controls.mouseSave.set(save ? 'saving' : 'session');
        return { preference, session: this.mouseSession, save };
      }),
      concatMap(({ preference, session, save }) => this.saveMouse(preference, session, save)),
      takeUntilDestroyed(),
    ).subscribe();
  }

  private async saveMouse(preference: MousePreference, session: number, save: boolean): Promise<void> {
    if (!save || session !== this.auth.sessaoAtual) return;
    let saved = false;
    try {
      await firstValueFrom(this.api.setMouse(preference).pipe(timeout(12000)));
      saved = true;
    } catch {}
    if (session === this.auth.sessaoAtual && preference === this.controls.mouse()) {
      this.controls.mouseSave.set(saved ? 'saved' : 'failed');
    }
  }

  public async hidratar(stillCurrent?: () => boolean): Promise<number | undefined> {
    const accountId = this.auth.usuario()?.id;
    const session = this.auth.sessaoAtual;
    if (!accountId) return undefined;
    try {
      const stateRequest = this.api.getPlayerState();
      const state = await firstValueFrom(stillCurrent ? stateRequest.pipe(timeout(12000)) : stateRequest);
      if (this.auth.sessaoAtual !== session || this.auth.usuario()?.id !== accountId ||
          (stillCurrent && !stillCurrent())) return undefined;

      this.auth.isTester.set(state.isTester === true);
      if (this.cameraSession !== session) {
        this.cameraSession = session;
        this.controls.camera.load(state.garage.camera);
      }
      if (this.mouseSession !== session) {
        this.mouseSession = session;
        const { mouseRange, mouseDeadZone, mouseLines } = state.garage;
        this.controls.mouse.set({
          enabled: !!mouseRange,
          range: MOUSE_RANGES.find(range => range === mouseRange) ?? MOUSE_DEFAULT.range,
          deadZone: ([0, ...MOUSE_DEAD_ZONES] as const).find(zone => zone === mouseDeadZone) ?? MOUSE_DEFAULT.deadZone,
          lines: mouseLines ?? MOUSE_DEFAULT.lines,
        });
        this.controls.mouseSave.set('saved');
      }
      // Carteira (servidor é a fonte da verdade do dinheiro).
      this.gameState.cash.set(state.wallet.cash);
      this.gameState.banked.set(state.wallet.banked);

      // Garagem + CarDex + pneus.
      this.garage.hidratar(state.garage);

      // Missões (estado por jogador vindo do servidor).
      this.missions.hidratar(state.missions);
      if (state.collectibles) this.collectibles.hydrate(accountId, state.collectibles);
      this.gameState.streetRespawn.set(camposRespawn(state.streetRespawn ?? null)?.chunk ?? null);
      return state.runStartGeneration;
    } catch {
      // Falha de rede no boot: jogo segue com estado local (offline).
      return undefined;
    }
  }
}
