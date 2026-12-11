import type { DistrictBounds, DistrictPoint } from './organic-district-geometry';
import type { OrganicDistrictPlan } from './organic-district';
import { districtPolygonBounds, organicPolygonContains, type ConvexDistrictPatch } from './organic-junction-layout';

type WalkNode = OrganicDistrictPlan['walkNodes'][number];
type WalkLink = OrganicDistrictPlan['walkLinks'][number];
interface WalkLayout { readonly nodeId: string; readonly apron: DistrictBounds; readonly walk: readonly ConvexDistrictPatch[] }
interface Portal { readonly index: number; readonly point: DistrictPoint }
const EPS = 1e-7;

function sharedEdge(a: ConvexDistrictPatch, b: ConvexDistrictPatch): DistrictPoint | undefined {
  for (const [i, p] of a.entries()) {
    const q = a[(i + 1) % a.length];
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    if (length < EPS) continue;
    const x = (q.x - p.x) / length, z = (q.z - p.z) / length;
    const side = (r: DistrictPoint): number => x * (r.z - p.z) - z * (r.x - p.x);
    const along = (r: DistrictPoint): number => x * (r.x - p.x) + z * (r.z - p.z);
    for (const [j, r] of b.entries()) {
      const s = b[(j + 1) % b.length];
      if (Math.abs(side(r)) > EPS || Math.abs(side(s)) > EPS) continue;
      const from = Math.max(0, along(s)), to = Math.min(length, along(r));
      if (to - from > EPS) return { x: p.x + x * (from + to) / 2, z: p.z + z * (from + to) / 2 };
    }
  }
  return undefined;
}

function walkPortals(walk: readonly ConvexDistrictPatch[]): readonly (readonly Portal[])[] {
  const bounds = walk.map(districtPolygonBounds);
  const links = walk.map(() => [] as Portal[]);
  for (const [i, a] of walk.entries()) for (let j = i + 1; j < walk.length; j++) {
    const p = bounds[i], q = bounds[j];
    if (p.minX > q.maxX + EPS || q.minX > p.maxX + EPS || p.minZ > q.maxZ + EPS || q.minZ > p.maxZ + EPS) continue;
    const point = sharedEdge(a, walk[j]);
    if (!point) continue;
    links[i].push({ point, index: j });
    links[j].push({ point, index: i });
  }
  return links;
}

function connectedWalk(apron: DistrictBounds, walk: readonly ConvexDistrictPatch[], portals: readonly (readonly Portal[])[],
  from: WalkNode, to: WalkNode): WalkLink {
  const gate = ({ x, z }: DistrictPoint): DistrictPoint => ({
    x: Math.max(apron.minX, Math.min(apron.maxX, x)), z: Math.max(apron.minZ, Math.min(apron.maxZ, z)),
  });
  const a = gate(from), b = gate(to);
  const arrived = new Set(walk.flatMap((patch, i) => organicPolygonContains(patch, b) ? [i] : []));
  const queue = walk.flatMap((patch, i) => organicPolygonContains(patch, a) ? [i] : []);
  const visits = new Map(queue.map(i => [i, null as { index: number; point: DistrictPoint } | null]));
  for (const current of queue) {
    if (arrived.has(current)) {
      const path = [b];
      let step = visits.get(current);
      while (step) { path.push(step.point); step = visits.get(step.index); }
      path.push(a);
      const points = [from, ...path.reverse().map(point => ({ ...point, y: from.y })), to];
      return { id: JSON.stringify([from.id, to.id]), from: from.id, to: to.id, crossingId: null, points };
    }
    for (const { index, point } of portals[current]) {
      if (visits.has(index)) continue;
      visits.set(index, { index: current, point });
      queue.push(index);
    }
  }
  throw new Error('Organic curb return does not connect its pedestrian mouths');
}

export function remapOrganicJunctionWalk(district: OrganicDistrictPlan, layouts: readonly WalkLayout[]) {
  const nodes = new Map(district.walkNodes.map(node => [node.id, node]));
  const allCorners = new Set<string>();
  const superseded = new Set<WalkLink>();
  const replacements: WalkLink[] = [];
  for (const { nodeId, apron, walk } of layouts) {
    const cornerPrefix = `${nodeId}/corner/`;
    const corners = district.walkNodes.filter(node => node.id.startsWith(cornerPrefix)).map(node => node.id);
    for (const id of corners) allCorners.add(id);
    const neighbors = new Map<string, string[]>();
    for (const link of district.walkLinks) {
      if (!link.from.startsWith(cornerPrefix) && !link.to.startsWith(cornerPrefix)) continue;
      superseded.add(link);
      const add = (from: string, to: string): void => {
        const values = neighbors.get(from) ?? [];
        values.push(to);
        neighbors.set(from, values);
      };
      add(link.from, link.to);
      add(link.to, link.from);
    }
    const portals = walkPortals(walk);
    const mouths = [...neighbors.keys()].filter(id => !allCorners.has(id));
    const seen = new Set<string>();
    for (const from of mouths) {
      if (seen.has(from)) continue;
      const component = new Set([from]);
      for (const id of component) for (const other of neighbors.get(id) ?? []) component.add(other);
      const destinations = [...component].filter(id => id !== from && !allCorners.has(id));
      if (destinations.length !== 1) throw new Error('Organic sidewalk sector needs two pedestrian mouths');
      const [to] = destinations;
      seen.add(from);
      seen.add(to);
      replacements.push(connectedWalk(apron, walk, portals, nodes.get(from)!, nodes.get(to)!));
    }
  }
  return { walkNodes: district.walkNodes.filter(node => !allCorners.has(node.id)),
    walkLinks: [...district.walkLinks.filter(link => !superseded.has(link)), ...replacements] };
}
