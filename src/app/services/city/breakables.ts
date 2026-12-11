import * as THREE from 'three';

export interface BreakPart { mesh: THREE.BatchedMesh; id: number; geo: THREE.BufferGeometry; night: boolean }

type BreakableSlot = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export const GROUND_PROP_SLOT = {
  lampPositiveZ: [0, 1],
  lampNegativeZ: [2, 3],
  lampPositiveX: [4, 5],
  lampNegativeX: [6, 7],
  busShelter: 8,
  busSign: 9,
  signalApproach: [10, 11, 12, 13],
} as const satisfies Record<string, BreakableSlot | readonly BreakableSlot[]>;

export interface BreakableId {
  readonly i: number;
  readonly j: number;
  readonly level: number;
  readonly slot: BreakableSlot;
}

export interface BreakableRef {
  readonly x: number;
  readonly z: number;
  readonly entity?: BreakableId;
}

/** Prop derrubável de um chunk (coordenadas locais do chunk). */
export interface Breakable extends BreakableRef { ry: number; parts: BreakPart[] }

const legacyDestroyed = new Set<string>();
let destroyed = legacyDestroyed;
let seededDestroyed: Map<number, Map<number, Map<number, number>>> | null = null;

export function selectBreakableRun(seeded: boolean): void {
  destroyed = seeded ? new Set<string>() : legacyDestroyed;
  seededDestroyed = seeded ? new Map() : null;
}
const keyOf = (x: number, z: number): string => `${Math.round(x * 4)},${Math.round(z * 4)}`;

function entityDestroyed(i: number, j: number, level: number, slot: BreakableSlot): boolean {
  return ((seededDestroyed?.get(level)?.get(i)?.get(j) ?? 0) & (1 << slot)) !== 0;
}

function markEntityDestroyed(i: number, j: number, level: number, slot: BreakableSlot): void {
  if (!seededDestroyed) return;
  let owners = seededDestroyed.get(level);
  if (!owners) seededDestroyed.set(level, owners = new Map());
  let chunks = owners.get(i);
  if (!chunks) owners.set(i, chunks = new Map());
  chunks.set(j, (chunks.get(j) ?? 0) | (1 << slot));
}

/** Posição de mundo: o chunk reconstruído não traz de volta o que já caiu. */
export function isDestroyed(x: number, z: number, entity?: BreakableId): boolean {
  if (!seededDestroyed || !entity) return destroyed.has(keyOf(x, z));
  return entityDestroyed(entity.i, entity.j, entity.level, entity.slot);
}

export function markDestroyed(x: number, z: number, entity?: BreakableId): void {
  if (!seededDestroyed || !entity) {
    destroyed.add(keyOf(x, z));
    return;
  }
  markEntityDestroyed(entity.i, entity.j, entity.level, entity.slot);
}

export function isSignalDestroyed(i: number, j: number, approach: number, x: number, z: number): boolean {
  if (!seededDestroyed) return isDestroyed(x, z);
  const slot = GROUND_PROP_SLOT.signalApproach[approach];
  return slot !== undefined && entityDestroyed(i, j, 0, slot);
}

export function markSignalDestroyed(i: number, j: number, approach: number, x: number, z: number): void {
  if (!seededDestroyed) {
    markDestroyed(x, z);
    return;
  }
  const slot = GROUND_PROP_SLOT.signalApproach[approach];
  if (slot !== undefined) markEntityDestroyed(i, j, 0, slot);
}

/** Assento de pedestre em coordenadas de mundo; `occupant` é o índice do pedestre (checado por quem lê). */
export interface Seat {
  x: number; z: number; yaw: number; h: number; ax: number; az: number;
  brk: BreakableRef | null; occupant: number;
}

export const seatAlive = (s: Seat): boolean => s.brk === null || !isDestroyed(s.brk.x, s.brk.z, s.brk.entity);
