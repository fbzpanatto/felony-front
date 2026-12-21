import { CamposWorld } from '../campos-town/campos-world';
import { Sp070Stream } from '../sp070/sp070-stream';
import { sectionAt } from '../sp070/sp070-sites';
import { pursuitNetwork } from '../../police/street/campos-navigation';
import { StreetPopulation } from '../../traffic/street/street-population';
import { streetMapRoads } from '../../game/street-map';
import { destinations, prepareDestination } from '../../game/test-drive';
import type { CityService } from '../../city.service';
import { EDGE_INSET, LANE_WIDTH, realRoad, type RoadPoint } from '../real-road/real-road';
import { TownBarriers } from '../campos-town/town-walls';
import { townRoad } from '../campos-town/town-road';
import { minimumRadius } from '../campos-town/town-clearance';
import { attachTrailer, followTrailer } from '../../traffic/trailer';
import { Vehicle } from '../../../models/vehicle';
import { MeshStandardMaterial, Scene, Vector2 } from 'three';
import { CAMPOS_TOP, TAUBATE, TILE_WIDTH_M, TILE_DEPTH_M } from '../../../models/world-descriptor';
import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { StreetGps } from '../../game/street-gps';
import { LaneAtlas } from '../../traffic/street/lane-atlas';
import { GHOST, nearestOnPaths, type StreetTileLanes } from '../../traffic/street/lane-graph';
import { CAMPOS_LANE_KEY, townLanes } from '../campos-town/town-lanes';
import { pursuitSteps } from '../campos-town/town-pursuit';
import { CAMPOS_SERVICES } from '../campos-town/town-services';
import { SAO_PAULO_PORTAL, saoPauloPorts } from '../sao-paulo/sao-paulo-portal';
import { SAO_PAULO_LANE_KEY } from '../sao-paulo/sao-paulo-lanes';
import { loadSaoPaulo, saoPauloTrafficSteps } from '../sao-paulo/sao-paulo-world';
import { loadTown } from '../campos-town/town-loader';
import type { TownWorld } from '../campos-town/town-world';
import { sp070LanesSteps } from '../sp070/sp070-lanes';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from '../sp070/sp070-road';
import { sp070DevSpot } from '../sp070/sp070-dev-spots';
import { loadCorridor } from './corridor';

describe('Taubaté corridor', () => {
  const atlas = new LaneAtlas();
  const seed = DEFAULT_STREET_SEED;
  let road: Sp070Road, town: TownWorld, saoPaulo: StreetTileLanes;

  beforeAll(async () => {
    const pack = await loadCorridor(), x = sp070ExitX(seed);
    const west = runToEnd(buildCarriageway(pack,'w',x,pack.heightAt));
    const east = runToEnd(buildCarriageway(pack,'e',x,west.terrainHeight));
    road = runToEnd(assembleSp070(pack,east,west,x));
    const lanes = runToEnd(sp070LanesSteps(road,saoPauloPorts()));
    saoPaulo = runToEnd(saoPauloTrafficSteps(await loadSaoPaulo()));
    runToEnd(atlas.add(SAO_PAULO_LANE_KEY,saoPaulo));
    for (const [i,b] of lanes.tiles()) runToEnd(atlas.add(i+','+b, runToEnd(lanes.tile(i,b))!));
    town = await loadTown();
  }, 300000);

  it('supports the outer station apron beyond the centerline grid cell', () => {
    const x = 2400.0494206542967, z = -12220.787973632812;
    const sample = road.frames.e.road.surfaceSample(x,z);
    const height = road.sites.padHeight(x,z,sample.along);
    expect(height).not.toBeNull();
    expect(road.sites.onPad(x,z)).toBeTrue();
    expect(road.onRoad(x,z)).toBeTrue();
    expect(road.groundY(x,z)).toBeCloseTo(height!, 5);
  });

  it('keeps heavy traffic around the Campos island clear of physical barriers', () => {
    const path = atlas.paths.find(p => !(atlas.flags[p.id]! & GHOST) && p.edgeId.endsWith('|sp123') &&
      p.zs.some(z => z < CAMPOS_TOP.z - 140))!;
    const walls = new TownBarriers(), normal = new Vector2();
    runToEnd(townRoad(town.pack, town.pack.tile(0, 0)!, walls, town.route!.sections[1], town.grade));
    const vehicles = (['pickup', 'truck', 'bus', 'semi'] as const).map(type => new Vehicle('traffic', type, 0));
    const tractor = vehicles[3]!;
    let minX = Infinity, radius = Infinity, intrusion = 0;
    for (let k = 0; k < path.fx.length; k++) {
      const length = path.cum[k+1] - path.cum[k];
      const bend = path.angle[k+1] - path.angle[k];
      if (path.zs[k] < CAMPOS_TOP.z - 100) radius = Math.min(radius, length / Math.abs(bend));
      for (let s = 0; s < length; s += .25) {
        const x = path.xs[k] + s * path.fx[k], z = path.zs[k] + s * path.fz[k];
        if (z > CAMPOS_TOP.z - 80) continue;
        minX = Math.min(minX, x - CAMPOS_TOP.x);
        const angle = path.angle[k] + bend * s / length;
        for (const car of vehicles) {
          car.pos.set(x, z);
          car.angle = angle;
        }
        if (!tractor.trailer) attachTrailer(tractor);
        followTrailer(tractor);
        if (z > CAMPOS_TOP.z - 98) continue;
        intrusion = Math.max(intrusion, walls.push(x-CAMPOS_TOP.x, z-CAMPOS_TOP.z, LANE_WIDTH/2+EDGE_INSET, normal));
        for (const car of [...vehicles, tractor.trailer!]) {
          for (let i = -12; i <= 12; i++) {
            const d = i * car.halfLen / 12;
            intrusion = Math.max(intrusion, walls.push(car.pos.x-CAMPOS_TOP.x + d*Math.sin(car.angle),
              car.pos.y-CAMPOS_TOP.z + d*Math.cos(car.angle), car.radius, normal));
          }
        }
      }
    }
    expect(minX).toBeLessThan(-25);
    expect(radius).toBeGreaterThanOrEqual(Math.max(minimumRadius('bus'), minimumRadius('truck')));
    expect(intrusion).toBe(0);
  });

  it('places every test drive on the paved route toward Campos', async () => {
    const city = {
      town: { at: () => town, prepare: async () => true },
      placeRoadReady: async () => road,
    } as unknown as CityService;
    for (const { id } of destinations) {
      const spot = await prepareDestination(city, id);
      if (!spot) throw new Error(id);
      const place = id === 'summit' || id === 'entrance' ? town : road;
      expect(place.onRoad(spot.x, spot.z)).withContext(id).toBeTrue();
      expect(Math.cos(spot.angle)).withContext(id).toBeLessThan(0);
      if (id === 'toll') expect(spot.z).toBeCloseTo(-23035, -2);
    }
  });

  it('centres SP-123 traffic on each side of the double yellow through lane transitions', () => {
    const hit = { path: 0, s: 0, seg: 0, dist: 0 };
    const sections = town.route!.sections;
    let worst = 0;
    for (let i = 2; i < sections.length - 1; i++) {
      const s = sections[i];
      for (const direction of [1, -1]) {
        const offset = s.divider - direction * LANE_WIDTH / 2;
        const x = CAMPOS_TOP.x + s.p.x + s.tz * offset;
        const z = CAMPOS_TOP.z + s.p.z - s.tx * offset;
        const found = nearestOnPaths(atlas, x, z, true, LANE_WIDTH, s.tx * direction, s.tz * direction, hit, CAMPOS_TOP.y + s.p.y);
        worst = Math.max(worst, found ? hit.dist : Infinity);
      }
    }
    expect(worst).toBeLessThan(.25);
  });

  it('loads both SP-123 lanes before leaving Campos without a GPS target', async () => {
    const graph = runToEnd(pursuitSteps(town));
    const active = new LaneAtlas();
    runToEnd(active.add(CAMPOS_LANE_KEY, townLanes(graph.traffic)));
    const stream = new Sp070Stream(new Scene(), {}, sp070ExitX(seed), {
      ports: () => [],
      add: (key, lanes) => runToEnd(active.add(key, lanes)),
      drop: () => undefined,
    });
    try {
      for (let frame = 0; frame < 1200; frame++) {
        stream.update(CAMPOS_TOP.x, CAMPOS_TOP.z - 1500 + frame);
        if (active.paths.length > graph.traffic.paths.length && !active.stats.unstitchedPorts) break;
        if (!stream.place) await new Promise<void>(resolve => setTimeout(resolve, 4));
      }
      expect(stream.failed).toBeFalse();
      expect(active.paths.length).toBeGreaterThan(graph.traffic.paths.length);
      expect(active.stats.unstitchedPorts).toBe(0);
      const police = pursuitNetwork(graph, active);
      const traffic = new StreetPopulation(active.paths, { seed, laneKey: id => {
        const slab = active.slabOf(id)!;
        return [slab.i, slab.j, id - slab.base].join(':');
      } });
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.lineWidth = 10;
      const hit = { path: 0, s: 0, seg: 0, dist: 0 };
      for (const network of [active, police]) {
        expect(nearestOnPaths(network, CAMPOS_TOP.x+9.96, CAMPOS_TOP.z-112.53, true, 5, .26, -.96, hit, CAMPOS_TOP.y+3)).toBeTrue();
        expect(network.paths[hit.path].edgeId.startsWith(network === active ? 'sp070|' : 'campos|')).toBeTrue();
      }
      for (let m = 30; m <= 4030; m += 100) {
        const { p, tx, tz, divider } = sectionAt(town.route!.sections, m);
        const x = CAMPOS_TOP.x + p.x, z = CAMPOS_TOP.z + p.z;
        const roads = streetMapRoads(active, { x, z, scale: 1 });
        expect(ctx.isPointInStroke(roads, x, z)).withContext('map ' + m).toBeTrue();
        for (const direction of [-1, 1]) {
          const offset = divider - direction * LANE_WIDTH / 2;
          expect(nearestOnPaths(police, x+tz*offset, z-tx*offset, true, 5, tx*direction, tz*direction, hit, CAMPOS_TOP.y + p.y))
            .withContext('police ' + m + '/' + direction).toBeTrue();
        }
        traffic.sync(active.coverage(Math.round(x/TILE_WIDTH_M), Math.round(z/TILE_DEPTH_M), 1));
        traffic.seed(() => 'sedan', x, z);
        expect(traffic.cars.some(c => Math.hypot(c.x-x, c.z-z) < 200 && active.paths[c.path]!.edgeId.endsWith('|sp123')))
          .withContext('traffic ' + m).toBeTrue();
      }
    } finally {
      stream.dispose();
    }
  }, 30000);

  it('starts at the foot with map, civilian traffic and pursuit on both approaches', async () => {
    const world = new CamposWorld();
    const graph = runToEnd(pursuitSteps(town));
    runToEnd(world.lanes.add(CAMPOS_LANE_KEY, townLanes(graph.traffic)));
    const grass = new MeshStandardMaterial();
    const stream = new Sp070Stream(new Scene(), { pilotGrass: grass }, sp070ExitX(seed), {
      ports: () => [],
      add: (key, lanes) => world.addPlaceLanes(key, lanes),
      drop: key => world.dropPlaceLanes(key),
      pumpLanes: () => world.update(),
    });
    try {
      expect(await stream.prepare('sp123')).not.toBeNull();
      expect(world.update()).toBeFalse();
      const active = world.lanes;
      expect(active.stats.unstitchedPorts).toBe(0);
      const police = pursuitNetwork(graph, active);
      expect(police.version).toBe(active.version);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.lineWidth = 6;
      const traffic = new StreetPopulation(active.paths, { seed, laneKey: id => {
        const slab = active.slabOf(id)!;
        return [slab.i, slab.j, id - slab.base].join(':');
      } });
      const hit = { path: 0, s: 0, seg: 0, dist: 0 };
      const foot = town.route!.sections.at(-1)!;
      for (const sign of [-1, 1]) {
        const approach = road.frames[sign < 0 ? 'e' : 'w'].road.sections;
        for (let m = -1000; m <= 1000; m += 50) {
          const s = m >= 0 ? sectionAt(town.route!.sections, foot.meters - m)
            : sectionAt(approach, sign < 0 ? approach.at(-1)!.meters + m : -m);
          const x = s.p.x + (m >= 0 ? CAMPOS_TOP.x : 0);
          const z = s.p.z + (m >= 0 ? CAMPOS_TOP.z : 0);
          const y = s.p.y + (m >= 0 ? CAMPOS_TOP.y : 0);
          const dir = m >= 0 ? sign : 1;
          const label = sign + '/' + m;
          expect(nearestOnPaths(police, x, z, true, 10, s.tx*dir, s.tz*dir, hit, y)).withContext('police ' + label).toBeTrue();
          const path = police.paths[hit.path]!;
          const k = hit.seg;
          const roads = streetMapRoads(active, { x, z, scale: 1 });
          expect(ctx.isPointInStroke(roads, (path.xs[k]+path.xs[k+1])/2, (path.zs[k]+path.zs[k+1])/2))
            .withContext('map ' + label).toBeTrue();
          traffic.sync(active.coverage(Math.round(x/TILE_WIDTH_M), Math.round(z/TILE_DEPTH_M), 1));
          traffic.seed(() => 'sedan', x, z);
          expect(traffic.cars.some(c => Math.hypot(c.x-x, c.z-z) < 200 && Math.cos(c.angle)*s.tz*dir + Math.sin(c.angle)*s.tx*dir > 0))
            .withContext('traffic ' + label).toBeTrue();
        }
      }
    } finally {
      stream.dispose();
      grass.dispose();
    }
  }, 60000);

  it('routes from every Campos service to the São Paulo portal and back without opening the traffic loop', () => {
    const active = new LaneAtlas();
    const graph = runToEnd(pursuitSteps(town));
    runToEnd(active.add(CAMPOS_LANE_KEY, townLanes(graph.traffic)));
    const lanes = runToEnd(sp070LanesSteps(road, saoPauloPorts()));
    runToEnd(active.add(SAO_PAULO_LANE_KEY, saoPaulo));
    const gps = new StreetGps(active);
    const { out, in: back } = SAO_PAULO_PORTAL;
    const into = { x: back.x - back.tx * 40, z: back.z - back.tz * 40 };
    const from = { x: out.x + out.tx * 40, z: out.z + out.tz * 40, angle: Math.atan2(out.tx, out.tz) };
    for (const [i, j] of lanes.tiles()) runToEnd(active.add(i+','+j, runToEnd(lanes.tile(i,j))!));
    for (const spot of CAMPOS_SERVICES) {
      gps.update(1, into, spot.x, spot.z, spot.yaw);
      expect(gps.hasRoute).withContext(spot.type + ' to São Paulo').toBeTrue();
      gps.update(1, { x: spot.x, z: spot.z, accessYaw: spot.yaw }, from.x, from.z, from.angle);
      expect(gps.hasRoute).withContext('São Paulo to ' + spot.type).toBeTrue();
    }
    expect(active.paths.some(p => p.succ.some(id => (id < graph.traffic.paths.length) !== (p.id < graph.traffic.paths.length)))).toBeFalse();
  }, 30000);

  it('routes through the interchange into Campos and back', () => {
    expect(atlas.stats.stitchMisses).toBe(0);
    const paths = atlas.paths.filter(p => p.zs[0] < -15826 && !(atlas.flags[p.id]! & GHOST));
    expect(paths.some(p => p.edgeId.endsWith('|sp123'))).toBeTrue();
    expect(paths.filter(p => p.deadBound || p.terminal).map(p => p.edgeId)).toEqual([]);
    expect(paths.filter(p => p.edgeId.endsWith('|taubate')).length).toBeGreaterThanOrEqual(2);
    const gps = new StreetGps(atlas);
    const start = sp070DevSpot(road,'station'), back = sp070DevSpot(road,'uturn');
    for (const goal of [TAUBATE, CAMPOS_TOP]) {
      gps.update(1,goal,start.x,start.z,start.angle);
      expect(gps.hasRoute).withContext('outbound '+goal.z).toBeTrue();
    }
    gps.update(1,back,CAMPOS_TOP.x-3,CAMPOS_TOP.z+20,0);
    expect(gps.hasRoute).withContext('return').toBeTrue();
  });

  it('keeps both carriageways and ramp lanes clear, supported and within grade', () => {
    const out = new Vector2();
    let collisions = 0, worst = 0, excess = -Infinity, unsupported = 0;
    for (const path of atlas.paths) {
      if (atlas.flags[path.id]! & GHOST) continue;
      for (let k=0; k<path.xs.length; k++) {
        const x = path.xs[k]!, z = path.zs[k]!, y = path.ys[k]!;
        if (z > -15826) continue;
        const place = z < -32220 ? town : road;
        if (place.collide({ x, y:z },1.35,out)) collisions++;
        const ground = place.groundY(x,z);
        if (ground === null || Math.abs(y-ground) > .5) unsupported++;
        if (z < -32220) continue;
        excess = Math.max(excess,road.pair.terrainHeight(x,z)-y);
        if (k) worst = Math.max(worst,Math.abs(y-path.ys[k-1]!)/Math.hypot(x-path.xs[k-1]!,z-path.zs[k-1]!));
      }
    }
    expect(collisions).toBe(0);
    expect(unsupported).toBe(0);
    expect(excess).toBeLessThan(0);
    expect(worst).toBeLessThanOrEqual(.07);
  }, 120000);

  it('keeps both axles on the incoming level across a stacked crossing in either direction', () => {
    const e = road.frames.e.road, w = road.frames.w.road;
    const { x, z } = e.sections[2000]!.p;
    for (const [axis, height] of [[e,-8],[w,4]] as const) {
      const points = [-20,-10,0,10,20].map((m): RoadPoint => axis === e ? [x+m,z] : [x,z+m]);
      const crossing = realRoad({
        points, heights: points.map(() => height), stations: [0,10,20,30,40], bendAxis: points,
        sections: [{ fromIndex: 0, lanes: 2, travelLanes: 2, structure: axis === e ? 'tunnel' : 'bridge' }],
        origin: { x: 0, z: 0 }, heightAt: () => -10, kilometerMarks: [], altitude: y => y, firstPavedSpan: 0,
      });
      spyOn(axis,'sample').and.callFake(crossing.sample);
      spyOn(axis,'support').and.callFake(crossing.support);
    }
    for (const sign of [-1,1]) for (const height of [-8,4]) {
      const angle = height < 0 ? sign*Math.PI/2 : sign > 0 ? 0 : Math.PI;
      const car = { pos: new Vector2(), angle, halfLen: 2, roadY: height+.1 } as Vehicle;
      for (let m=-6; m<=6; m+=.5) {
        car.pos.set(x+m*Math.sin(angle),z+m*Math.cos(angle));
        road.support(car);
        expect(car.roadY).toBeCloseTo(height,6);
        expect(car.roadGrade).toBeCloseTo(0,6);
      }
    }
  });

  it('supports both approaches to each toll in either direction', () => {
    for (const p of road.sites.plazas) for (const sign of [-1,1]) {
      const axis = road.frames[p.c].road;
      for (let m=-35; m<=35; m++) {
        const x = p.x+m*p.tx, z = p.z+m*p.tz;
        const car = { pos: { x, y: z }, angle: Math.atan2(sign*p.tx,sign*p.tz), halfLen: 2, roadY: p.y } as Vehicle;
        road.support(car);
        const a = axis.surfaceSample(x+2*sign*p.tx,z+2*sign*p.tz);
        const b = axis.surfaceSample(x-2*sign*p.tx,z-2*sign*p.tz);
        expect(car.roadY).toBeCloseTo((a.height+b.height)/2,6);
        expect(car.roadGrade).toBeCloseTo((a.height-b.height)/4,6);
      }
    }
  });

  it('shares the SP-123 portal without a challenge runout', () => {
    const foot = town.route!.sections.at(-1)!;
    for (const s of [road.frames.e.road.sections.at(-1)!,road.frames.w.road.sections[0]!]) {
      expect(s.p.z).toBeCloseTo(foot.p.z+CAMPOS_TOP.z,5);
      expect(s.p.y).toBeCloseTo(foot.p.y+CAMPOS_TOP.y,5);
      expect(s.tx).toBeCloseTo(foot.tx,5);
      expect(Math.abs(s.p.x-foot.p.x-CAMPOS_TOP.x)).toBeLessThan(foot.radius);
    }
    expect(road.sites.plazas.map(p => p.id)).toContain('cacapava-w');
    expect(road.sites.plazas.map(p => p.id)).toContain('cacapava-e');
  });
});
