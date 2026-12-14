export const RUN_WORLD_SCHEMA_V1 = Object.freeze({
  generator: 'guest-chunks-v1',
  hash: 'fnv1a32-le-v1',
  roads: 'legacy-cells-v1',
  cellMetres: 80,
  manifest: 'procedural-v1:fe5911eede7b99cb09d4c5a39f21b0a6ae3a9db8e21547de74bdd8abd65df0b6',
  settings: 'legacy-80m-v1:1634ed6f9d8471f86f9ac866e691c1bda614299a71eb654674fcfef5feb2b4b7',
} as const);

export interface RunWorld {
  readonly descriptor: typeof RUN_WORLD_SCHEMA_V1 & { readonly worldSeed: string };
  readonly runId: string;
  readonly epoch: number;
}
