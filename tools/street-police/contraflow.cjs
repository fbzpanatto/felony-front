const assert = require('node:assert/strict');

// REC 110.13–119.13, one sample per second.
const trace = [
  [5438.92,-46743.03],[5416.05,-46716.15],[5393.07,-46686.29],[5366.91,-46654.97],
  [5338.12,-46619.66],[5307.44,-46581.56],[5276.25,-46544.11],[5243.48,-46508.99],
  [5212.32,-46473],[5181.34,-46436.94]
];

module.exports = function contraflow({api,paths,setup,place,dt}) {
  const straight = paths.find(p=>p.kind==='lane' && Math.hypot(p.xs[0]-5360,p.zs[0]+46656)<1);
  const approach = paths.find(p=>p.kind==='lane' && Math.hypot(p.xs.at(-1)-5387,p.zs.at(-1)+46688)<1);
  const through = Array.from(approach.succ,id=>paths[id]).find(p=>p.succ.includes(straight.id));
  for (const traffic of [false,true]) {
    const {player,police,ctx} = setup(0);
    const sedan = new api.Vehicle('traffic','sedan',0);
    ctx.heat = 5;
    ctx.forEachVehicleInto = (x,z,out,r=24) => {
      if (player.pos.distanceTo({x,y:z}) < r) out.push(player);
      if (traffic && sedan.pos.distanceTo({x,y:z}) < r) out.push(sedan);
    };
    const hit = {}, angle = -.743;
    assert(api.nearestOnPaths(police.navigation.graph,5478.49,-46784.81,true,10,Math.sin(angle),Math.cos(angle),hit));
    police.makeCop(5478.49,-46784.81,paths[hit.path],hit.s,hit.seg,5);
    police.spawnTimer = 100;
    const unit = police.list[0], car = unit.car;
    ctx.playerBaseTop = 50.73 / unit.capScale;
    car.angle = angle;
    car.speed = 34.61;
    car.vel.set(Math.sin(angle),Math.cos(angle)).multiplyScalar(car.speed);
    api.updateVehicleSupport(car);
    let entered = false, detour = false, hits = 0;
    const walls = police.driver.hitWorld, resolve = walls.resolve.bind(walls);
    walls.resolve = (...args) => {
      const impact = resolve(...args);
      if (impact > 0) hits++;
      return impact;
    };
    for (let tick=0; tick*dt<trace.length-1; tick++) {
      const t=tick*dt, i=Math.floor(t), [x,z]=trace[i], [nx,nz]=trace[i+1];
      player.vel.set(nx-x,nz-z);
      player.pos.set(x,z).addScaledVector(player.vel,t-i);
      player.angle = Math.atan2(nx-x,nz-z);
      player.speed = player.vel.length();
      api.updateVehicleSupport(player);
      if (traffic) place(sedan,straight,4+t*14,14);
      ctx.time += dt;
      police.update(dt,ctx);
      detour ||= approach.succ.includes(unit.path) && unit.path !== through.id;
      entered ||= unit.path === straight.id;
    }
    const gap = car.pos.distanceTo(player.pos);
    console.log({traffic,entered,detour,hits,gap});
    assert(entered && !detour && !hits && gap < 150);
  }
};
