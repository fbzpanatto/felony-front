import type { BodyKit } from '../../models/body-kit';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { StreetEventReceipt, StreetGarageReceipt, StreetRequest, StreetResponse } from '../game/street-world-authority';
import type { CollectibleItem } from '../../models/collectibles';
import {
  ApiBodyKitResult, ApiCatalog, ApiPlayerState, ApiStoredVehicle, ApiPurchaseResult,
  ApiRunEvent, ApiRunStartResponse, ApiRunTickResponse, ApiRunEndRequest, ApiRunEndResponse,
  ApiPartPurchaseResult, ApiPartsEquipResult, ApiCarSetup, ApiBuild, ApiBuildResponse, ApiStoreVehicleResult,
  ApiStreetRespawn,
} from './api.types';
import {
  ApiRunAdmissionIntent, ApiRunAdmissionResponse, readRunAdmission, readRunSettlement, RunAdmissionError,
} from './run-admission';

/**
 * Comunicação HTTP pura com os endpoints de jogo (catálogo, estado do
 * jogador, garagem, carteira). Sem estado e sem UI — quem orquestra são os
 * services de domínio (GarageService, GameStateService...).
 */
@Injectable({ providedIn: 'root' })
export class PlayerApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  // ── Catálogo (público) ─────────────────────────────────────────────────────

  getCatalog(): Observable<ApiCatalog> {
    return this.http.get<ApiCatalog>(`${this.base}/catalog`);
  }

  // ── Agregado de boot ───────────────────────────────────────────────────────

  startTestDrive(settings: import('../game/test-drive').DriveSettings) {
    return this.http.post<import('../game/test-drive').TestDrive>(`${this.base}/player/test-drive`, settings);
  }

  getPlayerState(): Observable<ApiPlayerState> {
    return this.http.get<ApiPlayerState>(`${this.base}/player/state`);
  }

  setMouse({ enabled, range, deadZone, lines }: import('../game/mouse-steering').MousePreference): Observable<void> {
    return this.http.put<void>(`${this.base}/player/mouse-steering`, { mouseRange: enabled ? range : 0, deadZone, lines });
  }

  setDriveCamera(camera: import('../game/drive-camera').DriveCameraPreference): Observable<void> {
    return this.http.put<void>(`${this.base}/player/camera`, camera);
  }

  setStreetRespawn(chunk: ApiStreetRespawn | null): Observable<{ streetRespawn: ApiStreetRespawn | null }> {
    return this.http.put<{ streetRespawn: ApiStreetRespawn | null }>(`${this.base}/player/respawn`, { chunk });
  }

  playStreet(runId: string, request: StreetRequest): Observable<StreetResponse> {
    return this.http.post<StreetResponse>(`${this.base}/runs/${runId}/street`, request);
  }

  collectItems({ runId, eventId }: StreetEventReceipt): Observable<{ inserted: number; collectibles: CollectibleItem[] }> {
    return this.http.post<{ inserted: number; collectibles: CollectibleItem[] }>(
      `${this.base}/player/collectibles`, { runId, eventIds: [eventId] },
    );
  }

  // ── Garagem ────────────────────────────────────────────────────────────────

  /** `rewards`: cash paid to the vault for a first conquest (and once for the full CarDex). */
  storeVehicle(receipt: StreetGarageReceipt, replaceVehicleId?: string): Observable<ApiStoreVehicleResult> {
    return this.http.post<ApiStoreVehicleResult>(
      `${this.base}/garage/vehicles`, { ...receipt, replaceVehicleId },
    );
  }

  discardVehicle(id: string): Observable<{ descartado: string }> {
    return this.http.delete<{ descartado: string }>(`${this.base}/garage/vehicles/${id}`);
  }

  activateVehicle(id: string): Observable<{ activeVehicleId: string }> {
    return this.http.post<{ activeVehicleId: string }>(`${this.base}/garage/vehicles/${id}/activate`, {});
  }

  upgradeStat(id: string, stat: string): Observable<{ vehicle: ApiStoredVehicle; custoPf: number }> {
    return this.http.post<{ vehicle: ApiStoredVehicle; custoPf: number }>(
      `${this.base}/garage/vehicles/${id}/upgrades`, { stat },
    );
  }

  /** Nova build do tipo: 1 e 2 grátis, as demais cobradas pelo servidor. */
  createBuild(id: string): Observable<ApiBuildResponse> {
    return this.http.post<ApiBuildResponse>(`${this.base}/garage/vehicles/${id}/builds`, {});
  }

  /** Remap: grava a alocação completa. */
  setBuild(id: string, slot: number, stats: ApiBuild['stats']): Observable<ApiBuildResponse> {
    return this.http.put<ApiBuildResponse>(`${this.base}/garage/vehicles/${id}/builds/${slot}`, stats);
  }

  activateBuild(id: string, slot: number): Observable<ApiBuildResponse> {
    return this.http.post<ApiBuildResponse>(`${this.base}/garage/vehicles/${id}/builds/${slot}/activate`, {});
  }

  /** Acerto do carro (sliders -2..2): grátis; devolve o spec efetivo recalculado. */
  updateVehicleSetup(id: string, setup: ApiCarSetup): Observable<{ vehicle: ApiStoredVehicle }> {
    return this.http.put<{ vehicle: ApiStoredVehicle }>(
      `${this.base}/garage/vehicles/${id}/setup`, setup,
    );
  }

  updateVehicleBodyKit(id: string, bodyKit: BodyKit, expectedPrice: number): Observable<ApiBodyKitResult> {
    return this.http.put<ApiBodyKitResult>(`${this.base}/garage/vehicles/${id}/body-kit`, { bodyKit, expectedPrice });
  }

  updateVehiclePaint(id: string, paint: number): Observable<{ paint: number }> {
    return this.http.put<{ paint: number }>(`${this.base}/garage/vehicles/${id}/paint`, { paint });
  }

  buySlot(): Observable<ApiPurchaseResult & { purchasedSlots: number; maxSlots: number }> {
    return this.http.post<ApiPurchaseResult & { purchasedSlots: number; maxSlots: number }>(
      `${this.base}/garage/slots`, {},
    );
  }

  // ── Peças (motor, turbo, freio, suspensão, chassi e pneu) ───────────────────

  /** Compra uma peça NOVA; o preço é o do catálogo do servidor. */
  buyPart(id: string): Observable<ApiPartPurchaseResult> {
    return this.http.post<ApiPartPurchaseResult>(`${this.base}/garage/parts/${id}/buy`, {});
  }

  /** Equipa uma INSTÂNCIA no carro. Se o slot estiver ocupado, o ocupante volta à mochila. */
  equipPart(instanceId: string, vehicleInstanceId: string): Observable<ApiPartsEquipResult> {
    return this.http.post<ApiPartsEquipResult>(`${this.base}/garage/parts/${instanceId}/equip`, {
      vehicleInstanceId,
    });
  }

  /** Tira a peça do carro onde estiver e devolve para a mochila. */
  unequipPart(instanceId: string): Observable<ApiPartsEquipResult> {
    return this.http.delete<ApiPartsEquipResult>(`${this.base}/garage/parts/${instanceId}/equip`);
  }

  // ── Carteira ───────────────────────────────────────────────────────────────

  /** Deposita todo o cash no cofre; com runId o lançamento fica amarrado à partida. */
  deposit(runId?: string): Observable<{ depositado: number; cash: number; banked: number }> {
    return this.http.post<{ depositado: number; cash: number; banked: number }>(
      `${this.base}/wallet/deposit`, runId ? { runId } : {},
    );
  }

  // ── Runs (Fase 2 — sessões de partida anti-cheat) ──────────────────────────

  startRun(vehicleInstanceId: string | null, mode: string, origin?: { x: number; y: number }): Observable<ApiRunStartResponse> {
    return this.http.post<ApiRunStartResponse>(`${this.base}/runs`, {
      vehicleInstanceId: vehicleInstanceId ?? undefined,
      mode,
      originChunk: origin,
    });
  }

  startRunV1(intent: ApiRunAdmissionIntent): Observable<ApiRunAdmissionResponse> {
    const { requestId, expectedGeneration, vehicleInstanceId, mode, worldRecipe } = intent;
    if (!Number.isSafeInteger(expectedGeneration) ||
        expectedGeneration < 0 || expectedGeneration >= Number.MAX_SAFE_INTEGER) {
      return throwError(() => new RunAdmissionError('invalid-generation'));
    }
    return this.http.post<unknown>(`${this.base}/runs`, {
      admissionVersion: 1, requestId, expectedGeneration, vehicleInstanceId, mode, worldRecipe,
    }).pipe(map(body => readRunAdmission(body, expectedGeneration + 1)));
  }

  tickRun(runId: string, body: {
    x: number; z: number; vehicleInstanceId?: string | null; vehicleType?: string | null; onFoot?: boolean; temporaryPolice?: boolean; events?: ApiRunEvent[];
  }): Observable<ApiRunTickResponse> {
    return this.http.post<ApiRunTickResponse>(`${this.base}/runs/${runId}/tick`, body);
  }

  endRun(runId: string, body: ApiRunEndRequest): Observable<ApiRunEndResponse> {
    const url = `${this.base}/runs/${runId}/end`;
    if (body.settlementId === undefined) return this.http.post<ApiRunEndResponse>(url, body);
    return this.http.post<unknown>(url, body).pipe(map(readRunSettlement));
  }
}
