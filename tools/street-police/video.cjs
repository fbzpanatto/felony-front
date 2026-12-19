// node tools/street-police/campos.cjs --video
const assert = require('node:assert/strict');

module.exports = function replay({ api, cases, paths, place, setup, dt, world }) {
  // A queue released an interceptor between the two overlapping exits at the truck crossing.
  const { police, player } = setup(0);
  const lane = paths.find(p => p.edgeId === 'campos|1491');
  const exit = paths.find(p => p.edgeId === 'campos|1882');
  const k = place(player, lane, 613.73, 0);
  police.makeCop(7198.571, -48586.547, lane, 613.73, k, 5);
  const nav = police.navigation, unit = police.list[0];
  nav.field.build(exit.id, 84.93, Infinity);
  nav.field.pump(Infinity);
  const planned = nav.field.next(lane.id);
  assert(paths[planned].succ.includes(exit.id));
  unit.mode = 'chase';
  unit.next = planned;
  unit.car.angle = 8.263;
  unit.onRail = false;
  nav.rebind(unit, 1);
  assert.equal(unit.path, planned, 'Resume through the selected exit while the connectors overlap');
  unit.car.pos.set(7207, -48593);
  unit.car.angle = 8.73;
  api.updateVehicleSupport(unit.car);
  Object.assign(unit, {path: lane.id, next: planned, onRail: false});
  nav.rebind(unit, 1);
  assert(unit.onRail && unit.path !== planned, 'Replan once physically committed to the other street');

  const turns = cases.filter(([lane,,exit]) => exit.length > 72 && lane.succ.some(id => {
    const out = paths[id];
    return out.fx.at(-1)*lane.fx.at(-1) + out.fz.at(-1)*lane.fz.at(-1) > 0.94;
  })).slice(0,20);

  function run([lane, turn, exit], drift, count=1, straight=false, traffic=false, through=false) {
    const {ctx, police, player} = setup(0);
    const cars = traffic ? [new api.Vehicle('traffic','sedan',0),new api.Vehicle('traffic','sedan',0)] : [];
    let blocked = false;
    ctx.heat = count === 1 ? 1 : 3;
    ctx.forEachVehicleInto = (x,z,out,r) => {
      if (Math.hypot(player.pos.x-x,player.pos.y-z) < r) out.push(player);
      for (const car of cars) if (car.pos.distanceTo({x,y:z}) < r) out.push(car);
      for (const {car} of police.list) {
        const d = Math.hypot(car.pos.x-x,car.pos.y-z);
        if (d>0 && d<r) out.push(car);
      }
    };
    police.spawnTimer = 100;
    for (let i=0; i<count; i++) {
      const at = lane.length - 48 - i*11;
      const k = place(player,lane,at,11);
      police.makeCop(player.pos.x,player.pos.y,lane,at,k,ctx.heat);
      place(police.list[i].car,lane,at,11);
    }
    const nav = police.navigation, unit = police.list[0], c = unit.car;
    let early=false, prepared=false, entered=false, apex=0, min=Infinity, hits=0, conflict=0, roles=0;
    let reversed = false, thirdAim = false, routed = false, enteredTurn = false, covered = false, arrival = Infinity, held = 0;
    const clear = police.driver.tacticPathClear.bind(police.driver);
    police.driver.tacticPathClear = (car,point) => {
      const safe = clear(car,point);
      if (police.list.some(u=>u.car===car && u.support===3) &&
          Math.hypot(point.x-exit.xs[0],point.z-exit.zs[0]) < 6.1) {
        thirdAim = true;
      }
      return safe;
    };
    const walls = police.driver.hitWorld, resolve = walls.resolve.bind(walls);
    walls.resolve = (...args) => {
      const impact = resolve(...args);
      if (impact>0) hits++;
      return impact;
    };
    const aim = nav.aimRail.bind(nav);
    nav.aimRail = (sc,look) => {
      aim(sc,look);
      if (sc!==unit || sc.passing || sc.offset || !sc.cornering) return;
      const at = sc.path===turn.id ? sc.s+nav.railAimDistance :
        sc.path===lane.id && sc.next===turn.id ? sc.s+nav.railAimDistance-lane.length : -1;
      if (at<0 || at>turn.length) return;
      let k=0;
      while(k<turn.fx.length-1 && turn.cum[k+1]<at) k++;
      const offset = (nav.aim.x-turn.xs[k])*turn.fz[k] - (nav.aim.z-turn.zs[k])*turn.fx[k];
      apex=Math.max(apex,offset*Math.sign(turn.angle.at(-1)-turn.angle[0]));
    };
    for (let tick=0; tick<(through ? 1020 : 540); tick++) {
      const t=tick*dt-3;
      if (t<0) place(player,lane,lane.length+t*11,11);
      else if (t<turn.length/11) place(player,turn,t*11,11);
      else if (!through && count>1 && t>turn.length/11+.5) {
        player.step(dt,{throttle:0,brake:1,steer:0,reverseThrottle:1,handbrake:false},true,player.roadGrade,{offroad:0});
        reversed ||= player.speed < -1;
        assert(world.onRoad(player.pos.x,player.pos.y));
      } else place(player,exit,Math.min(exit.length-1,t*11-turn.length),t*11-turn.length >= exit.length-1 ? 0 : 11);
      player.steer=!straight && t>-.55 && t<.7 ? Math.sign(turn.angle.at(-1)-turn.angle[0])*.25 : 0;
      player.drifting=drift && t>-.35 && t<Math.min(1.4,turn.length/11+.5);
      if (player.drifting) {
        const side = Math.sign(turn.angle.at(-1)-turn.angle[0]);
        player.angle += side * 0.45 * Math.sin((t+.35)*Math.PI/1.75);
        if (t>.1) player.steer = -side * .18;
      }
      for (let i=0;i<cars.length;i++) {
        const s = (t+3)*8 - 40 + i*8;
        if (s<0) place(cars[i],lane,lane.length+s,8);
        else if (s<turn.length) place(cars[i],turn,s,8);
        else place(cars[i],exit,Math.min(exit.length-1,s-turn.length),s-turn.length >= exit.length-1 ? 0 : 8);
      }
      ctx.time+=dt;
      police.update(dt,ctx);
      blocked ||= police.list.some(u=>u.car.speed < 9 && cars.some(v=>u.car.pos.distanceTo(v.pos)<12));
      nav.field.pump(Infinity);
      if (count === 3) {
        const third = police.list[2];
        if (third.coverExit === exit.id) {
          routed = true;
          held += dt;
          assert(third.onRail && !third.direct && !third.turnSide && !third.pitArmed && !third.boxing);
        }
        assert(police.list.filter(u=>u.coverExit >= 0).length <= 1);
        enteredTurn ||= third.path === turn.id;
        covered ||= enteredTurn && third.path === exit.id && third.car.pos.distanceTo({x:exit.xs[0],y:exit.zs[0]}) < 8;
        if (covered) arrival = Math.min(arrival,t);
      }
      assert.equal(police.list.length,count);
      if (tick===180) {
        early=unit.next===turn.id && unit.path===lane.id;
        prepared=unit.cornering;
        if (straight) break;
      }
      roles=Math.max(roles,new Set(police.list.map(u=>u.support).filter(Boolean)).size);
      for (const u of police.list) {
        if (u.cornering && (u.passing || u.squeezing || u.pitArmed || u.boxing || police.driver.interception.unit===u)) conflict++;
        assert(world.onRoad(u.car.pos.x,u.car.pos.y));
      }
      entered ||= unit.path===turn.id && (unit.onRail || unit.trackingRoad);
      if (t>=turn.length/11+.5) min=Math.min(min,c.pos.distanceTo(player.pos));
      if (t>=turn.length/11+(through ? 12 : count>1 ? 4.2 : 2.2)) break;
    }
    return {blocked,early,prepared,entered,apex,min,hits,conflict,roles,reversed,thirdAim,routed,covered,arrival,held};
  }

  assert.equal(turns.length,20);
  for (const drift of [false,true]) {
    const rows = turns.map(args=>run(args,drift));
    console.log({drift, runs:rows.length, early:rows.filter(r=>r.early).length,
      prepared:rows.filter(r=>r.prepared).length, entered:rows.filter(r=>r.entered).length,
      maxApex:Math.max(...rows.map(r=>r.apex)), hits:rows.reduce((n,r)=>n+r.hits,0),
      reached:rows.filter(r=>r.min<12).length, conflicts:rows.filter(r=>r.conflict).length});
    assert(rows.every(r=>r.entered && r.min<12 && !r.hits && !r.conflict));
    assert(rows.filter(r=>r.early && r.prepared).length >= 19);
    assert(rows.some(r=>r.apex>0.5));
  }
  const wide = turns.filter(([lane])=>lane.length>75);
  for (const traffic of [false,true]) {
    const moving = wide.slice(0,4).map(args=>run(args,true,3,false,traffic,true));
    console.log({traffic, moving:moving.length, routed:moving.filter(r=>r.routed).length, covered:moving.filter(r=>r.covered).length,
      latest:Math.max(...moving.map(r=>r.arrival)), held:moving.map(r=>r.held.toFixed(1)),
      hits:moving.reduce((n,r)=>n+r.hits,0), conflicts:moving.filter(r=>r.conflict).length});
    assert(moving.every(r=>r.routed && r.covered && !r.hits && !r.conflict && !r.thirdAim));
  }
  const group = wide.slice(0,4).map(args=>run(args,true,3));
  const queued = wide.slice(0,4).map(args=>run(args,true,3,false,true));
  console.log({traffic:queued.length,blocked:queued.filter(r=>r.blocked).length,entered:queued.filter(r=>r.entered).length,
    conflicts:queued.filter(r=>r.conflict).length,hits:queued.filter(r=>r.hits).length});
  assert(queued.every(r=>r.blocked && r.entered && !r.hits && !r.conflict));
  const falsePositives = turns.filter(args=>run(args,false,1,true).early).length;
  console.log({groups:group.length, falsePositives, reversed:group.filter(r=>r.reversed).length,
    routed:group.filter(r=>r.routed).length, shortcuts:group.filter(r=>r.thirdAim).length});
  assert(group.some(r=>r.reversed) && group.every(r=>r.routed && !r.thirdAim));
  assert(group.length && group.every(r=>r.roles===3 && !r.hits && !r.conflict && r.entered));
  assert.equal(falsePositives,0);
};
