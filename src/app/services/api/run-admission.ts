import { type RunWorld, RUN_WORLD_SCHEMA_V1 } from '../../models/run-world';
import type { ApiFrontier, ApiRunEndResponse } from './api.types';

export interface ApiRunAdmissionIntent {
  readonly requestId: string;
  readonly expectedGeneration: number;
  readonly worldRecipe: typeof RUN_WORLD_SCHEMA_V1.generator;
  readonly mode?: 'normal' | 'no-police' | 'survival' | 'desert';
  readonly vehicleInstanceId?: string;
}

export interface ApiRunAdmissionResponse {
  readonly runId: string;
  readonly generation: number;
  readonly state: 'active';
  readonly worldSchema: 'legacy';
  readonly originChunk: { readonly x: number; readonly y: number };
  readonly worldDescriptor: RunWorld['descriptor'];
}

export class RunAdmissionError extends Error {
  constructor(readonly code: 'invalid-generation' | 'invalid-response' | 'inactive') {
    super(`Run admission: ${code}`);
  }
}

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const WORLD_SEED = /^[0-9a-f]{32}$/;
const PINNED_FIELDS = Object.entries(RUN_WORLD_SCHEMA_V1);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOriginCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= -1000 && value <= 1000;
}

export function readRunAdmission(body: unknown, generation: number): ApiRunAdmissionResponse {
  if (!isRecord(body)) throw new RunAdmissionError('invalid-response');
  const { runId, state, worldSchema, originChunk, worldDescriptor } = body;
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || body['generation'] !== generation ||
      worldSchema !== 'legacy' || !isRecord(originChunk) ||
      !isOriginCoordinate(originChunk['x']) || !isOriginCoordinate(originChunk['y']) ||
      !isRecord(worldDescriptor) || Object.keys(worldDescriptor).length !== PINNED_FIELDS.length + 1 ||
      PINNED_FIELDS.some(([key, value]) => worldDescriptor[key] !== value)) {
    throw new RunAdmissionError('invalid-response');
  }
  const worldSeed = worldDescriptor['worldSeed'];
  if (typeof worldSeed !== 'string' || !WORLD_SEED.test(worldSeed)) throw new RunAdmissionError('invalid-response');
  if (state === 'ended' || state === 'arrested') throw new RunAdmissionError('inactive');
  if (state !== 'active') throw new RunAdmissionError('invalid-response');

  return {
    runId, generation, state, worldSchema,
    originChunk: { x: originChunk['x'], y: originChunk['y'] },
    worldDescriptor: Object.freeze({ ...RUN_WORLD_SCHEMA_V1, worldSeed }),
  };
}

function isNonnegativeAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function readRunSettlement(body: unknown): ApiRunEndResponse {
  if (isRecord(body)) {
    const { state, bail, forfeited, wallet } = body;
    if ((state === 'ended' || state === 'arrested') && isNonnegativeAmount(bail) && isNonnegativeAmount(forfeited)
        && isRecord(wallet) && isNonnegativeAmount(wallet['cash']) && isNonnegativeAmount(wallet['banked'])) {
      const frontier = body['frontier'];
      if (frontier != null && !isFrontier(frontier)) throw new Error('Saldo de fronteira inválido.');
      return { ...(frontier && { frontier }), state, bail, forfeited, wallet: { cash: wallet['cash'], banked: wallet['banked'] } };
    }
  }
  throw new Error('Recibo de encerramento inválido.');
}

function isFrontier(value: unknown): value is ApiFrontier {
  if (!isRecord(value) || typeof value['creditedVehicleId'] !== 'string') return false;
  const valid = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  return ['pfEarned', 'totalEarnedPF', 'maxDistanceIndex', 'frontierPoints'].every(key => valid(value[key]))
    && Array.isArray(value['paidKms']) && value['paidKms'].every(valid);
}
