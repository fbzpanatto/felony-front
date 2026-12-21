import { Vector2, type BufferGeometry, type Group } from 'three';
import { pacer } from '../city/street-pacer';
import type { Lot } from '../places/campos-town/town-lots';
import type { TownWorld } from '../places/campos-town/town-world';
import type { TownBarriers } from '../places/campos-town/town-walls';
import type { TownDeck } from '../places/campos-town/town-deck';
import { Sidewalks, WalkTile, type WalkPoint } from './sidewalks';

const shops = new Set<Lot['type']>(['loja-com-arcadas', 'loja-com-apartamentos', 'chocolateria',
  'comercial-capivari', 'hotel-urbano', 'mercado-de-bairro', 'edificio-comercial', 'oficina-urbana']);

interface Node extends WalkPoint { links: Node[] }

export function* townSidewalks(paths: Sidewalks, group: Group, geometry: BufferGeometry | undefined,
    world: TownWorld, deck: TownDeck, walls: TownBarriers, lots: readonly Lot[] = []): Generator<void, void> {
  if (!geometry) return;
  const uv = geometry.getAttribute('uv'), pos = geometry.getAttribute('position');
  if (!uv) return;
  const tile = new WalkTile(), origin = world.origin, pause = pacer();
  for (const lot of lots) {
    if (shops.has(lot.type)) tile.shops.push({ x: origin.x + lot.x + lot.fx * lot.size * .35,
      z: origin.z + lot.z + lot.fz * lot.size * .35 });
  }

  const normal = new Vector2();
  const safe = (x: number, z: number) => world.pack.clearance(x, z, 3, true) > .95
    && !walls.push(x, z, .43, normal) && !Number.isFinite(deck.pavementY(x, z));
  const nodes = new Map<number, Node>();
  function node(i: number): Node | undefined {
    const dx = pos.getX(i + 1) - pos.getX(i), dz = pos.getZ(i + 1) - pos.getZ(i);
    if (dx * dx + dz * dz < .74 ** 2) return;
    const x = pos.getX(i) + dx * .5, z = pos.getZ(i) + dz * .5;
    const id = Math.round(x * 100) * 1e7 + Math.round(z * 100);
    const found = nodes.get(id);
    if (found) return found;
    if (!safe(x, z)) return;
    const point = { x, z, y: (pos.getY(i) + pos.getY(i + 1)) * .5, links: [] };
    nodes.set(id, point);
    return point;
  }

  // Road mesh emits the kerb (UV 5..6) immediately before the walk (7..8), including lowered entrances.
  for (let i = 4; i + 3 < uv.count; i += 2) {
    if (!(i % 2048) && pause()) yield;
    if (uv.getY(i) !== 7 || uv.getY(i - 4) !== 5 || uv.getY(i + 3) !== 8) continue;
    const a = node(i), b = node(i + 2);
    if (!a || !b || a === b) continue;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length > 2.6 || Math.abs(b.y - a.y) > .28 * length || a.links.includes(b)) continue;
    if (!safe((a.x + b.x) * .5, (a.z + b.z) * .5)) continue;
    a.links.push(b);
    b.links.push(a);
  }

  const trace = (start: Node) => {
    const points: WalkPoint[] = [];
    let a = start;
    while (true) {
      points.push({ x: origin.x + a.x, y: origin.y + a.y, z: origin.z + a.z });
      if (a.links.length !== 1) break;
      const b = a.links.pop()!;
      const end = b.links.length !== 2;
      b.links.splice(b.links.indexOf(a), 1);
      a = b;
      if (end) {
        points.push({ x: origin.x + a.x, y: origin.y + a.y, z: origin.z + a.z });
        break;
      }
    }
    tile.add(points);
  };
  for (const point of nodes.values()) {
    if (point.links.length === 1) trace(point);
    if (pause()) yield;
  }
  paths.mount(group, tile);
}
