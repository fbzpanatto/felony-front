import { createHash } from 'node:crypto';
import { districtCellBounds, districtCellsFor, dot, type DistrictPoint } from '../../../src/app/models/organic-district-geometry';
import { planOrganicDistrictParcels } from '../../../src/app/models/organic-district-parcels';
import { buildOrganicDistrictPhysicalSurface, sliceOrganicSurfaces } from '../../../src/app/models/organic-district-surfaces';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../../src/app/models/organic-district';
import { districtPolygonArea, type ConvexDistrictPatch } from '../../../src/app/models/organic-junction-layout';
import { measureOrganicDistrictNative } from '../../../src/app/services/city/organic-district-native';

const subtract = (a: DistrictPoint, b: DistrictPoint) => ({ x: a.x - b.x, z: a.z - b.z });
const at = (p: DistrictPoint, d: DistrictPoint, t: number) => ({ x: p.x + d.x * t, z: p.z + d.z * t });
const cross = (a: DistrictPoint, b: DistrictPoint) => a.x * b.z - a.z * b.x;

function intervals(patches: readonly ConvexDistrictPatch[], origin: DistrictPoint, direction: DistrictPoint) {
  const cuts: [number, number][] = [];
  for (const patch of patches) {
    let lo = -Infinity, hi = Infinity;
    for (const [i, a] of patch.entries()) {
      const edge = subtract(patch[(i + 1) % patch.length], a);
      const side = cross(edge, subtract(origin, a)), slope = cross(edge, direction);
      if (Math.abs(slope) < 1e-11) {
        if (side < -1e-9) hi = -Infinity;
      } else if (slope > 0) lo = Math.max(lo, -side / slope);
      else hi = Math.min(hi, -side / slope);
    }
    if (hi - lo > 1e-9) cuts.push([lo, hi]);
  }
  const merged: [number, number][] = [];
  for (const cut of cuts.sort((a, b) => a[0] - b[0])) {
    const previous = merged.at(-1);
    if (previous && cut[0] <= previous[1] + 1e-7) previous[1] = Math.max(previous[1], cut[1]);
    else merged.push(cut);
  }
  return merged;
}

const recipes = [DEFAULT_ORGANIC_DISTRICT_RECIPE, { ...DEFAULT_ORGANIC_DISTRICT_RECIPE,
  seed: '0123456789abcdef0123456789abcdef', region: { i: -2, j: 1 } }];

console.log(JSON.stringify(recipes.map(recipe => {
  const district = planOrganicDistrict(recipe);
  if (district.status !== 'planned') throw Error('Road fixture did not fit');
  const parcels = planOrganicDistrictParcels(district, measureOrganicDistrictNative);
  if (parcels.status !== 'planned') throw Error('Parcel fixture did not fit');
  const physical = buildOrganicDistrictPhysicalSurface(district, parcels);
  const curves = physical.layouts.filter(layout => layout.classify === 'elbow').map(layout => {
    const node = district.nodes.find(n => n.id === layout.nodeId)!;
    const arms = district.roads.flatMap(r => r.start.id === node.id ? [r.tangent] : r.end.id === node.id
      ? [{ x: -r.tangent.x, z: -r.tangent.z }] : []);
    const local = (p: DistrictPoint) => ({ x: dot(subtract(p, node), arms[0]), z: dot(subtract(p, node), arms[1]) });
    const normalize = (patches: readonly ConvexDistrictPatch[]) => patches.map(patch => {
      const points = patch.map(local);
      return districtPolygonArea(points) > 0 ? points : points.reverse();
    });
    const movements = district.junctions.find(j => j.nodeId === node.id)!.movements;
    const arcs = movements.flatMap(m => m.path.filter(p => p.kind === 'arc'));
    const radius = arcs[0].radius;
    const road = normalize(layout.pavement), walk = normalize(layout.walk);
    const cells = districtCellsFor(layout.apron);
    const clipped = cells.flatMap(cell => sliceOrganicSurfaces(physical, districtCellBounds(cell)));
    const clippedPatches = (kind: 'junction' | 'sidewalk') => normalize(
      clipped.flatMap(s => s.id === layout.id && s.kind === kind && s.points ? [s.points] : []));
    const clippedRoad = clippedPatches('junction'), clippedWalk = clippedPatches('sidewalk');
    const reach = recipe.junctionHalfWidth;
    const approach = Array.from({ length: 441 }, (_, i) => {
      const s = radius + (reach - radius) * (1 - i / 440);
      return { p: { x: s, z: 0 }, d: { x: 0, z: 1 } };
    });
    const bend = Array.from({ length: 361 }, (_, i) => {
      const angle = Math.PI * i / 720;
      const d = { x: Math.sin(angle), z: Math.cos(angle) };
      return { p: at({ x: radius, z: radius }, d, -radius), d };
    });
    const sections = [...approach.slice(0, -1), ...bend, ...approach.slice(0, -1).reverse()
      .map(({ p, d }) => ({ p: { x: p.z, z: p.x }, d: { x: d.z, z: d.x } }))];
    let seamError = 0, discontinuities = 0;
    const trace = sections.map(({ p, d }) => {
      const whole = [intervals(road, p, d), intervals(walk, p, d)];
      const parts = [intervals(clippedRoad, p, d), intervals(clippedWalk, p, d)];
      for (const [i, intervals] of whole.entries()) {
        if (intervals.length !== parts[i].length) discontinuities++;
        else for (const [k, pair] of intervals.entries()) {
          for (const [l, limit] of pair.entries()) seamError = Math.max(seamError, Math.abs(limit - parts[i][k][l]));
        }
      }
      const r = whole[0].find(([lo, hi]) => lo <= 0 && hi >= 0);
      if (!r || !whole[1].length) throw new Error('Missing road or walk section');
      const w = whole[1];
      return { p, d, r, w: [w[0][0], w.at(-1)![1]] };
    });
    const normalOffset = trace.slice(1, -1).map(({ d, p, r }, i) => r.map((side, edge) => {
      const prev = at(trace[i].p, trace[i].d, trace[i].r[edge]);
      const next = at(trace[i + 2].p, trace[i + 2].d, trace[i + 2].r[edge]);
      const tangent = subtract(next, prev), length = Math.hypot(tangent.x, tangent.z);
      const direction = { x: -tangent.z / length, z: tangent.x / length };
      const normal = dot(direction, d) * (edge === 0 ? -1 : 1) > 0 ? direction : at({ x: 0, z: 0 }, direction, -1);
      return intervals(walk, at(p, d, side), normal).find(([lo, hi]) => lo < 0.1 && hi > 0)?.[1] ?? null;
    }));
    return { corner: node.id.at(-1), location: [node.x, node.z], radius, cells, seamError, discontinuities,
      triangles: [layout.pavement, layout.walk].map(parts => parts.reduce((sum, p) => sum + p.length - 2, 0)),
      trace, normalOffset };
  });
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  return { seed: recipe.seed, region: recipe.region, physicalVersion: physical.descriptor.version, curves,
    preserved: {
      roads: digest([district.roads, district.lanes, district.junctions, district.anchors]),
      parcels: digest(parcels),
      tees: digest(physical.layouts.filter(layout => layout.classify === 'tee')),
    } };

})));
