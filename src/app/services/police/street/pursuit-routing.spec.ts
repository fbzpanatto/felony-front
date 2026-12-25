import { Vehicle } from '../../../models/vehicle';
import { cellKey, type StreetPath, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetSense } from './street-sense';
import { PursuitFlank } from './pursuit-flank';
import { pilotStart } from './pursuit-pilot';
import { facingLane, followingReturn, pursuitTarget } from './pursuit-junction';
import { StreetRouteField } from './street-route';
import { convoyExit } from './pursuit-convoy';
import { setPlaceRoad } from '../../game/place-support';
import { canOverlap, coverTurn, StreetTeam } from './street-team';
import { approachSeconds, backupApproach, canEngage, needsBackup, remoteBackup } from './pursuit-pressure';

function lane(id: number, succ: number[], z = 0, dx = 1): StreetPath {
  return { id, kind: 'lane', length: 60, xs: dx > 0 ? [0,60] : [60,0], zs: [z,z], fx: [dx], fz: [0],
    cum: [0,60], ys: [0,0], succ: Int32Array.from(succ) } as unknown as StreetPath;
}

function unit(s: number): StreetCop {
  const sc = new StreetCop();
  sc.car = new Vehicle('police', 'interceptor', 0);
  sc.car.alive = true;
  sc.car.speed = 16;
  sc.mode = 'chase';
  sc.onRail = true;
  sc.s = s;
  sc.next = 1;
  return sc;
}

describe('pursuit routing', () => {
  const sense = new StreetSense({} as never);
  beforeEach(() => {
    sense.report(30, 0);
    sense.observedVelocity.set(15, 0);
  });

  it('stages the solo driver behind the player only on a clear and unoccupied stretch', () => {
    const graph: StreetLaneGraph = { paths: [lane(0,[])], junctions: [],
      buckets: new Map([[cellKey(0,0), Int32Array.of(0)]]) };
    const player = new Vehicle('player','sedan',0);
    player.pos.set(50,0);
    player.angle = Math.PI / 2;
    const city = { isOnRoad: () => true, collideBuildings: () => null };
    expect(pilotStart(graph, player, city, () => false)?.x).toBeCloseTo(18);
    expect(pilotStart(graph, player, city, x => x < 20)?.x).toBeCloseTo(26);
    expect(pilotStart(graph, player, city, () => true)).toBeUndefined();
    city.isOnRoad = () => false;
    expect(pilotStart(graph, player, city, () => false)).toBeUndefined();
  });

  it('prices the remaining lane and connected detour, never a shortcut behind the car', () => {
    const field = { valid: true, pending: false, target: 0, targetS: 20, cost: [0, 18], next: () => 1 };
    const nav = { paths: [lane(0,[1])], field } as unknown as StreetNavigation;
    expect(approachSeconds(nav, 0, 10, 10)).toBe(1);
    expect(approachSeconds(nav, 0, 40, 10)).toBe(22);
    field.pending = true;
    expect(approachSeconds(nav, 0, 10, 10)).toBe(Infinity);
  });

  it('projects against traffic only across continuous pavement at the same height', () => {
    const graph: StreetLaneGraph = { paths: [lane(0,[]),lane(1,[],6,-1)], junctions: [],
      buckets: new Map([[cellKey(0,0), Int32Array.of(0,1)]]) };
    const hit = { path: -1, seg: 0, s: 0, dist: 0 };
    let barrier = false, grass = false, y = 0;
    const sight = new StreetSense({ wheelSurface: () => ({ grass, y, finish: 'asphalt' }),
      isOnRoad: () => true, collideBuildings: () => null });
    sight.report(30,0);
    sight.observedY = 0;
    sight.observedVelocity.set(-15,0);
    setPlaceRoad({ covers: () => true, support: () => undefined, groundY: () => y,
      collide: pos => barrier && Math.abs(pos.y - 3) < 1 });
    try {
      expect(pursuitTarget(graph,sight,hit)).toBeCloseTo(40.5);
      expect(hit.path).toBe(1);
      barrier = true;
      expect(pursuitTarget(graph,sight,hit)).toBeCloseTo(19.5);
      expect(hit.path).toBe(0);
      barrier = false;
      grass = true;
      expect(pursuitTarget(graph,sight,hit)).toBeCloseTo(19.5);
      grass = false;
      y = 4;
      expect(pursuitTarget(graph,sight,hit)).toBeCloseTo(19.5);
    } finally {
      setPlaceRoad(null);
    }
  });

  it('reaches a parked car from either direction of its street, unless a barrier divides it', () => {
    const paths = [lane(0,[]), lane(1,[],6,-1)];
    const graph: StreetLaneGraph = { paths, junctions: [], buckets: new Map([[cellKey(0,0), Int32Array.of(0,1)]]) };
    const hit = { path: -1, seg: 0, s: 0, dist: 0 };
    let barrier = false;
    const sight = new StreetSense({ wheelSurface: () => ({ grass: false, y: 0, finish: 'asphalt' }),
      isOnRoad: () => true, collideBuildings: () => null });
    sight.report(30,5);
    sight.observedY = 0;
    setPlaceRoad({ covers: () => true, support: () => undefined, groundY: () => 0,
      collide: pos => barrier && Math.abs(pos.y - 3) < 1 });
    try {
      pursuitTarget(graph,sight,hit);
      expect(hit.path).toBe(1);
      expect(facingLane(graph,sight,hit)).toBe(0);
      sight.observedVelocity.set(-15,0);
      expect(facingLane(graph,sight,hit)).toBe(-1);
      sight.observedVelocity.set(0,0);
      barrier = true;
      expect(facingLane(graph,sight,hit)).toBe(-1);
    } finally {
      setPlaceRoad(null);
    }

    const streets = [...paths, lane(2,[0,3]), lane(3,[1])].map(p => ({ ...p, angle: Float64Array.of(0,0) }));
    const field = new StreetRouteField({ ...graph, paths: streets });
    field.build(1,30);
    expect(field.next(2)).toBe(3);
    field.build(1,30,Infinity,0);
    expect(field.next(2)).toBe(0);
  });

  it('follows a hairpin the map splits into several bends instead of turning around beside it', () => {
    const step = (id: number, kind: string, fx: number[], fz: number[], length: number, succ: number[]) =>
      ({ id, kind, fx, fz, length, succ: Int32Array.from(succ) }) as unknown as StreetPath;
    const paths = [step(0,'lane',[1],[0],60,[1]), step(1,'connector',[1,0],[0,1],8,[2]), step(2,'lane',[0],[1],14,[3,5]),
      step(3,'connector',[0,-1],[1,0],8,[4]), step(4,'lane',[-1],[0],90,[]), step(5,'lane',[0],[1],90,[])];
    const field = { valid: true, target: 4, facing: -1, next: (id: number) => id === 2 ? field.target === 4 ? 3 : 5 : paths[id]!.succ[0] };
    const nav = { paths, field } as unknown as StreetNavigation, sc = unit(50);
    sc.path = 0;
    sc.car.onPlaceRoad = true;
    expect(followingReturn(sc, nav)).toBeTrue();
    field.target = 5;
    expect(followingReturn(sc, nav)).toBeFalse();
    field.target = 4;
    sc.s = 20;
    expect(followingReturn(sc, nav)).toBeFalse();
  });

  it('keeps a potential interception ahead and allows replacement behind', () => {
    const sc = unit(10);
    const nav = { paths: [lane(0,[1])], flank: {}, chaseCap: () => 35,
      field: { target: 2, targetS: 5, cost: [30,25] } } as unknown as StreetNavigation;
    sc.car.pos.set(670,0);
    expect(remoteBackup([sc],nav,sense)).toBeUndefined();
    sc.car.pos.set(-610,0);
    expect(remoteBackup([sc],nav,sense)).toBe(sc);
    const local = unit(10);
    local.direct = true;
    expect(remoteBackup([sc,local],nav,sense)).toBeUndefined();
    local.jamT = 1;
    expect(remoteBackup([sc,local],nav,sense)).toBe(sc);
  });

  it('replaces a late chase car even if another unit is moving but cannot engage', () => {
    const distant = unit(10), moving = unit(30);
    const nav = { paths: [lane(0,[1])], flank: {}, chaseCap: () => 35,
      field: { valid:true, target: 2, targetS: 5, cost: [30,25,0] } } as unknown as StreetNavigation;
    moving.car.pos.set(-180,0);
    moving.next = 2;
    distant.car.pos.set(-500,0);
    expect(remoteBackup([moving,distant],nav,sense)).toBe(distant);
    distant.next = 2;
    expect(remoteBackup([moving,distant],nav,sense)).toBe(distant);
    sense.observedVelocity.set(0,0);
    expect(remoteBackup([moving,distant],nav,sense)).toBeUndefined();
    sense.observedVelocity.set(15,0);
    distant.car.vel.set(55,0);
    expect(remoteBackup([moving,distant],nav,sense)).toBeUndefined();
    distant.car.vel.set(10,0);
    distant.coverExit = 2;
    expect(remoteBackup([moving,distant],nav,sense)).toBeUndefined();
    distant.coverExit = -1;
    distant.seenAge = 2;
    expect(remoteBackup([moving,distant],nav,sense)).toBeUndefined();
  });

  it('keeps a single covering unit through a bend and yields to a priority tactic', () => {
    const paths = [lane(0,[1]),{ ...lane(1,[2]), kind:'connector' },lane(2,[])];
    const nav = { paths, flank: {}, interceptPath: 1,
      field: { valid:true, target:1 } } as unknown as StreetNavigation;
    const third = unit(20), team = new StreetTeam();
    third.support = 3;
    third.seenAge = 0;
    third.car.onPlaceRoad = true;
    expect(coverTurn(third,nav)).toBeTrue();
    expect(third.coverExit).toBe(2);
    const player = new Vehicle('player','sedan',0);
    const ctx = { player, heat:5, time:1, playerBaseTop:40 };
    const cars = [unit(40),unit(30),third];
    team.update(cars,ctx,0.3,false);
    expect(third.support).toBe(3);
    nav.interceptPath = 2;
    third.s = 54;
    expect(coverTurn(third,nav)).toBeTrue();
    expect(third.coverExit).toBe(2);
    third.s = 20;
    expect(coverTurn(third,nav)).toBeFalse();
    team.update(cars,ctx,0.3,false);
    expect(third.support).toBe(3);
    expect(third.coverExit).toBe(-1);
    team.update(cars,ctx,0.01,true);
    expect(third.coverExit).toBe(-1);
    expect(third.support).toBe(0);
    third.support = 3;
    nav.interceptPath = 1;
    third.pitArmed = true;
    expect(coverTurn(third,nav)).toBeFalse();
  });

  it('only brings in a distant third car when it can reach the confirmed turn', () => {
    const paths = [lane(0,[1]),{ ...lane(1,[2]), kind:'connector' },lane(2,[])];
    const nav = { paths, flank: {}, interceptPath: 1, field: { valid:true, target:1 } } as unknown as StreetNavigation;
    const player = new Vehicle('player','sedan',0);
    player.angle = 0;
    const ctx = { player, heat:5, time:1, playerBaseTop:40 };
    const cars = [unit(45),unit(30),unit(5)];
    cars.forEach((sc,i) => {
      sc.seenAge = 0;
      sc.car.angle = 0;
      sc.car.pos.set(0,-[15,40,82][i]!);
      sc.car.onPlaceRoad = true;
    });
    const team = new StreetTeam(), third = cars[2]!;
    third.next = -1;
    team.update(cars,ctx,0.3,false,undefined,nav);
    expect(third.support).toBe(0);
    third.next = 1;
    team.update(cars,ctx,0.3,false,undefined,nav);
    expect(cars.map(sc => sc.support)).toEqual([1,2,3]);
    expect(coverTurn(third,nav)).toBeTrue();
    expect(third.coverExit).toBe(2);
  });

  it('keeps the first pair together and sends only one spare down a competitive branch', () => {
    const paths = [lane(0,[1,2]),lane(1,[3]),lane(2,[4]),lane(3,[]),lane(4,[])].map((p,id) =>
      ({ ...p, edgeId: String(id), kind: id === 1 || id === 2 ? 'connector' as const : p.kind }));
    const cost = Float64Array.of(9,5,6,4,5);
    const nav = { paths, field: { cost } } as unknown as StreetNavigation;
    const lead = unit(39), second = unit(31), third = unit(20), last = unit(11);
    const list = [lead, second, third, last];
    second.close = third.close = last.close = false;
    expect(convoyExit(nav,list,second,1)).toBe(1);
    third.support = 3;
    expect(convoyExit(nav,list,third,1)).toBe(1);
    third.support = 4;
    last.support = 5;
    third.next = convoyExit(nav,list,third,1);
    expect(third.next).toBe(2);
    expect(convoyExit(nav,list,last,1)).toBe(1);
    cost[2] = 8;
    expect(convoyExit(nav,list,third,1)).toBe(1);
    cost[2] = Infinity;
    expect(convoyExit(nav,list,third,1)).toBe(1);
  });

  it('counts the lead entering a connector and leaves occupied exits and PIT alone', () => {
    const paths = [lane(0,[1,2]),lane(1,[3]),lane(2,[4]),lane(3,[]),lane(4,[])].map((p,id) =>
      ({ ...p, edgeId: String(id), kind: id === 1 || id === 2 ? 'connector' as const : p.kind }));
    const nav = { paths, field: { cost: [9,5,6,4,5] } } as unknown as StreetNavigation;
    const lead = unit(1), spare = unit(20), occupied = unit(1);
    lead.path = 1;
    occupied.path = 2;
    spare.close = false;
    const list = [lead,unit(39),spare];
    expect(convoyExit(nav,list,spare,1)).toBe(2);
    expect(convoyExit(nav,[...list,occupied],spare,1)).toBe(1);
    spare.pitArmed = true;
    expect(convoyExit(nav,list,spare,1)).toBe(1);
  });

  it('allows one spare to skirt a jam but protects the leading pair and tactical assignments', () => {
    const paths = [lane(0,[1,2]),lane(1,[3]),lane(2,[4]),lane(3,[]),lane(4,[])].map((p,id) =>
      ({ ...p, edgeId: String(id), kind: id === 1 || id === 2 ? 'connector' as const : p.kind }));
    const nav = { paths, field: { cost: [11,5,9,4,8] } } as unknown as StreetNavigation;
    const lead = unit(2), second = unit(42), spare = unit(20);
    const list = [lead,second,spare];
    lead.path = 1;
    expect(convoyExit(nav,list,spare,1)).toBe(1);
    lead.onRail = false;
    lead.queueRecovery = true;
    expect(convoyExit(nav,list,second,1)).toBe(1);
    expect(convoyExit(nav,list,spare,1)).toBe(2);
    spare.coverExit = 3;
    expect(convoyExit(nav,list,spare,1)).toBe(1);
  });

  it('does not count sight across a long detour as direct pressure', () => {
    const sc = unit(30);
    sc.seenAge = 0;
    sc.car.vel.set(25,0);
    const nav = { paths: [lane(0,[1])], chaseCap: () => 30,
      field: { valid: true, target: 2, targetS: 5, cost: [42,38] } } as unknown as StreetNavigation;
    expect(canEngage(sc,nav,sense)).toBeFalse();
    sc.direct = true;
    expect(canEngage(sc,nav,sense)).toBeTrue();
  });

  it('backs an isolated lead at five stars until another car arrives', () => {
    const list = Array.from({length:8}, () => unit(0));
    for (const sc of list) sc.car.pos.set(-700,0);
    const lead = list[0]!;
    lead.direct = true;
    lead.seenAge = 0;
    lead.car.pos.set(0,0);
    const nav = { field: { valid: true } } as unknown as StreetNavigation;
    expect(needsBackup(list,nav,sense,4)).toBeFalse();
    expect(needsBackup(list,nav,sense,5)).toBeTrue();
    list[1]!.car.pos.set(-120,0);
    expect(needsBackup(list,nav,sense,5)).toBeFalse();
  });

  it('protects active interceptors, local cars and borrowed cars when the reserve fills', () => {
    const local = unit(20), distant = unit(10);
    distant.car.pos.set(-800,0);
    const nav = { paths: [lane(0,[1])], flank: {}, chaseCap: () => 30,
      field: { target: 1, targetS: 5, cost: [30,25] } } as unknown as StreetNavigation;
    expect(remoteBackup([local,distant],nav,sense)).toBe(distant);
    distant.borrowed = true;
    expect(remoteBackup([local,distant],nav,sense)).toBeUndefined();
    distant.borrowed = false;
    nav.flank.unit = distant;
    expect(remoteBackup([local,distant],nav,sense)).toBeUndefined();
  });

  it('only allows a close second car alongside on a straight', () => {
    const sc = unit(10), player = new Vehicle('player','sedan',0);
    player.speed = 20;
    sc.support = 2;
    expect(canOverlap(sc,player)).toBeTrue();
    player.steer = 0.25;
    expect(canOverlap(sc,player)).toBeFalse();
    sc.support = 1;
    player.steer = 0;
    expect(canOverlap(sc,player)).toBeFalse();
  });

  it('places backup on a connected bend at road height only with fresh sight', () => {
    const paths = [lane(0,[1]),lane(1,[2]),lane(2,[])];
    const nav = { paths, field: { valid: true, target: 0, targetS: 35 }, interceptPath: 0 } as unknown as StreetNavigation;
    const point = backupApproach(nav,sense,120);
    expect(point?.x).toBeCloseTo(24.5);
    expect(point?.y).toBe(0);
    sense.anchorAge = 1;
    expect(backupApproach(nav,sense,120)).toBeUndefined();
  });

  it('projects backwards on the occupied carriageway and stops projecting after sight loss', () => {
    const graph: StreetLaneGraph = { paths: [lane(0, []), lane(1, [], 8, -1)], junctions: [],
      buckets: new Map([[cellKey(0,0), Int32Array.of(0,1)]]) };
    const hit = { path: -1, seg: 0, s: 0, dist: 0 };
    sense.anchor.set(0,0);
    sense.observedVelocity.set(-15,0);
    expect(pursuitTarget(graph, sense, hit)).toBe(0);
    expect(hit.path).toBe(0);
    sense.anchor.x = 20;
    expect(pursuitTarget(graph, sense, hit)).toBeCloseTo(9.5);
    sense.anchorAge = 1;
    expect(pursuitTarget(graph, sense, hit)).toBeCloseTo(20);
  });

  it('distinguishes a nearby stalled unit from one closing in', () => {
    const sc = unit(0);
    sc.car.pos.set(-60,0);
    sc.car.vel.set(25,0);
    sc.direct = true;
    sc.seenAge = 0;
    const nav = { field: { valid: true, target: 2, targetS: 30, cost: [Infinity,20] },
      paths: [lane(0,[1])], chaseCap: () => 30 } as unknown as StreetNavigation;
    expect(canEngage(sc, nav, sense)).toBeTrue();
    sc.direct = false;
    sc.seenAge = Infinity;
    expect(canEngage(sc, nav, sense)).toBeFalse();
    sc.jamT = 1;
    sc.car.pos.set(-10,0);
    expect(canEngage(sc, nav, sense)).toBeFalse();
  });

  it('sends only the second unit via connected streets and releases it on loss or priority tactics', () => {
    const paths = [lane(0,[1,2]),lane(1,[3]),lane(2,[4]),lane(3,[4]),lane(4,[])];
    const flank = new PursuitFlank(), lead = unit(50), wing = unit(40);
    const list = [lead, wing];
    lead.car.angle = Math.PI / 2;
    lead.seenAge = 0;
    const nav = { paths, field: { valid: true, target: 3, targetS: 10 }, interceptPath: 3,
      chaseCap: () => 30, chooseNext: (sc: StreetCop) => sc.next = flank.next(sc, paths[sc.path]!)! } as unknown as StreetNavigation;
    lead.queueRecovery = true;
    flank.update(0.5, nav, sense, list, false);
    expect(flank.unit).toBeUndefined();
    lead.queueRecovery = false;
    lead.car.pos.set(-70, 0);
    flank.update(0.5, nav, sense, list, false);
    expect(flank.unit).toBeUndefined();
    lead.car.pos.set(0, 0);
    for (const busy of [true,false]) {
      sense.anchorAge = 0;
      wing.next = 1;
      flank.update(0.5, nav, sense, list, false);
      expect(flank.unit).toBe(wing);
      expect(wing.next).toBe(2);
      expect(lead.next).toBe(1);
      expect(flank.next(wing,paths[2]!)).toBe(4);
      sense.anchorAge = busy ? 0 : 1;
      flank.update(0.01, nav, sense, list, busy);
      expect(flank.unit).toBeUndefined();
    }
  });
});
