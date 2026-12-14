import type { Vehicle } from '../../../models/vehicle';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { loadSp070 } from './sp070-pack';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from './sp070-road';
import { sp070DevSpot, type Sp070DevSpotKind } from './sp070-dev-spots';

describe('SP-070 dev spots', () => {
  const exitX = sp070ExitX(DEFAULT_STREET_SEED);
  const MAX_HEADING_ERROR = 5 * Math.PI / 180;
  let road: Sp070Road;

  beforeAll(async () => {
    const pack = await loadSp070();
    const west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
    const east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
    road = runToEnd(assembleSp070(pack, east, west, exitX));
  }, 120000);

  for (const kind of ['exit', 'toll', 'station', 'uturn'] as Sp070DevSpotKind[]) {
    it(`seats the ${kind} spot on the road, on the deck and along traffic`, () => {
      const spot = sp070DevSpot(road, kind);
      expect(road.onRoad(spot.x, spot.z)).toBeTrue();
      const car = { pos: { x: spot.x, y: spot.z }, angle: spot.angle, halfLen: 2, roadY: 0, roadGrade: 0, roadCurv: 1 } as unknown as Vehicle;
      road.support(car);
      expect(Math.abs(car.roadY - road.sample(spot.x, spot.z).height)).toBeLessThan(0.5);
      const frame = [road.frames.e, road.frames.w].map(f => f.road.sections).map(sections => sections.reduce((best, s) =>
        Math.hypot(s.p.x - spot.x, s.p.z - spot.z) < Math.hypot(best.p.x - spot.x, best.p.z - spot.z) ? s : best))
        .reduce((a, b) => Math.hypot(a.p.x - spot.x, a.p.z - spot.z) <= Math.hypot(b.p.x - spot.x, b.p.z - spot.z) ? a : b);
      const error = Math.abs(Math.atan2(Math.sin(spot.angle - Math.atan2(frame.tx, frame.tz)), Math.cos(spot.angle - Math.atan2(frame.tx, frame.tz))));
      expect(error).toBeLessThan(MAX_HEADING_ERROR);
    });
  }
});
