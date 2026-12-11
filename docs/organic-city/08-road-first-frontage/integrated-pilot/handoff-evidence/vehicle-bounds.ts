import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import { ROAD_PROFILES } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/road-profile';

const types = ['sedan', 'interceptor', 'swat', 'ambulance', 'truck', 'bus', 'semi'] as const;
const profileIds = ['local-two-way-v1', 'local-one-way-v1'] as const;
const rows = types.map(type => {
  const { len, wid, steerMax } = CONFIG.VEHICLES[type];
  const broadPhaseRadius = wid / 2 + 0.15;
  return {
    type,
    lengthM: len,
    collisionRadiusM: Number(broadPhaseRadius.toFixed(3)),
    straightSideMarginM: Object.fromEntries(profileIds.map(id => [id, Number((ROAD_PROFILES[id].laneWidth / 2 - broadPhaseRadius).toFixed(3))])),
    nominalKinematicRadiusM: Number((len * CONFIG.WHEELBASE_RATIO / Math.tan(steerMax)).toFixed(3)),
  };
});
console.log(JSON.stringify(rows));
