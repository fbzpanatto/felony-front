const assert = require('node:assert/strict');

// Player samples at one-second intervals, starting at REC 216 in Campos.
const trace = [
  [4837.64,-45473.48],[4838.85,-45467.27],[4842.55,-45460.94],[4844.86,-45452.56],
  [4846.30,-45442.48],[4848.68,-45432.14],[4854.37,-45423.22],[4862.18,-45413.70],
  [4869.03,-45401.48],[4877.04,-45388.09],[4886.40,-45373.89]
];

module.exports = function parallel({ api, paths, setup, place, dt }) {
  const approach = paths.find(p => p.kind === 'lane' && Math.hypot(p.xs.at(-1)-4853,p.zs.at(-1)+45490)<1);
  const turn = Array.from(approach.succ, id => paths[id]).find(p => Math.hypot(p.xs.at(-1)-4838,p.zs.at(-1)+45485)<1);
  const exit = paths[turn.succ[0]];
  const parallel = paths.find(p => p.kind === 'lane' && Math.hypot(p.xs[0]-4848,p.zs[0]+45487)<1);
  assert(exit && parallel && exit !== parallel);
  for (const traffic of [false,true]) {
    checkReserve(traffic);
    const { player, police, ctx } = setup(0);
    const sedan = new api.Vehicle('traffic','sedan',0);
    ctx.heat = 5;
    ctx.forEachVehicleInto = (x,z,out,r=24) => {
      if (player.pos.distanceTo({x,y:z}) < r) out.push(player);
      if (traffic && sedan.pos.distanceTo({x,y:z}) < r) out.push(sedan);
    };
    const at = approach.length - 59.5;
    const seg = place(player,approach,at,0);
    police.makeCop(4883.694,-45438.471,approach,at,seg,5);
    police.spawnTimer = 100;
    const unit = police.list[0], car = unit.car;
    car.angle = 3.681;
    car.speed = 36.226;
    car.vel.set(Math.sin(car.angle),Math.cos(car.angle)).multiplyScalar(car.speed);
    const field = police.navigation.field, build = field.build.bind(field);
    field.build = (id,s) => build(id,s,Infinity);
    let wrongRoad = false, manualTurn = false, entered = false, conflicts = 0;
    for (let tick=0; tick*dt<10; tick++) {
      const t = tick*dt;
      follow(player,trace,t);
      if (traffic) place(sedan,parallel,2+8*t,8);
      ctx.time += dt;
      police.update(dt,ctx);
      wrongRoad ||= unit.path === parallel.id;
      manualTurn ||= !!unit.turnSide;
      entered ||= unit.path === exit.id;
      if (unit.turnSide && (unit.direct || unit.onRail || unit.pitArmed || unit.boxing)) conflicts++;
    }
    const gap = car.pos.distanceTo(player.pos);
    console.log({traffic,wrongRoad,manualTurn,entered,conflicts,gap});
    assert(!wrongRoad && !manualTurn && entered && !conflicts && gap < 60);
  }

  function follow(player,samples,t) {
    const i=Math.floor(t), [x,z]=samples[i], [nx,nz]=samples[i+1];
    player.vel.set(nx-x,nz-z);
    player.pos.set(x,z).addScaledVector(player.vel,t-i);
    player.angle = Math.atan2(nx-x,nz-z);
    player.speed = player.vel.length();
    api.updateVehicleSupport(player);
  }

  function checkReserve(traffic) {
    const { player, police, ctx } = setup(0);
    const sedan = new api.Vehicle('traffic','sedan',0);
    ctx.heat = 5;
    police.deps.esc = () => api.escalationFor(14);
    const positions = [
      [5338.49,-44799.34,2.55,19.13], [4905.94,-45340.18,6.85,14.28], [4895.14,-45356.06,6.9,15.63],
      [4883.56,-45372,0.63,16.71], [4894.73,-45419.63,3.69,15.51], [4834.02,-45517.12,0.18,20.64],
      [4836.14,-45536.8,-2.99,38.59], [4830.13,-45537.21,0.19,26.51], [4877.71,-45600.33,-0.24,19.51],
      [4839.28,-45625.64,-0.27,21.39], [4843.09,-45643.94,6.13,19.69], [4836.06,-45697.16,12.9,16.13],
      [4888.76,-45820.33,12.83,38.59], [4973.72,-45968.67,4.81,17.96], [4911.37,-45990.5,3.42,18.32]
    ];
    for (const [x,z,angle,speed] of positions) {
      const hit = {}, dx = Math.sin(angle), dz = Math.cos(angle);
      assert(api.nearestOnPaths(police.navigation.graph,x,z,false,12,dx,dz,hit));
      police.makeCop(x,z,paths[hit.path],hit.s,hit.seg,5);
      const car = police.list.at(-1).car;
      car.angle = angle;
      car.speed = speed;
      car.vel.set(dx,dz).multiplyScalar(speed);
      api.updateVehicleSupport(car);
    }
    const samples = [[5347.95,-44829.44],[5352.12,-44850.71],[5360.37,-44869.76],[5374.4,-44876.66],
      [5389.7,-44875.01],[5403.37,-44877.5],[5412.02,-44886.51],[5425.75,-44893.32],[5443.08,-44898.33]];
    const original = police.list.slice();
    const field = police.navigation.field, build = field.build.bind(field);
    field.build = (id,s) => build(id,s,Infinity);
    ctx.forEachVehicleInto = (x,z,out,r=24) => {
      for (const v of [player,...police.deps.cops]) if (v.pos.distanceTo({x,y:z}) < r) out.push(v);
      if (traffic && sedan.pos.distanceTo({x,y:z}) < r) out.push(sedan);
    };
    police.deps.hidden = (x,z) => Math.hypot(x-player.pos.x,z-player.pos.y)>85;
    for (let tick=0; tick*dt<samples.length-1; tick++) {
      const t = tick*dt;
      follow(player,samples,t);
      if (traffic) place(sedan,exit,800+t*12,12);
      ctx.time += dt;
      police.sense.observe(player,dt,false);
      police.update(dt,ctx);
      if (tick<110) assert.equal(police.list.length,15);
    }
    assert.equal(police.list.length,16);
    assert(original.every(unit => police.list.includes(unit)));
    console.log({traffic, reserve: police.list.length - original.length});
  }
};
