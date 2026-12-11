import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../../src/app/models/organic-district';
import { DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE, planOrganicDistrictParcels, sliceOrganicDistrictParcels } from '../../../src/app/models/organic-district-parcels';
import { measureOrganicDistrictNative } from '../../../src/app/services/city/organic-district-native';
import { createHash } from 'node:crypto';
const sha=(x: unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
for(const config of [DEFAULT_ORGANIC_DISTRICT_RECIPE, {...DEFAULT_ORGANIC_DISTRICT_RECIPE, seed:'0123456789abcdef0123456789abcdef',region:{i:-2,j:1}}]) {
  const district=planOrganicDistrict(config);
  if(district.status!=='planned') throw Error(district.status);
  const graph=sha({
    nodes:district.nodes, roads:district.roads, lanes:district.lanes,
    junctions:district.junctions.map(junction=>({nodeId:junction.nodeId, links:junction.links, control:junction.control,
      movements:junction.movements.map(move=>[move.fromLaneId,move.toLaneId,move.movement])})),
  });
  for(const recipe of [undefined,DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE]) {
    const plan=planOrganicDistrictParcels(district,measureOrganicDistrictNative,recipe);
    if(plan.status!=='planned') throw Error(plan.status);
    const horizontal=plan.parcels.map(({support,placement,...rest})=>({
      ...rest, supportId:support.id, lot:support.bounds,
      placement:{...placement,pose:{x:placement.pose.x,z:placement.pose.z,yaw:placement.pose.yaw},
        visualBounds:{...placement.visualBounds,minY:undefined,maxY:undefined}},
    }));
    const cellOwnership=plan.cells.map(cell=>sliceOrganicDistrictParcels(plan,cell).references);
    console.log(JSON.stringify({seed:config.seed,dense:Boolean(recipe),parcelCount:plan.parcels.length,graph,
      descriptor:sha(plan.descriptor),horizontal:sha(horizontal),cellOwnership:sha(cellOwnership),
      facilities:sha(plan.facilities),recovery:sha(plan.recovery),cells:sha(plan.cells)}));
  }
}
