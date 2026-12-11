import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../../src/app/models/organic-district';
import { DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE, planOrganicDistrictParcels } from '../../../src/app/models/organic-district-parcels';
import { buildOrganicDistrictPhysicalSurface, sampleOrganicDistrictSurface } from '../../../src/app/models/organic-district-surfaces';
import { DISTRICT_ELBOW_RADIUS, framePoint } from '../../../src/app/models/organic-district-geometry';
import { measureOrganicDistrictNative } from '../../../src/app/services/city/organic-district-native';

const base = DEFAULT_ORGANIC_DISTRICT_RECIPE;
const signed = { ...base, seed: '0123456789abcdef0123456789abcdef', region: { i: -2, j: 1 } };
console.log(JSON.stringify([base, signed].map(recipe => {
  const district = planOrganicDistrict(recipe);
  if (district.status !== 'planned') throw Error('District did not fit');
  const parcels = planOrganicDistrictParcels(district, measureOrganicDistrictNative, DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE);
  if (parcels.status !== 'planned') throw Error('Parcels did not fit');
  const physical = buildOrganicDistrictPhysicalSurface(district, parcels);
  const roads = district.roads.map(road => {
    const half = road.halfWidth, { width } = road.sidewalk;
    for (const side of [-1, 1]) {
      const measured = [0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65].some(fraction => {
        const support = (offset: number) => {
          const point = framePoint(road.start, road.tangent, road.length * fraction, side * offset);
          return sampleOrganicDistrictSurface(physical, point.x, point.z)?.kind;
        };
        return support(half - 0.01) === 'road' && support(half + 0.01) === 'sidewalk'
          && support(half + width - 0.01) === 'sidewalk';
      });
      if (!measured) throw Error(`Nominal straight profile mismatch on ${road.key}, side ${side}`);
    }
    return { key: road.key, direction: road.oneWayDirection, profile: road.profileId, width: 2 * half,
      sidewalk: width, start: [road.start.x, road.start.z], end: [road.end.x, road.end.z] };
  });
  const assets = parcels.parcels.map(({ id, placement: { use, recipeId, seed, pose, owner } }) =>
    ({ key: id.slice(Math.max(id.lastIndexOf('/parcel/'), id.lastIndexOf('/infill/'))), use, recipeId, seed, pose, owner }));
  const teeReturnRadii = physical.layouts.filter(layout => layout.classify === 'tee').map(layout => layout.returnRadii);
  return { seed: recipe.seed, region: district.descriptor.region.coord, roads, laneReach: district.laneReach,
    facilityRoles: parcels.facilities.map(f => f.role), elbowCenterRadius: DISTRICT_ELBOW_RADIUS,
    teeReturnRadii, assets };
}), null, 2));
