import assert from 'node:assert/strict';
import {
  DEFAULT_ORGANIC_DISTRICT_RECIPE as defaultRecipe, planOrganicDistrict, sliceOrganicDistrict,
  type OrganicDistrictPlan, type OrganicDistrictRecipe,
} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import { planRegion, regionAtPosition } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/regional-plan';
import { deepFrozen, cellBox, contains, unit, subtract, graphReachable, type Point } from './geometry';
import { reviewRoadGeometry } from './roads';
import { reviewCell, reviewSpatial } from './spatial';

const seedB = '00000000000000000000000000000002';
const recipes: readonly OrganicDistrictRecipe[] = [
  defaultRecipe, {...defaultRecipe, seed:seedB, region:{i:-2,j:1}},
  {...defaultRecipe, width:defaultRecipe.width+17, depth:defaultRecipe.depth+15, junctionHalfWidth:defaultRecipe.junctionHalfWidth+1},
  {...defaultRecipe, topology:'two-way-ring'},
  {...defaultRecipe, seed:seedB, region:{i:-128,j:128}},
];
const expectedReach = [13,13,13,4,13];
const reports = recipes.map((sample,index) => {
  const mutableRecipe = structuredClone(sample);
  const result = planOrganicDistrict(mutableRecipe);
  assert(result.status === 'planned' || result.status === 'control', JSON.stringify({sample,result}));
  deepFrozen(result);
  assert(!Object.isFrozen(mutableRecipe) && !Object.isFrozen(mutableRecipe.region));
  Object.assign(mutableRecipe, {depth:999});
  assert.equal(result.descriptor.recipe.depth, sample.depth);
  assert.equal(result.status, index===3 ? 'control' : 'planned');
  assert.deepEqual(result, planOrganicDistrict(JSON.parse(JSON.stringify(sample))));
  assert.deepEqual(result, planOrganicDistrict(Object.fromEntries(Object.entries(sample).reverse())));
  const coord = result.descriptor.region.coord;
  const region = planRegion(sample.seed, coord);
  assert.equal(region.water, null);
  assert(region.districts.some(part=>part.id===result.descriptor.siteIntent.id));
  assert(Math.abs(coord.i-sample.region.i) <= sample.searchRadius);
  assert(Math.abs(coord.j-sample.region.j) <= sample.searchRadius);
  assert(result.nodes.every(node => !region.nodes.some(part => part.id===node.id)));
  assert(result.reservations.every(({bounds}) => [bounds.minX,bounds.maxX].every(x =>
    [bounds.minZ,bounds.maxZ].every(z => {
      const at = regionAtPosition(x,z);
      return at.i===coord.i && at.j===coord.j;
    }))));
  const bounds = (kinds: string[]) => result.reservations.filter(p => kinds.includes(p.kind)).map(p => p.bounds);
  const road = reviewRoadGeometry(result.nodes, result.roads, result.lanes, result.junctions,
    bounds(['junction','road']), bounds(['sidewalk']), bounds(['crossing']), index < 4);
  assert.equal(road.minimumReach, expectedReach[index]);
  assert.equal(road.maximumReach, expectedReach[index]);
  const spatial = reviewSpatial(result,result.roads,result.lanes,result.junctions,result.nodes);
  const getSlice = (cell: {i:number;j:number}) => sliceOrganicDistrict(result,cell);
  const grid = reviewCell(result.cells,result.reservations,cell=>getSlice(cell).fragments);
  const slices = result.cells.map(getSlice);
  for (const slice of slices) deepFrozen(slice);
  for (const part of result.reservations) {
    const owners = slices.flatMap(slice => slice.fragments).filter(fragment => fragment.owned && fragment.reservationId === part.id);
    assert.equal(owners.length, 1);
  }
  const assertEntityCoverage = (ids: string[], entities: readonly {id:string}[]) => {
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(new Set(ids),new Set(entities.map(node=>node.id)));
  };
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedRoadIds),result.roads);
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedJunctionIds),result.nodes);
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedLaneIds),result.lanes);
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedWalkNodeIds),result.walkNodes);
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedWalkLinkIds),result.walkLinks);
  assertEntityCoverage(slices.flatMap(cell=>cell.ownedAnchorIds),result.anchors);
  assert.deepEqual(new Set(result.anchors.map(anchor=>anchor.role)),new Set(['home','workshop','bank','police','recovery']));
  const routeLinks = new Map<string,string[]>(result.lanes.map(lane=>[lane.id,[]]));
  for (const junction of result.junctions) for (const movement of junction.movements) {
    routeLinks.get(movement.fromLaneId)!.push(movement.toLaneId);
  }
  const recovery = result.anchors.find(anchor=>anchor.role==='recovery')!;
  for (const anchor of result.anchors) {
    const lane = result.lanes.find(lane=>lane.id===anchor.laneId)!;
    const walk = result.walkNodes.find(node=>node.id===anchor.walkNodeId)!;
    const roadArea = result.reservations.find(p=>p.kind==='road' && p.sourceId===lane.roadId)!;
    assert(contains(roadArea.bounds,anchor.point));
    assert(bounds(['sidewalk']).some(box=>contains(box,walk)));
    assert(!bounds(['crossing','stop-line']).some(box=>contains(box,anchor.point)));
    assert(contains(cellBox(anchor.owner.i,anchor.owner.j),anchor.point));
    assert.deepEqual(anchor.tangent, unit(subtract(lane.to,lane.from)));
    if (anchor.role==='recovery') assert.equal(anchor.regionalIntentId,null);
    else assert(region.landmarks.some(intent=>intent.kind===anchor.role && intent.id===anchor.regionalIntentId));
    if (result.status==='planned') {
      assert(graphReachable(anchor.laneId,routeLinks).has(recovery.laneId));
      assert(graphReachable(recovery.laneId,routeLinks).has(anchor.laneId));
    }
  }
  return {
    input:{seed:sample.seed, region:sample.region, width:sample.width, depth:sample.depth,
      junctionHalfWidth:sample.junctionHalfWidth, topology:sample.topology},
    status:result.status, center:result.descriptor.center, linkDirection:result.descriptor.linkDirection,
    ...road,...spatial,...grid,
  };
});
assert.notDeepEqual(reports[0].center,reports[1].center);
assert.deepEqual(new Set(reports.slice(0,2).map(item=>item.linkDirection)), new Set([1,-1]));
const baseline = planOrganicDistrict(defaultRecipe) as OrganicDistrictPlan;
const changed = planOrganicDistrict(recipes[2]) as OrganicDistrictPlan;
assert.notEqual(baseline.descriptor.id,changed.descriptor.id);
assert.notDeepEqual(baseline.roads.map(road=>road.length),changed.roads.map(road=>road.length));
const rejected = [
  {verdict:planOrganicDistrict({...defaultRecipe, topology:'one-way-perimeter'}), status:'no-fit', reason:'lane-connectivity'},
  {verdict:planOrganicDistrict({...defaultRecipe, junctionHalfWidth:11}), status:'no-fit', reason:'turn-clearance'},
  {verdict:planOrganicDistrict({...defaultRecipe, width:126}), status:'no-fit', reason:'reservations'},
  {verdict:planOrganicDistrict({...defaultRecipe, width:NaN}), status:'malformed'},
  {verdict:planOrganicDistrict({...defaultRecipe, version:'organic-district-v99'}), status:'unsupported'},
  {verdict:planOrganicDistrict({...defaultRecipe, topology:'diagonal'}), status:'unsupported'},
  {verdict:planOrganicDistrict({...defaultRecipe, region:{i:1,j:130}}), status:'malformed'},
  {verdict:planOrganicDistrict({...defaultRecipe, region:{i:1,j:0,extra:true}}), status:'malformed'},
  {verdict:planOrganicDistrict({...defaultRecipe, seed:'F'.repeat(32)}), status:'malformed'},
  {verdict:planOrganicDistrict(Object.defineProperty({...defaultRecipe},'width',{get(){throw new Error('invalid getter executed');}})), status:'malformed'},
];
for (const candidate of rejected) {
  assert.equal(candidate.verdict.status,candidate.status);
  if (candidate.reason !== undefined) assert('reason' in candidate.verdict && candidate.verdict.reason===candidate.reason);
  deepFrozen(candidate.verdict);
}
const dryFailure = Array.from({length:5},(_,i)=>({i:0,j:i})).find(coord=>planRegion(defaultRecipe.seed,coord).water)!;
assert.deepEqual(planOrganicDistrict({...defaultRecipe,region:dryFailure,searchRadius:0}),{ status:'no-fit', reason:'dry-space'});
const aroundWater = planOrganicDistrict({...defaultRecipe,region:dryFailure,searchRadius:1});
assert(aroundWater.status==='planned' && aroundWater.descriptor.region.coord.j!==dryFailure.j);
assert.equal(sliceOrganicDistrict(baseline,{i:0,j:-10000}).fragments.length, 0);
assert.throws(()=>sliceOrganicDistrict(baseline,{i:0.5,j:0}), RangeError);
assert.throws(()=>sliceOrganicDistrict(baseline,{i:Infinity,j:0}), RangeError);
assert.throws(()=>sliceOrganicDistrict(baseline,{i:Number.MAX_SAFE_INTEGER,j:0}), RangeError);
console.log(JSON.stringify({reports, malformedAndNoFitControls:rejected.length+1, aroundWater:aroundWater.descriptor.region.coord},null,2));
