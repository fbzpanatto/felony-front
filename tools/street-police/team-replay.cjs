// node tools/street-police/campos.cjs --release --replay <file> --recorded-team <pursuit> [--from <seconds>]
const assert = require('node:assert/strict');

module.exports = function replay({api, paths, place, setup, dt}, frames, pursuit) {
  const run = frames.filter(f => f.pursuit === pursuit && f.mode === 'team');
  const offset = process.argv.indexOf('--from');
  const begin = offset < 0 ? 0 : Number(process.argv[offset+1]);
  const samples = run.filter(f => f.time - run[0].time >= begin - 0.01);
  const start = samples[0];
  assert(samples.length > 1 && start.heat === 5 && start.units.length, 'Expected a five-star team pursuit');
  const index = process.argv.indexOf('--seeds');
  const seeds = index < 0 ? [0xc17, 17, 31] : process.argv[index+1].split(',').map(Number);
  assert(seeds.length && seeds.every(Number.isSafeInteger));
  for (const seed of seeds) {
    for (const traffic of [true, false]) simulate(seed, traffic);
  }

  function simulate(seed, traffic) {
    const {ctx, police, player} = setup(0, start.playerType);
    const recorder = new api.PoliceRecorder();
    recorder.mode = 'team';
    police.setRecorder(recorder);
    ctx.patrol = true;
    ctx.playerBaseTop = police.navigation.playerTop = start.playerBaseTop;
    police.deps.hidden = (x,z) => Math.hypot(x-player.pos.x,z-player.pos.y) > 88;
    police.report(start.anchor[0], start.anchor[1]);
    for (const u of start.units) {
      const lane = paths[u.path];
      assert(lane && lane.edgeId === u.edge && lane.kind === u.kind, 'Recording starts outside the Campos graph');
      const k = place(player, lane, u.station, u.speed);
      police.deps.classRoll = () => u.type === 'swat' ? 0.5 : u.type === 'interceptor' ? 0 : 0.999;
      police.makeCop(u.x,u.z,lane,u.station,k,5);
      const sc = police.list.at(-1), c = sc.car;
      assert.equal(c.type,u.type);
      sc.next = u.next;
      sc.mode = u.mode;
      sc.onRail = u.flags.includes('via');
      sc.direct = u.flags.includes('direta');
      sc.queueRecovery = u.flags.includes('fila');
      sc.seenAge = u.seenAge ?? Infinity;
      c.steer = u.steer;
      move(c,u,u,0);
    }
    police.deps.classRoll = () => Math.random();
    Math.random = api.mulberry32(seed);
    const pool = new Map(), civilians = [], nearby = [];
    ctx.traffic = {enabled:traffic};
    ctx.forEachVehicleInto = (x,z,out,r) => {
      for (const c of nearby) if (Math.hypot(c.pos.x-x,c.pos.y-z) <= r) out.push(c);
    };
    const graphics = {impact(){},sparks(){},debris(){},explosion(){},addShake(){}};
    const collisions = new api.VehicleCollisions({player},{},ctx,{},graphics,{crash(){}},
      {list:()=>police.deps.cops},{list:()=>civilians,panicNear(){}},{},()=>({}));
    let i=0, near=0, pair=0, contact=0, far=0, peak=0, hard=0, damage=0, conflicts=0;
    let scrapes=0, speedLoss=0;
    const walls = police.driver.hitWorld, resolve = walls.resolve.bind(walls);
    walls.resolve = (car, ...args) => {
      const vx=car.vel.x, vz=car.vel.y, heading=car.angle;
      const impact = resolve(car, ...args);
      if (impact > 2) {
        const before=Math.hypot(vx,vz), after=car.groundSpeed();
        const n=car.wallNormal, normal=Math.abs(n.x*Math.sin(heading)+n.y*Math.cos(heading));
        const shallow=Math.sin(Math.PI/9);
        const aligned=vx*car.vel.x+vz*car.vel.y >= before*after*Math.cos(Math.PI/9);
        if (normal <= shallow && impact <= before*shallow && after >= before*0.9 && aligned) scrapes++;
        else hard++;
        speedLoss+=Math.max(0,before-after);
      }
      return impact;
    };
    const hp = () => police.list.reduce((sum,sc) => sum + sc.car.hp,0);
    for (let tick=0; offset < 0 || tick*dt < 10; tick++) {
      ctx.time = start.time + tick*dt;
      while (samples[i+1]?.time <= ctx.time) i++;
      const a=samples[i], b=samples[i+1];
      if (!b || a.heat <= 0) break;
      const t = (ctx.time-a.time)/(b.time-a.time);
      move(player, pose(a), pose(b), t);
      player.steer = a.steer;
      player.drifting = a.drifting;
      civilians.length = 0;
      if (traffic) for (const v of a.traffic) {
        if (!pool.has(v.id)) pool.set(v.id,new api.Vehicle('traffic',v.type,0));
        const c = pool.get(v.id);
        move(c,v,b.traffic.find(o=>o.id===v.id) ?? v,t);
        c.parked = v.parked;
        civilians.push(c);
      }
      nearby.length = 0;
      nearby.push(player,...civilians,...police.deps.cops);
      ctx.heat = a.heat;
      police.deps.esc = () => api.escalationFor(a.wave);
      if (a.heli) police.sense.observe(player,dt,false);
      police.update(dt,ctx);
      police.navigation.field.pump(Infinity);
      // The player's trajectory is fixed. Only simulate impacts among the other vehicles.
      collisions.buildAllVehicles();
      collisions.grid.clear();
      collisions._allVehicles.shift();
      for (const car of collisions._allVehicles) collisions.grid.insert(car,car.pos.x,car.pos.y);
      const health = hp();
      collisions.collideVehicles(dt);
      collisions.separateVehicles();
      damage += health-hp();
      const units=police.list;
      peak=Math.max(peak,units.length);
      assert(peak<=8);
      const gaps=units.map(sc=>sc.car.pos.distanceTo(player.pos));
      assert(gaps.every(Number.isFinite));
      if (Math.min(...gaps)<50) near+=dt;
      if (gaps.filter(d=>d<50).length>=2) pair+=dt;
      if (Math.min(...gaps)>150) far+=dt;
      if (units.some(sc=>sc.seenAge===0)) contact+=dt;
      const wing=police.navigation.flank.unit;
      if (wing && (wing.pitArmed || wing.boxing || police.driver.interception.unit===wing)) conflicts++;
    }
    console.log(JSON.stringify({seed,traffic,begin,peak,near,pair,far,contact,scrapes,hard,speedLoss,damage,conflicts},
      (_,v)=>typeof v==='number'?+v.toFixed(2):v));
    assert.equal(conflicts,0);
  }

  function pose(f) {
    return {x:f.player[0],z:f.player[1],speed:f.player[2],heading:f.heading};
  }

  function move(c,a,b,t) {
    c.pos.set(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
    const turn = b.heading-a.heading;
    c.angle = a.heading+t*Math.atan2(Math.sin(turn),Math.cos(turn));
    c.speed = a.speed+(b.speed-a.speed)*t;
    c.vel.set(Math.sin(c.angle)*c.speed,Math.cos(c.angle)*c.speed);
    api.updateVehicleSupport(c);
  }
};
