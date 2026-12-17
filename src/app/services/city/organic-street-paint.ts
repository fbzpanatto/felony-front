import type { StreetCity } from '../../models/organic-street-city';
import { districtCellsFor, intersects, type DistrictBounds } from '../../models/organic-district-geometry';
import { districtPolygonBounds } from '../../models/organic-junction-layout';
import { streetEdgeFrame } from '../../models/organic-street-geometry';
import { ROAD_MARKINGS } from '../../models/road-markings';
import { roadCrossSection } from '../../models/road-profile';
import { clipPaint, type Paint } from './organic-district-surfaces';
import { STRIPE_SPAN } from '../graphics/pilot-art';
import { PILOT_G } from './pilot-flora';

const YELLOW_GAP_CM = 16 * PILOT_G;
const YELLOW_WIDTH_CM = 10.4 * PILOT_G;
const DASH_WIDTH_CM = 11 * PILOT_G;
const DASH_LENGTH_CM = 218 * PILOT_G;
const DASH_PERIOD_CM = 590 * PILOT_G;
const JUNCTION_INSET_CM = 50;
const CURVE_STEP_CM = 200;

export function* streetPaintByCell({ network, geometry }: Pick<StreetCity, 'network' | 'geometry'>,
  frame: DistrictBounds): Generator<void, ReadonlyMap<string, readonly Paint[]>, void> {
  const cells = new Map<string, Paint[]>();
  const nodes = new Map(network.nodes.map(node => [node.id, node]));
  const strips = new Set(geometry.surfaces.filter(surface => surface.kind === 'carriageway').map(surface => surface.ownerId));
  const mouths = new Map(geometry.junctions.flatMap(junction => junction.mouths.map(mouth =>
    [`${mouth.edgeId}:${mouth.end}`, mouth.trimCm] as const)));
  for (const edge of network.edges) {
    yield;
    if (edge.oneWay || !strips.has(edge.id)) continue;
    const from = nodes.get(edge.from)!, to = nodes.get(edge.to)!;
    const markings = ROAD_MARKINGS[edge.profile];
    const cross = roadCrossSection(edge.profile);
    const curve = streetEdgeFrame(from, to, edge.sagittaCm);
    const inset = (end: 'from' | 'to'): number => {
      const trim = mouths.get(`${edge.id}:${end}`);
      if (trim !== undefined) return trim + JUNCTION_INSET_CM;
      const node = end === 'from' ? from : to;
      if (node.kind === 'portal') return -cross.carriagewayWidth * 100;
      return node.kind === 'dead-end' ? JUNCTION_INSET_CM : 0;
    };
    const start = inset('from'), end = curve.lengthCm - inset('to');
    if (end <= start) continue;
    const draw = (material: string, right: number, width: number, lo: number, hi: number): void => {
      const segments = edge.sagittaCm === 0 ? 1 : Math.ceil((hi - lo) / CURVE_STEP_CM);
      const at = (along: number, lateral: number) => {
        const { x, z } = curve.at(along, right + lateral * width * STRIPE_SPAN / 2);
        return { x: x / 100, z: z / 100 };
      };
      for (let i = 0; i < segments; i++) {
        const a = lo + (hi - lo) * i / segments, b = lo + (hi - lo) * (i + 1) / segments;
        const quad = [at(a, -1), at(b, -1), at(b, 1), at(a, 1)] as const;
        const bounds = districtPolygonBounds(quad);
        if (!intersects(bounds, frame)) continue;
        const points = bounds.minX < frame.minX || bounds.maxX > frame.maxX || bounds.minZ < frame.minZ || bounds.maxZ > frame.maxZ
          ? clipPaint(quad, frame) : quad;
        if (points.length < 3) continue;
        for (const { i, j } of districtCellsFor(districtPolygonBounds(points))) {
          const key = `${i},${j}`;
          const list = cells.get(key) ?? [];
          list.push({ material, points, stripe: quad });
          cells.set(key, list);
        }
      }
    };
    if (markings.center === 'solid') draw('pilotPaintYellow', 0, YELLOW_WIDTH_CM, start, end);
    if (markings.center === 'legacy') {
      for (const right of [-YELLOW_GAP_CM, YELLOW_GAP_CM]) draw('pilotPaintYellow', right, YELLOW_WIDTH_CM, start, end);
    }
    if (markings.laneDividers === 'none') continue;
    for (const [i, lane] of cross.lanes.entries()) {
      const next = cross.lanes[i + 1];
      if (!next || next.direction !== lane.direction) continue;
      yield;
      const right = (lane.offset + next.offset) * 50;
      const halfDash = DASH_LENGTH_CM / 2;
      const middle = (start + end) / 2;
      const count = Math.floor((end - middle - halfDash) / DASH_PERIOD_CM);
      for (let dash = -count; dash <= count; dash++) {
        const center = middle + dash * DASH_PERIOD_CM;
        draw('pilotPaintLane', right, DASH_WIDTH_CM, center - halfDash, center + halfDash);
      }
    }
  }
  return cells;
}
