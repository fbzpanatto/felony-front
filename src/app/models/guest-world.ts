const DEFAULT_ON_FLAGS = ['massing', 'relief', 'houses', 'squares', 'shophouse', 'masp2', 'greenery', 'solids', 'light'] as const;

export function guestPilotRequested(dev: boolean, search: string): boolean {
  return dev && new URLSearchParams(search).get('organicPilot') === '1';
}

export function defaultGuestRecipeSettings(storage: Pick<Storage, 'getItem'>): boolean {
  return DEFAULT_ON_FLAGS.every(flag => storage.getItem(flag) !== '0') && !storage.getItem('heartDebug');
}

export const PILOT_SCHEMA = Object.freeze({
  generator: 'guest-chunks-v1',
  hash: 'fnv1a32-le-v1',
  roads: 'legacy-cells-v1',
  cellMetres: 80,
  manifest: 'procedural-v1:fe5911eede7b99cb09d4c5a39f21b0a6ae3a9db8e21547de74bdd8abd65df0b6',
  settings: 'legacy-80m-v1:1634ed6f9d8471f86f9ac866e691c1bda614299a71eb654674fcfef5feb2b4b7',
} as const);

export interface GuestWorldRun {
  readonly descriptor: typeof PILOT_SCHEMA & { readonly worldSeed: string };
  readonly runId: string;
  readonly epoch: number;
}

function randomHex128(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

export function guestWorldForStart(eligible: boolean, search: string, epoch: number): GuestWorldRun | null {
  if (!guestPilotRequested(eligible, search)) return null;
  const options = new URLSearchParams(search);
  const worldSeed = options.get('worldSeed') ?? randomHex128();
  if (!/^[0-9a-f]{32}$/.test(worldSeed)) throw new Error('worldSeed deve conter 32 dígitos hexadecimais minúsculos.');
  return Object.freeze({
    descriptor: Object.freeze({ ...PILOT_SCHEMA, worldSeed }),
    runId: randomHex128(),
    epoch,
  });
}

export function chunkRecipeSeed(world: GuestWorldRun | null, cx: number, cz: number): number {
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
