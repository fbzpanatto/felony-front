import type { StreetCity } from '../../models/organic-street-city';
import { streetEdgeFrame } from '../../models/organic-street-geometry';
import { streetHalfWidthsCm } from '../../models/organic-street-network';
import { sampleOrganicDistrictSurface, type OrganicDistrictPhysicalSurface } from '../../models/organic-district-surfaces';
import { Sidewalks, WalkTile, type WalkPoint } from './sidewalks';

export function streetSidewalks(city: StreetCity, ground: Pick<OrganicDistrictPhysicalSurface, 'extent' | 'cellSurfaces'>): Sidewalks {
  const paths = new Sidewalks(), tile = new WalkTile();
  const nodes = new Map(city.network.nodes.map(node => [node.id, node]));
  const trim = new Map(city.geometry.junctions.flatMap(j => j.mouths.map(m => [m.edgeId + m.end, m.trimCm] as const)));
  for (const edge of city.network.edges) {
    if (edge.role === 'flyover' || edge.role === 'roundabout') continue;
    const { b, c } = streetHalfWidthsCm(edge.class);
    const frame = streetEdgeFrame(nodes.get(edge.from)!, nodes.get(edge.to)!, edge.sagittaCm);
    const start = (trim.get(edge.id + 'from') ?? 0) + 180;
    const end = frame.lengthCm - (trim.get(edge.id + 'to') ?? 0) - 180;
    for (const side of [-1, 1]) {
      let points: WalkPoint[] = [];
      for (let s = start; s < end; s += 150) {
        const at = frame.at(s, side * (b + c) / 2);
        const x = at.x / 100, z = at.z / 100;
        const surface = sampleOrganicDistrictSurface(ground, x, z);
        if (surface?.kind === 'sidewalk') {
          points.push({ x, y: surface.y, z });
        } else if (points.length) {
          tile.add(points);
          points = [];
        }
      }
      tile.add(points);
    }
  }
  for (const p of city.parcels.placements) {
    if (p.zone !== 'commercial' && p.zone !== 'downtown' && p.use !== 'retail') continue;
    tile.shops.push({ x: (p.xCm + Math.sin(p.yaw) * p.halfDepthCm) / 100, z: (p.zCm + Math.cos(p.yaw) * p.halfDepthCm) / 100 });
  }
  paths.add(tile);
  return paths;
}
