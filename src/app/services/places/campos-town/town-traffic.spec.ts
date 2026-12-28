import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { attachTrailer, followTrailer } from '../../traffic/trailer';
import { driveTo, routeProgress, steeringLook, swingAt } from '../../traffic/street/street-driver';
import { StreetPopulation } from '../../traffic/street/street-population';
import { minimumRadius } from './town-clearance';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import { CAMPOS_LANE_KEY, townLanes } from './town-lanes';
import { runToEnd } from '../sp070/sp070-road';
import { loadTown } from './town-loader';
import { pursuitSteps } from './town-pursuit';
import { laneShift } from './town-traffic';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { TownSpan } from './town-pack';

describe('Campos civilian traffic', () => {
  it('joins the lanes continuously and reserves crossing movements near home', async () => {
    const world = await loadTown();
    const atlas = new LaneAtlas();
    runToEnd(atlas.add(CAMPOS_LANE_KEY, townLanes(runToEnd(pursuitSteps(world)).traffic)));
    const { paths, junctions } = atlas;
    const junction = junctions.find(j => j.id.endsWith('campos|7912970945'))!;
    expect(junction.paths.length).toBeGreaterThan(4);
    const irineu = junctions.find(j => j.id.endsWith('campos|4027191287'))!;
    expect(irineu.paths.length).toBe(6);
    expect(irineu.paths.every(id => paths[id].turnRadius! > 0)).toBeTrue();
    const population = new StreetPopulation(paths);
    for (const type of ['sedan','truck','bus','semi'] as const) {
      const radius = minimumRadius(type);
      const arrivals = paths.filter(p => p.kind === 'lane' && p.succ.some(id => junction.paths.includes(id)) && p.turnRadius! >= radius);
      expect(arrivals.length).withContext(type).toBeGreaterThan(0);
      for (const lane of arrivals) {
        const id = population.next(lane.id, { type, ringExit: -1 });
        expect(paths[id].turnRadius!).toBeGreaterThanOrEqual(radius);
      }
    }
    for (const id of junction.paths) {
      if (paths[id].turnRadius! < minimumRadius('sedan')) continue;
      const turn = paths[id];
      expect(turn.kind).toBe('connector');
      expect(turn.conflicts.length).toBeGreaterThan(0);
      expect(turn.zoneFrom.length).toBe(turn.conflicts.length);
      expect(turn.zoneTo.length).toBe(turn.conflicts.length);
      for (let i = 1; i < turn.angle.length; i++) {
        const span = turn.cum[i]-turn.cum[i-1];
        expect(Math.abs(turn.angle[i]-turn.angle[i-1])/span).toBeLessThan(.35);
      }
    }
    for (const type of ['sedan','truck','bus','semi'] as const) {
      for (const id of [...junction.paths, ...irineu.paths]) {
        const turn = paths[id], exit = paths[turn.succ[0]];
        if (!irineu.paths.includes(id) && turn.turnRadius! < minimumRadius(type)) continue;
        const car = new Vehicle('traffic',type,0);
        car.angle = turn.angle[0];
        car.pos.set(turn.xs[0],turn.zs[0]);
        car.speed = 4;
        if (type === 'semi') attachTrailer(car);
        const dt = CONFIG.FIXED_DT;
        const controls = { throttle: 0, brake: 0, steer: 0, reverseThrottle: 0, handbrake: false };
        let s = 0, seg = 0, clear = true, excess = 0;
        for (let frame = 0; frame*dt < 25 && s < turn.length; frame++) {
          let at = s+steeringLook(car);
          const path = at > turn.length ? exit : turn;
          if (path === exit) at -= turn.length;
          let k = 0;
          while (k < path.fx.length-1 && path.cum[k+1] < at) k++;
          const x = path.xs[k]+(at-path.cum[k])*path.fx[k], z = path.zs[k]+(at-path.cum[k])*path.fz[k];
          const before = car.angle;
          driveTo(car,{ x,z },4,dt,controls,{ offroad: 0 });
          followTrailer(car);
          excess = Math.max(excess,Math.abs(car.angle-before)-Math.abs(car.speed)*dt/minimumRadius(type));
          s += routeProgress(car,turn,seg,s,dt);
          while (seg < turn.fx.length-1 && turn.cum[seg+1] <= s) seg++;
          if (frame%10) continue;
          for (const body of [car,car.trailer]) {
            if (!body) continue;
            const fx = Math.sin(body.angle), fz = Math.cos(body.angle);
            for (const along of [-body.halfLen,0,body.halfLen]) {
              for (const across of [-body.spec.wid/2,body.spec.wid/2]) {
                clear &&= world.onRoad(body.pos.x+fx*along+fz*across,body.pos.y+fz*along-fx*across);
              }
            }
          }
        }
        expect(clear).withContext(type+' on '+id).toBeTrue();
        expect(s).toBeGreaterThanOrEqual(turn.length);
        expect(excess).toBeLessThan(1e-8);
      }
    }
    const gaps = paths.filter(a => a.succ.some(id => {
      const b = paths[id];
      return Math.hypot(a.xs.at(-1)!-b.xs[0], a.zs.at(-1)!-b.zs[0], a.ys.at(-1)!-b.ys[0]) > .01 ||
        Math.cos(a.angle.at(-1)!-b.angle[0]) < .9999;
    }));
    expect(gaps.map(p => p.id)).toEqual([]);
    const outside = paths.filter(p => p.kind === 'connector' && p.turnRadius! > 0 && p.xs.some((x,i) => !world.onRoad(x,p.zs[i])));
    expect(outside.map(p => p.id)).toEqual([]);
    // A hairpin tighter than this empties its whole street of cars.
    const stuck = paths.filter(p => p.kind === 'lane' && !p.terminal && p.length > 400 && p.turnRadius! < minimumRadius('pickup'));
    expect(stuck.map(p => p.edgeId)).toEqual([]);
    const swung = paths.filter(p => p.swing);
    expect(swung.length).toBeGreaterThan(0);
    expect(swung.every(p => p.kind === 'connector' && Math.sign(p.swing!) === DRIVE_SIDE && Math.abs(p.swing!) <= 2)).toBeTrue();
    const turn = swung[0];
    expect(Math.abs(swingAt(turn,0))).toBe(0);
    expect(swingAt(turn,turn.length/2)).toBe(turn.swing!);
    expect(Math.abs(swingAt(turn,turn.length))).toBe(0);
  }, 60000);

  it('keeps every lane centre off the painted lane lines', () => {
    const w = 3.4;
    for (const [oneWay, lanes] of [[true,1],[true,2],[true,3],[true,4],[true,5],[false,2],[false,4],[false,6],[false,8]] as const) {
      const shift = laneShift({ laneWidth: w, road: { oneWay, lanes } } as unknown as TownSpan);
      // Same paint layout as town-road: lines at divider + (n - travelLanes) * w.
      const travel = oneWay ? lanes : lanes/2, divider = oneWay ? w*lanes/2 : 0;
      const centres = Array.from({ length: lanes }, (_,n) => divider + (n+.5-travel)*w);
      const near = Math.min(...centres.map(c => Math.abs(Math.abs(shift)-Math.abs(c))));
      expect(near).withContext(`${oneWay ? 'one' : 'two'}-way ${lanes}`).toBeLessThan(1e-9);
    }
  });
});
