import { type RunWorld, RUN_WORLD_SCHEMA_V1 } from './run-world';

const DEFAULT_ON_FLAGS = ['massing', 'relief', 'houses', 'squares', 'shophouse', 'masp2', 'greenery', 'solids', 'light'] as const;

export function guestPilotRequested(dev: boolean, search: string): boolean {
  return dev && new URLSearchParams(search).get('organicPilot') === '1';
}

export function defaultGuestRecipeSettings(storage: Pick<Storage, 'getItem'>): boolean {
  return DEFAULT_ON_FLAGS.every(flag => storage.getItem(flag) !== '0') && !storage.getItem('heartDebug');
}

function randomHex128(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

export function guestWorldForStart(eligible: boolean, search: string, epoch: number): RunWorld | null {
  if (!guestPilotRequested(eligible, search)) return null;
  const options = new URLSearchParams(search);
  const worldSeed = options.get('worldSeed') ?? randomHex128();
  if (!/^[0-9a-f]{32}$/.test(worldSeed)) throw new Error('worldSeed deve conter 32 dígitos hexadecimais minúsculos.');
  return Object.freeze({
    descriptor: Object.freeze({ ...RUN_WORLD_SCHEMA_V1, worldSeed }),
    runId: randomHex128(),
    epoch,
  });
}

export function chunkRecipeSeed(world: RunWorld | null, cx: number, cz: number): number {
  if (!world) return (cx * 73856093) ^ (cz * 19349663);
  if ((cx | 0) !== cx || (cz | 0) !== cz) throw new RangeError('Chunk fora do intervalo int32.');
  // v1 wire order: chunk-recipe domain byte, 16 seed bytes, signed X and Z in little-endian order.
  let hash = Math.imul(0x811c9dc5 ^ 1, 0x01000193);
  const seed = world.descriptor.worldSeed;
  for (let offset = 0; offset < seed.length; offset += 2) {
    hash = Math.imul(hash ^ parseInt(seed.slice(offset, offset + 2), 16), 0x01000193);
  }
  for (const coord of [cx, cz]) {
    for (let shift = 0; shift < 32; shift += 8) {
      hash = Math.imul(hash ^ ((coord >>> shift) & 255), 0x01000193);
    }
  }
  return hash >>> 0;
}
