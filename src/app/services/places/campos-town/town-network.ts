import type { TownPack, TownSpan } from './town-pack';
import type { TownGrade } from './town-grade';
import type { TownOrigin, TownWorld } from './town-world';
import { CAMPOS_SERVICES } from './town-services';

/** What the town lane builders read from a place: Campos keeps its single ground pack, São Paulo joins its structure levels. */
export interface TownNetwork {
  readonly origin: TownOrigin;
  readonly prefix: string;
  readonly streets: ReadonlyMap<number, readonly TownSpan[]>;
  readonly anchors: ReadonlyMap<number, { x: number; y: number; z: number }>;
  /** Pack nodes where the place meets a highway: lanes run to them untrimmed. */
  readonly portals: ReadonlySet<number>;
  /** Service spots in world metres that a lane must not be trimmed past. */
  readonly services: readonly { readonly x: number; readonly z: number }[];
  /** Signed distance to the nearest pavement edge of any level, in local metres. */
  clearance(x: number, z: number): number;
  /** Ground grade, or null when lanes keep the deck heights of their own spans. */
  readonly grade: TownGrade | null;
}

export function townNetwork(world: TownWorld, portals: ReadonlySet<number> = new Set([0])): TownNetwork {
  const { pack, levels } = world;
  if (pack.campos) {
    return { origin: world.origin, prefix: 'campos|', streets: pack.connections, anchors: pack.anchors, portals, services: CAMPOS_SERVICES,
      clearance: (x, z) => pack.clearance(x, z), grade: world.grade };
  }
  const packs: readonly TownPack[] = [pack, ...levels];
  const streets = new Map<number, TownSpan[]>(), anchors = new Map<number, { x: number; y: number; z: number }>();
  for (const layer of packs) {
    for (const [node, spans] of layer.connections) (streets.get(node) ?? streets.set(node, []).get(node)!).push(...spans);
    for (const [node, anchor] of layer.anchors) if (!anchors.has(node)) anchors.set(node, anchor);
  }
  return { origin: world.origin, prefix: pack.manifest.place + '|', streets, anchors, portals, services: [],
    clearance: (x, z) => {
      let edge: number | undefined;
      for (const layer of packs) edge = layer.clearance(x, z, edge);
      return edge!;
    }, grade: null };
}
