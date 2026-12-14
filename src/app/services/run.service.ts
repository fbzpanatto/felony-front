import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, firstValueFrom, timeout } from 'rxjs';
import { AuthService } from './auth.service';
import { PlayerApiService } from './api/player-api.service';
import { ApiRunEvent, ApiRunEndRequest, ApiRunEndResponse, ApiRunTickResponse } from './api/api.types';
import { CONFIG } from '../models/constants';
import { GameStateService } from './game-state.service';
import { RUN_WORLD_SCHEMA_V1 } from '../models/run-world';
import { ApiRunAdmissionIntent, ApiRunAdmissionResponse, RunAdmissionError } from './api/run-admission';

interface RunOwner {
  readonly accountId: string;
  readonly authSession: number;
}

interface RunIntent extends RunOwner {
  runId: string | null;
  readonly versioned: boolean;
  readonly street?: boolean;
  streetClockStart?: number;
  tickPending?: boolean;
  closing?: Promise<ApiRunEndResponse | null>;
  settlement?: PendingSettlement;
}

interface PendingSettlement {
  readonly runId: string;
  readonly body: ApiRunEndRequest & { readonly settlementId: string };
  status?: 'confirmed' | 'rejected';
}

interface PendingAdmission extends RunOwner {
  readonly request: ApiRunAdmissionIntent;
  response?: ApiRunAdmissionResponse;
}

/**
 * RUN SERVICE — gerencia a sessão de partida (run) no servidor (Fase 2).
 *
 * Uma run ancora todo o ganho econômico da partida no ledger do servidor:
 * o game-loop abre a run no início, chama `tick()` a cada frame (ele envia
 * telemetria de posição + a fila de eventos a cada ~5s) e encerra no game
 * over / saída ao menu.
 *
 * O SERVIDOR é quem calcula distância, PF, recompensas de missão, tarifas e
 * fiança — aqui só reportamos posição e eventos brutos (drift, fina...).
 *
 * `pendenteCash`/`pendenteBanked`: valores de eventos já aplicados no HUD
 * local mas ainda não confirmados pelo servidor (fila + lote em voo). O
 * game-loop usa isso na reconciliação do saldo para o dinheiro não "piscar"
 * na tela entre ticks. Offline (sem login): tudo inerte, jogo legado.
 */
@Injectable({ providedIn: 'root' })
export class RunService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PlayerApiService);
  private readonly gameState = inject(GameStateService);

  /** Intervalo entre ticks de telemetria (segundos). */
  private static readonly TICK_SEG = 5;
  private static readonly PILOT_REQUEST_TIMEOUT_MS = 12000;

  finalStreetTrail?: (runId: string) => ApiRunEndRequest['streetTrail'];
  onFinalFrontier?: (result: NonNullable<ApiRunEndResponse['frontier']>) => void;

  private intent: RunIntent | null = null;
  private admission: PendingAdmission | null = null;
  private fila: ApiRunEvent[] = [];
  private acumuladoSeg = 0;
  private temporaryPolice = false;

  /** Deltas locais ainda não confirmados pelo servidor (fila + lote em voo). */
  private pendCash = 0;
  private pendBanked = 0;

  private get ownedIntent(): RunIntent | null {
    const intent = this.intent;
    return intent && this.owns(intent) ? intent : null;
  }

  private owns(owner: RunOwner): boolean {
    return owner.accountId === this.auth.usuario()?.id && owner.authSession === this.auth.sessaoAtual;
  }

  get idAtual(): string | null { return this.ownedIntent?.runId ?? null; }
  get streetClockStart(): number | undefined { return this.ownedIntent?.streetClockStart; }
  get temAdmissaoV1(): boolean { return this.ownedIntent?.versioned === true; }
  get encerramentoV1Recusado(): boolean { return this.ownedIntent?.settlement?.status === 'rejected'; }
  get pendenteCash(): number { return this.ownedIntent ? this.pendCash : 0; }
  get pendenteBanked(): number { return this.ownedIntent ? this.pendBanked : 0; }

  private resetIntent(intent: RunIntent | null): void {
    this.intent = intent;
    this.fila = [];
    this.pendCash = 0;
    this.pendBanked = 0;
    this.acumuladoSeg = 0;
    this.temporaryPolice = false;
  }

  async prepararV1(vehicleInstanceId: string | undefined, expectedGeneration: number | undefined): Promise<ApiRunAdmissionResponse> {
    const accountId = this.auth.usuario()?.id;
    if (!accountId) throw new Error('Entre na sua conta para usar o piloto autenticado.');
    const previous = this.ownedIntent;
    if (previous?.versioned && previous.settlement?.status !== 'confirmed') {
      throw new Error('O encerramento da partida anterior precisa ser confirmado.');
    }
    let pending = this.admission;
    if (!pending || !this.owns(pending)) {
      if (expectedGeneration === undefined) throw new Error('O servidor não informou a geração da partida.');
      pending = {
        accountId,
        authSession: this.auth.sessaoAtual,
        request: { requestId: crypto.randomUUID(), expectedGeneration, worldRecipe: RUN_WORLD_SCHEMA_V1.generator, vehicleInstanceId },
      };
      this.admission = pending;
    }
    if (pending.request.vehicleInstanceId !== vehicleInstanceId) {
      throw new Error('Use o mesmo veículo para confirmar a tentativa anterior.');
    }
    try {
      const response = await firstValueFrom(this.api.startRunV1(pending.request).pipe(
        timeout(RunService.PILOT_REQUEST_TIMEOUT_MS),
      ));
      if (this.admission !== pending || !this.owns(pending)) throw new Error('A sessão mudou durante a admissão.');
      pending.response = response;
      return response;
    } catch (error) {
      const code = error instanceof HttpErrorResponse ? error.error?.codigo : undefined;
      const definitelyRejected = code === 'RUN_GERACAO_DESATUALIZADA' || code === 'RUN_ADMISSAO_DESATIVADA'
        || code === 'VEICULO_404' || code === 'RUN_LIMITE_GERACAO'
        || error instanceof RunAdmissionError && error.code !== 'invalid-response';
      if (definitelyRejected && this.admission === pending) this.admission = null;
      throw error;
    }
  }

  ativarV1(response: ApiRunAdmissionResponse): boolean {
    const pending = this.admission;
    if (!pending || pending.response !== response || !this.owns(pending)) return false;
    this.admission = null;
    this.resetIntent({ accountId: pending.accountId, authSession: pending.authSession, runId: response.runId, versioned: true });
    return true;
  }

  /** Abre uma partida no servidor (auto-fecha qualquer run esquecida lá). */
  iniciar(vehicleInstanceId: string | null, mode: string): Promise<boolean> {
    const usuario = this.auth.usuario();
    const intent: RunIntent | null = usuario
      ? { accountId: usuario.id, authSession: this.auth.sessaoAtual, runId: null, versioned: false, street: mode === 'street' }
      : null;
    this.admission = null;
    this.resetIntent(intent);
    if (!intent) return Promise.resolve(false);
    const origin = intent.street ? undefined : { x: this.gameState.homeChunkX(), y: this.gameState.homeChunkY() };
    return new Promise<boolean>((resolve) => {
      this.api.startRun(vehicleInstanceId, mode, origin).pipe(timeout(RunService.PILOT_REQUEST_TIMEOUT_MS)).subscribe({
        next: (r) => {
          const owned = this.ownedIntent === intent;
          if (owned) {
            intent.runId = r.runId;
            if (r.streetElapsedMs !== undefined && Number.isFinite(r.streetElapsedMs)) {
              intent.streetClockStart = performance.now() - r.streetElapsedMs;
            }
          }
          resolve(owned);
        },
        error: (err) => {
          if (this.ownedIntent === intent) console.warn('[Run] startRun falhou:', err);
          resolve(false);
        },
      });
    });
  }

  /**
   * Enfileira um evento econômico para o próximo tick e registra o delta
   * pendente (para a reconciliação de saldo não piscar no HUD).
   */
  enfileirar(ev: ApiRunEvent): void {
    const intent = this.ownedIntent;
    if (!intent?.runId) return;
    this.fila.push(ev);
    switch (ev.type) {
      case 'drift': case 'wrong_way': case 'near_miss': case 'speed': case 'escape': case 'takedown': case 'provoke':
        this.pendCash += ev.amount; break;
    }
  }

  get temEventosDeRua(): boolean { return this.fila.length > 0 && this.streetRunIdAtual !== null; }

  private get streetRunIdAtual(): string | null {
    const intent = this.ownedIntent;
    return intent?.street && intent.runId ? intent.runId : null;
  }

  retirarLoteDeRua(): ApiRunEvent[] {
    return this.streetRunIdAtual ? this.fila.splice(0, 50) : [];
  }

  confirmarLoteDeRua(lote: readonly ApiRunEvent[]): void {
    if (!this.streetRunIdAtual) return;
    this.baixarPendentes(lote);
  }

  /**
   * Chamado a cada frame pelo game-loop. A cada TICK_SEG segundos envia a
   * telemetria (posição + instância dirigida) e a fila de eventos.
   * A resposta chega via `onResultado` (créditos de PF/missões + carteira).
   */
  tick(
    dt: number,
    x: number,
    z: number,
    vehicleInstanceId: string | null,
    vehicleType: string | null,
    aPe: boolean,
    onResultado: (r: ApiRunTickResponse) => void,
    temporaryPolice = false,
  ): void {
    if (vehicleInstanceId === '') vehicleInstanceId = null;
    const intent = this.ownedIntent;
    if (!intent?.runId || intent.street) return;
    const runId = intent.runId;
    if (temporaryPolice !== this.temporaryPolice) {
      this.temporaryPolice = temporaryPolice;
      this.acumuladoSeg = RunService.TICK_SEG;
    }
    this.acumuladoSeg += dt;
    if (this.acumuladoSeg < RunService.TICK_SEG || intent.tickPending) return;
    intent.tickPending = true;
    this.acumuladoSeg = 0;

    const eventos = this.fila.splice(0);
    // O lote sai da fila mas continua "pendente" até a resposta confirmar.
    this.api.tickRun(runId, {
      x, z, vehicleInstanceId, vehicleType, onFoot: aPe || undefined, temporaryPolice: temporaryPolice || undefined, events: eventos.length ? eventos : undefined,
    }).pipe(timeout(RunService.PILOT_REQUEST_TIMEOUT_MS), finalize(() => { intent.tickPending = false; })).subscribe({
      next: (r) => {
        if (this.ownedIntent !== intent || intent.runId !== runId) return;
        this.baixarPendentes(eventos);
        onResultado(r);
      },
      error: (e) => {
        if (this.ownedIntent !== intent || intent.runId !== runId) return;
        // Run encerrada no servidor (fim em outra aba, etc.): para de insistir.
        if (e?.error?.codigo === 'RUN_INATIVA' || e?.error?.codigo === 'RUN_404') {
          this.intent = null;
          this.fila = [];
          this.pendCash = 0;
          this.pendBanked = 0;
        }
        // Erro de rede: eventos já saíram da fila, mas seguem nos pendentes —
        // o próximo tick bem-sucedido reconcilia com a verdade do servidor.
      },
    });
  }

  /**
   * Encerra a partida (game over / saída ao menu). Envia a posição final e
   * o restante da fila — o tick final ainda vale crédito antes de fechar.
   * Se o motivo é prisão, o SERVIDOR calcula e cobra a fiança.
   */
  encerrar(
    reason: string,
    x?: number,
    z?: number,
    vehicleInstanceId?: string | null,
    vehicleType?: string | null,
    aPe = false,
    temporaryPolice = false,
    onResultado?: (r: ApiRunEndResponse) => void,
  ): Promise<ApiRunEndResponse | null> {
    const intent = this.ownedIntent;
    if (!intent) return Promise.resolve(null);
    if (intent.closing) return intent.versioned ? intent.closing : Promise.resolve(null);
    if (intent.settlement) return this.enviarEncerramentoV1(intent, intent.settlement, onResultado);
    const runId = intent.runId;
    if (!runId) {
      this.intent = null;
      return Promise.resolve(null);
    }
    intent.runId = null;
    const eventos = this.fila.splice(0);
    if (intent.versioned) {
      const settlement: PendingSettlement = { runId, body: Object.freeze({
        settlementId: crypto.randomUUID(), reason, x, z, vehicleType,
        vehicleInstanceId: vehicleInstanceId === '' ? null : vehicleInstanceId,
        onFoot: aPe, temporaryPolice,
        events: eventos.length ? Object.freeze(eventos.map(ev => Object.freeze({ ...ev }))) : undefined,
      }) };
      intent.settlement = settlement;
      return this.enviarEncerramentoV1(intent, settlement, onResultado);
    }
    const streetTrail = intent.street ? this.finalStreetTrail?.(runId) : undefined;
    const request = this.api.endRun(runId, intent.street ? { reason, ...(streetTrail && { streetTrail }) } : {
      reason, x, z,
      vehicleInstanceId: vehicleInstanceId ?? undefined,
      vehicleType: vehicleType ?? undefined,
      onFoot: aPe || undefined,
      temporaryPolice: temporaryPolice || undefined,
      events: eventos.length ? eventos : undefined,
    });
    const closing = this.confirmarEncerramento(intent, request, onResultado);
    intent.closing = closing;
    return closing;
  }

  private enviarEncerramentoV1(intent: RunIntent, settlement: PendingSettlement,
    onResultado?: (r: ApiRunEndResponse) => void): Promise<ApiRunEndResponse | null> {
    const request = this.api.endRun(settlement.runId, settlement.body).pipe(timeout(RunService.PILOT_REQUEST_TIMEOUT_MS));
    const closing = this.confirmarEncerramento(intent, request, onResultado);
    intent.closing = closing;
    return closing;
  }

  private async confirmarEncerramento(
    intent: RunIntent,
    request: ReturnType<PlayerApiService['endRun']>,
    onResultado?: (r: ApiRunEndResponse) => void,
  ): Promise<ApiRunEndResponse | null> {
    let resultado: ApiRunEndResponse | undefined;
    try {
      resultado = await request.toPromise();
    } catch (error) {
      if (this.ownedIntent === intent && intent.settlement) {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
          intent.settlement.status = 'rejected';
        } else {
          intent.closing = undefined;
        }
      }
      return null;
    }
    if (this.ownedIntent !== intent) return null;
    if (intent.settlement) {
      if (!resultado) {
        intent.closing = undefined;
        return null;
      }
      intent.settlement.status = 'confirmed';
    }
    // Servidor confirmou tudo: nada mais pendente.
    this.pendCash = 0;
    this.pendBanked = 0;
    if (resultado?.frontier) this.onFinalFrontier?.(resultado.frontier);
    if (resultado) onResultado?.(resultado);
    return resultado ?? null;
  }

  /** Desconta do pendente o lote que o servidor acabou de confirmar. */
  private baixarPendentes(lote: readonly ApiRunEvent[]): void {
    for (const ev of lote) {
      switch (ev.type) {
        case 'drift': case 'wrong_way': case 'near_miss': case 'speed': case 'escape': case 'takedown': case 'provoke':
          this.pendCash -= ev.amount; break;
      }
    }
    // Clamp contra ruído de arredondamento (centavos flutuantes do cliente).
    if (Math.abs(this.pendCash) < 0.01) this.pendCash = 0;
    if (Math.abs(this.pendBanked) < 0.01) this.pendBanked = 0;
  }
}
