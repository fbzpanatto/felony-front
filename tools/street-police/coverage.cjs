const assert = require('node:assert/strict');

// REC 31.88, three closest cruisers, player samples every half second.
const units = [[6295.30,-47574.45,2.470,19.20],[6267.88,-47560.49,1.660,23.63],[6244.73,-47560.28,-4.868,27.68]];
const trace = [[6302.79,-47586.16],[6309.68,-47587.5],[6315.25,-47585.34],[6318.57,-47580.78],
  [6320.23,-47574.78],[6320.02,-47568.04],[6318.01,-47561.10],[6314.58,-47553.97],
  [6309.81,-47546.89],[6303.89,-47539.77],[6297.27,-47532.22],[6291.18,-47522.99],
  [6285.56,-47512.21],[6279.99,-47500.24]];

module.exports = function coverage({api,paths,setup,place,dt}) {
  for (const traffic of [false,true]) {
    const {player,police,ctx} = setup(0);
    ctx.heat = 5;
    const sedan = new api.Vehicle('traffic','sedan',0);
    for (const [x,z,angle,speed] of units) {
      const hit = {}, dx = Math.sin(angle), dz = Math.cos(angle);
      assert(api.nearestOnPaths(police.navigation.graph,x,z,false,10,dx,dz,hit));
      police.makeCop(x,z,paths[hit.path],hit.s,hit.seg,5);
      const car = police.list.at(-1).car;
      car.angle = angle;
      car.speed = speed;
      car.vel.set(dx,dz).multiplyScalar(speed);
      api.updateVehicleSupport(car);
    }
    // Resume the observed team assignment until its next tactical update.
    police.list.forEach((sc,i) => { sc.support = i+1; sc.wing = [0,-1,1][i]; });
    police.team.timer = 0.1;
    const approach = paths[police.list[0].path];
    const third = police.list[2];
    police.spawnTimer = 100;
    ctx.forEachVehicleInto = (x,z,out,r=24) => {
      for (const v of [player,...police.deps.cops]) if (v.pos.distanceTo({x,y:z}) < r) out.push(v);
      if (traffic && sedan.pos.distanceTo({x,y:z}) < r) out.push(sedan);
    };
    let held = 0, hits = 0, conflicts = 0, turns = 0;
    const walls = police.driver.hitWorld, resolve = walls.resolve.bind(walls);
    walls.resolve = (...args) => {
      const impact = resolve(...args);
      if (impact > 0) hits++;
      return impact;
    };
    for (let tick=0; tick*dt*2<trace.length-1; tick++) {
      const t=tick*dt*2, i=Math.floor(t), [x,z]=trace[i], [nx,nz]=trace[i+1];
      player.vel.set(nx-x,nz-z).multiplyScalar(2);
      player.pos.set(x,z).addScaledVector(player.vel,(t-i)/2);
      player.angle = Math.atan2(nx-x,nz-z);
      player.speed = player.vel.length();
      api.updateVehicleSupport(player);
      if (traffic) place(sedan,approach,Math.min(approach.length-1,12+t*2),12+t*2 >= approach.length-1 ? 0 : 4);
      ctx.time += dt;
      police.update(dt,ctx);
      if (third.coverExit >= 0) {
        held += dt;
        if (third.direct || third.turnSide || third.pitArmed || third.boxing || police.driver.interception.unit === third) conflicts++;
      }
      if (third.turnSide) turns++;
    }
    const gap = third.car.pos.distanceTo(player.pos);
    console.log({traffic,held,hits,conflicts,turns,gap});
    assert(held > 3 && !turns && !hits && !conflicts && gap < 100);
  }
};
