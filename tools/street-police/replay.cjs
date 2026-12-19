const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = function replay({api, paths, place, setup, dt}, file) {
  const {frames} = JSON.parse(fs.readFileSync(file, 'utf8'));
  const team = process.argv.indexOf('--recorded-team');
  if (team >= 0) return require('./team-replay.cjs')({api, paths, place, setup, dt}, frames, +process.argv[team+1]);
  const start = frames.find(f => f.heat === 5 && f.units.length);
  assert(start && start.paths === paths.length, 'Expected a Campos five-star recording on this graph');
  const run = frames.filter(f => f.pursuit === start.pursuit && f.time >= start.time);
  if (process.argv.includes('--solo-sight')) return require('./solo-sight.cjs')({api,setup},run);
  const assisted = process.argv.includes('--solo-air');
  const cooling = process.argv.includes('--cooling');
  const focused = process.argv.includes('--solo-cases');
  const recovery = process.argv.includes('--solo-recovery');
  if (recovery) assert(!focused && start.solo && run.at(-1).time - start.time >= 317, 'Expected the full solo replay');
  const evasion = process.argv.includes('--solo-evasion');
  const contra = process.argv.includes('--solo-contraflow');
  const windows = evasion ? [{begin:382.23,end:Infinity}] : contra ? [378.23,382.23,384.73].map(begin => ({begin,end:402})) : focused ? [
    {begin:13.48, end:18.48, expected:1214, wrong:4850},
    {begin:13.98, end:18.48, expected:1214, wrong:4850},
    {begin:107.98, end:114.98, expected:1714, wrong:1712},
    {begin:208.48, end:214.48, expected:1967, wrong:1968}
  ] : [{begin:0, end:Infinity}];
  // The original pursuit can go cold before junction 486. Also approach it from the same road with one fresh dispatch.
  if (recovery) windows.push({begin:177.98, end:214.48, junction:true});
  const soloModes = assisted || cooling || evasion || contra || focused || recovery || process.argv.includes('--solo') ? [true] : process.argv.includes('--team') ? [false] : [false, true];
  let relayed = false;
  for (const {begin,end,expected,wrong,junction} of windows) for (const solo of soloModes) for (const traffic of [false, true]) {
    const samples = run.filter(f => f.time-run[0].time >= begin-0.01 && f.time-run[0].time <= end+0.01);
    const start = samples[0];
    assert(samples.length > 1);
    if (contra) assert(start.solo && samples.some(f=>f.contraflow && f.units[0]?.path===1262));
    const playerType = Object.hasOwn(api.CONFIG.VEHICLES, start.playerType) ? start.playerType : 'sedan';
    const {ctx, police, player} = setup(0, playerType);
    const recorder = new api.PoliceRecorder();
    // Keep the pilot's reaction and following parameters identical when adding civilian meshes or air support.
    const pilotRandom = Math.random;
    Math.random = api.mulberry32(0xc17);
    const flight = assisted ? require('./pilot-air.cjs')(api,police) : null;
    recorder.mode = assisted ? 'solo-air' : solo ? 'solo' : 'team';
    police.setRecorder(recorder);
    if (solo && start.solo) {
      if (!begin || junction) police.report(start.player[0], start.player[1]);
      police.startPilot = false;
    }
    ctx.patrol = true;
    ctx.playerBaseTop = start.playerBaseTop;
    police.deps.hidden = (x,z) => Math.hypot(x-player.pos.x,z-player.pos.y)>88;
    const civilians = [];
    if (traffic && focused) {
      const unit = start.units[0];
      civilians.push({lane:paths[unit.path], s:unit.station-13, car:new api.Vehicle('traffic','sedan',0)});
    }
    if (traffic) {
      const ids = new Set(samples.map(f => f.target));
      if (contra || evasion) ids.add(1239);
      for (const id of ids) {
        const lane = paths[id];
        if (lane?.kind !== 'lane' || lane.length <= 40) continue;
        for (let s = Math.min(45, lane.length*0.4); s < lane.length - 12; s += 95) {
          civilians.push({lane, s, car:new api.Vehicle('traffic','sedan',0)});
        }
      }
    }
    const routes = new Map(civilians.map(v => [v.car, v]));
    ctx.traffic = {
      enabled: traffic,
      forecast(car,time) {
        const v = routes.get(car);
        if (!v) return;
        v.forecast ??= new api.TrafficForecast();
        v.forecast.update(car, v, paths, time);
        return v.forecast;
      }
    };
    ctx.forEachVehicleInto = (x,z,out,r) => {
      const add = c => { const d=Math.hypot(c.pos.x-x,c.pos.y-z); if (d>0 && d<r) out.push(c); };
      add(player);
      for (const {car} of police.list) add(car);
      for (const {car} of civilians) add(car);
    };
    Math.random = pilotRandom;
    let units = start.units;
    if (junction) {
      place(player,paths[1240],0,13,true);
      units = [{...start.units[0], x:player.pos.x, z:player.pos.y, heading:player.angle,
        path:1240, station:0, speed:13, steer:0, flags:['via'], next:-1}];
    }
    for (const u of units) {
      const lane = paths[u.path];
      const k = place(player,lane,u.station,u.speed);
      police.makeCop(u.x,u.z,lane,u.station,k,5);
      const sc = police.list.at(-1);
      const c = sc.car;
      assert.deepEqual(api.factorySpec(c.type,c.spec),c.spec,'Police replay must use the Organic City balance');
      if (solo && start.solo) {
        sc.next = u.next;
        sc.mode = u.mode;
        sc.direct = u.flags.includes('direta');
        sc.trackingRoad = sc.direct;
        sc.onRail = !sc.direct && (!(contra || evasion) || u.flags.includes('via'));
        if (contra || evasion) sc.seenAge = u.seenAge ?? Infinity;
        c.steer = u.steer;
      }
      c.angle = u.heading;
      c.speed = u.speed;
      c.vel.set(Math.sin(c.angle)*c.speed,Math.cos(c.angle)*c.speed);
    }
    const waves = evasion || cooling ? new api.WaveHeat({player, state:'PLAYING', onFoot:false}, {}, {}, {}, {}, police, {}, {}) : null;
    waves?.devSetWanted(5,start.player[0],start.player[1]);
    let cold = false, escaped = false, lastSight = -1;
    const visited = new Set();
    let turns=0, lastGap, pilot, slow=0, opposite=0, rejoined=false, longest=0, clock=0;
    let recovered=0, totalGap=0, reassessed=0, worstHit=0;
    const exits = new Set();
    let hits=0, near=0, closest=Infinity, maxUnits=0, i=0, contact=0, flank=0, trafficSeen=0;
    const walls = police.driver.hitWorld, resolve = walls.resolve.bind(walls);
    walls.resolve = (...args) => {
      const impact = resolve(...args);
      if (impact>0) hits++;
      worstHit=Math.max(worstHit, impact);
      if (impact>0 && process.argv.includes("--trace")) console.log("impact",ctx.time-start.time,impact,police.list[0].path);
      return impact;
    };
    for (let tick=0;;tick++) {
      const elapsed = tick*dt;
      ctx.time = start.time+elapsed;
      while (samples[i+1]?.time<=ctx.time) i++;
      const a=samples[i], b=samples[i+1];
      if (!b || a.heat<=0) break;
      const u=(ctx.time-a.time)/(b.time-a.time);
      const lerp = k => a.player[k]+u*(b.player[k]-a.player[k]);
      player.pos.set(lerp(0),lerp(1));
      player.angle=a.heading+u*Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading));
      player.speed=lerp(2);
      player.vel.set(Math.sin(player.angle)*player.speed,Math.cos(player.angle)*player.speed);
      player.steer=a.steer;
      player.drifting=a.drifting;
      api.updateVehicleSupport(player);
      for (const v of civilians) {
        v.s += dt * 8;
        while (v.s >= v.lane.length && v.lane.succ.length) {
          const next = paths[v.lane.prefer[0] ?? v.lane.succ[0]];
          assert(v.lane.length > 0 && next);
          v.s -= v.lane.length;
          v.lane = next;
        }
        v.path = v.lane.id;
        v.next = v.lane.prefer[0] ?? v.lane.succ[0] ?? -1;
        v.red = false;
        v.seg = place(v.car, v.lane, Math.min(v.s, v.lane.length), v.s < v.lane.length ? 8 : 0);
      }
      if (solo && police.deps.esc().wave !== a.wave) {
        const wave = api.escalationFor(a.wave);
        police.deps.esc = () => wave;
      }
      ctx.heat = solo ? waves?.heat ?? 5 : a.heat;
      if (!solo && a.heli) police.sense.observe(player,dt,false);
      const { anchor } = police.sense;
      const lastX = anchor.x, lastZ = anchor.y;
      police.update(dt,ctx);
      const sent = flight?.check(ctx,recorder,dt);
      if (solo && !sent && police.list[0]?.seenAge !== 0 && !ctx.onFoot) {
        assert.equal(anchor.x,lastX,'Lost sight but the pursuit target moved');
        assert.equal(anchor.y,lastZ,'Lost sight but the pursuit target moved');
        assert(police.sense.anchorAge > 0);
      }
      police.navigation.field.pump(Infinity);
      maxUnits=Math.max(maxUnits,police.list.length);
      const gap=Math.min(...police.list.map(sc=>sc.car.pos.distanceTo(player.pos)));
      if (solo && tick%60===0 && process.argv.includes('--trace')) {
        const u=recorder.latest.units[0];
        console.log(elapsed,Math.round(gap),u.path,police.navigation.field.target,
          Math.round(u.speed*3.6),Math.round(u.target*3.6),u.route.meters,u.flags,u.limits.at(-1)?.cause);
      }
      closest=Math.min(closest,gap);
      if (gap<50) near+=dt;
      if (police.list.some(sc=>!sc.seenAge)) contact+=dt;
      if (police.navigation.flank.unit) flank+=dt;
      if (police.list.some(sc=>civilians.some(({car})=>sc.car.pos.distanceTo(car.pos)<20))) trafficSeen+=dt;
      if (solo) {
        assert.equal(police.list.length,1);
        const sc=police.list[0];
        visited.add(sc.path);
        if (contra) {
          if (sc.onRail && sc.path === 1260) rejoined=true;
          if (sc.trace.limits.some(l=>l.cause==='contramão')) opposite+=dt;
          clock = !sc.direct && !sc.onRail && sc.want<=6.01 ? clock+dt : 0;
          longest = Math.max(longest,clock);
          if (clock>0) slow+=dt;
        }
        if (waves) {
          if (!sc.seenAge) lastSight = elapsed;
          police.escalation = api.escalationFor(a.wave);
          const seen = waves.updateEvasion(dt,player.pos.x,player.pos.y,true);
          waves.updateCooling(dt,seen);
          escaped = waves.heat === 0;
        }
        if (recovery && police.trailCold()) {
          cold = true;
          assert(!police.navigation.field.valid && !police.hasContact());
        }
        if (junction) {
          totalGap+=gap*dt;
          if (tick%15===0) reassessed+=recorder.latest.units[0].events.filter(e=>e.includes('rota crescente')).length;
          if (begin+elapsed>=175 && begin+elapsed<184) exits.add(sc.path);
          if (begin+elapsed>=182 && begin+elapsed<198) {
            if (gap<50 && !sc.seenAge) recovered+=dt;
            assert(!sc.turnSide, 'Unexpected U-turn during catch-up');
          }
        }
        if (sc.turnSide) turns++;
        lastGap=gap;
        pilot ??= sc.car;
        assert.equal(sc.car,pilot);
        assert.equal(recorder.latest.solo,true);
        assert.equal(recorder.latest.units.length,1);
        assert(!sc.pitArmed && !sc.boxing && !sc.support && !police.roadblock.close && !police.driver.interception.unit);
        if (escaped) break;
      }
    }
    assert(Number.isFinite(closest));
    if (flight) {
      const result = flight.summary();
      console.log(JSON.stringify({begin,traffic,near,contact,...result}));
      if (evasion) {
        assert(result.locked > 0);
        assert(recorder.snapshot().frames.some(f=>f.air?.loss));
        if (result.exclusive === 0) assert.equal(result.count,0,'Ground vision takes priority');
        else {
          assert(result.count > 0 && recorder.snapshot().frames.some(f=>f.air?.report && f.air?.loss));
          relayed = true;
        }
      }
    }
    if (solo) {
      ctx.heat = 0;
      police.update(dt,ctx);
      assert.equal(recorder.latest.heat,0);
      police.setRecorder(undefined);
      assert.equal(police.navigation.solo,false);
      if (flight) assert.equal(police.deps.air.pos,null);
    }
    if (recovery && !junction) {
      assert(contact > 0 && cold, 'Expected visual pursuit followed by loss of the trail');
      assert.equal(hits,0);
    }
    if (junction) {
      console.log(JSON.stringify({traffic,exits:[...exits],recovered,meanGap:totalGap/(ctx.time-start.time),lastGap,worstHit,reassessed}));
      assert(exits.has(5569) && !exits.has(5568), 'Expected the road joining the player at junction 486');
      assert(recovered>10, 'Pilot must sustain contact after reacquisition');
      assert(visited.has(1967) && !visited.has(1968));
      assert.equal(hits,0);
    }
    if (waves) {
      console.log(JSON.stringify({traffic,near,contact,elapsed:ctx.time-start.time,lastSight,unseen:waves.unseen,escaped,hits,trafficSeen,lastGap}));
      if (evasion) {
        assert(lastSight > 0 && escaped && waves.unseen > 10);
        assert.equal(hits,0);
      }
      if (traffic) assert(trafficSeen > 0);
    } else if (contra) {
      console.log(JSON.stringify({begin,traffic,visits:[...visited],turns,hits,worstHit,lastGap,trafficSeen,slow,longest,opposite,rejoined}));
      assert(rejoined, 'Expected to recover the forward carriageway through the opening');
      assert.equal(turns,0);
      assert.equal(hits,0);
      assert(longest < 1, 'Pilot stalled in off-road recovery on a paved lane');
      if (begin === 378.23) assert.equal(opposite,0);
      else {
        assert(opposite > 0, 'Expected to follow the opposing lane');
        assert(lastGap < 500, 'Pilot lost too much ground at the median');
      }
      if (traffic) assert(trafficSeen > 0);
    } else if (focused) {
      console.log(JSON.stringify({begin,traffic,visits:[...visited],turns,hits,lastGap,trafficSeen}));
      assert(visited.has(expected) && !visited.has(wrong), 'Pilot must follow the recorded exit');
      assert.equal(turns,0);
      assert.equal(hits,0);
      if (traffic) assert(trafficSeen > 0);
    }
    else console.log(JSON.stringify({solo,traffic,cars:civilians.length,maxUnits,closest,near,contact,hits,flank,trafficSeen}));
  }
  if (assisted && evasion) assert(relayed, 'Expected genuine aerial-only reports');
};
