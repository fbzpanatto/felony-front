import {createHash} from 'node:crypto';
import {planOrganicDistrict,DEFAULT_ORGANIC_DISTRICT_RECIPE} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import {planOrganicDistrictParcels} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-parcels';
import {buildOrganicDistrictPhysicalSurface} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-surfaces';
import {measureOrganicDistrictNative} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import {organicDistrictPaint} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-surfaces';
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const recipes=[DEFAULT_ORGANIC_DISTRICT_RECIPE,{...DEFAULT_ORGANIC_DISTRICT_RECIPE,seed:'1234567890abcdef1234567890abcdef',region:{i:-2,j:1}}];
console.log(JSON.stringify(recipes.map(recipe=>{
 const district=planOrganicDistrict(recipe);
 if(district.status!=='planned')throw Error(district.status);
 const parcels=planOrganicDistrictParcels(district,measureOrganicDistrictNative);
 if(parcels.status!=='planned')throw Error(parcels.status);
 const physical=buildOrganicDistrictPhysicalSurface(district,parcels);
 return {recipe, graph:hash(district), sparse:hash(parcels), walkLinks:hash(physical.walkLinks), roads:hash(physical.surfaces.filter(x=>['road','junction','crossing-ramp','driveway'].includes(x.kind))), paint:hash(organicDistrictPaint(district)), facilityIds:parcels.facilities.map(x=>x.id)};
 }),null,2));
