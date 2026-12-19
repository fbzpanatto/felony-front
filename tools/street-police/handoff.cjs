// node tools/street-police/campos.cjs --release --handoff
const assert = require('node:assert/strict');

module.exports = function handoff({api, paths, setup, place, dt}) {
  const sections = [[941,130],[941,190],[941,240],[941,290],[941,340],[941,390],
    [37,225],[1210,245],[1235,140],[1241,205],[1289,125],[1309,515]];
  for (const traffic of [false, 'sedan', 'truck']) {
    const results = [];
    for (const [edge,start] of sections) {
      const lane = paths.find(p => p.edgeId === 'campos|'+edge && p.kind === 'lane');
      assert(lane?.length > start+155);
      for (const spacing of [12,18,24]) results.push(run(lane, start, spacing, traffic));
    }
    const total = key => results.reduce((sum, r) => sum + Number(r[key]), 0);
    console.log({traffic,runs:results.length, promoted:total('promoted'), passed:total('passed'),
      clean:total('clean'), otherPassed:total('otherPassed'), conflicts:total('conflicts')});
    assert.equal(total('conflicts'),0);
    assert(total('promoted') > 0 && total('clean') > 0, 'Expected leadership changes and physical passes without damage');
  }

  function run(lane, start, spacing, traffic) {
    const {ctx, police, player} = setup(0);
    ctx.heat = 5;
    police.spawnTimer = 100;
    place(player,lane,start+23,18);
    police.report(player.pos.x,player.pos.y);
    const civil = new api.Vehicle('traffic',traffic || 'sedan',0);
    for (let i=0; i<5; i++) {
      const s = start-i*spacing, k = place(civil,lane,s,18);
      police.makeCop(civil.pos.x,civil.pos.y,lane,s,k,5);
      place(police.list[i].car,lane,s,18);
    }
    const [lead,second] = police.list;
    const cars = police.deps.cops, civilians = [];
    const street = new api.StreetTraffic({
      graph: police.deps.graph, city: police.deps.city, sensors: new api.TrafficSensors(),
      cars: civilians, graphics: { inView: () => false, sparks() {} },
      audio: { horn() {} }, inView: () => true,
    });
    ctx.isActiveVehicle = v => v===player || cars.includes(v) || civilians.includes(v);
    ctx.forEachVehicle = (x,z,visit,r) => {
      for (const c of [player,...cars,...civilians]) if (Math.hypot(c.pos.x-x,c.pos.y-z) <= r) visit(c);
    };
    ctx.forEachVehicleInto = (x,z,out,r) => ctx.forEachVehicle(x,z,c=>out.push(c),r);
    ctx.traffic = {enabled:!!traffic, forecast:(car,time)=>street.forecast(car,time)};
    const gfx = {impact(){},sparks(){},debris(){},explosion(){},addShake(){}};
    const physics = new api.VehicleCollisions({player},{},ctx,{},gfx,{crash(){}},
      {list:()=>cars},{list:()=>civilians,panicNear(){}},{},()=>({}));
    let promoted=false, passed=false, clean=false, otherPassed=false, conflicts=0;
    const hit = lead.car, runner = second.car, initial = runner.hp;
    for (let tick=0; tick*dt<6; tick++) {
      ctx.time=tick*dt;
      place(player,lane,start+23+ctx.time*18,18);
      if (tick === 24) {
        assert(hit.groundSpeed() > 12);
        if (traffic) {
          const station = start+7.8+hit.halfLen+civil.halfLen;
          const k = place(civil,lane,station,0);
          civil.pos.copy(hit.pos).addScaledVector(hit.vel,(hit.halfLen+civil.halfLen-0.1)/hit.groundSpeed());
          civil.angle=hit.angle;
          api.updateVehicleSupport(civil);
          civilians.push(civil);
          civil.cruise=8;
          civil.temper=0.4;
          street.bind(civil,street.register(civil),lane.id,station,k);
        } else {
          hit.applyImpulse(-hit.vel.x*hit.mass,-hit.vel.y*hit.mass,hit.groundSpeed());
        }
      }
      if (traffic && tick>24) {
        street.index();
        assert(!street.step(civil,dt,ctx));
      }
      police.update(dt,ctx);
      assert(cars.length <= 8);
      physics.buildAllVehicles();
      physics.grid.clear();
      // Keep the recorded player line independent of the pileup.
      assert.equal(physics._allVehicles.shift(),player);
      for (const car of physics._allVehicles) physics.grid.insert(car,car.pos.x,car.pos.y);
      physics.collideVehicles(dt);
      physics.separateVehicles();
      if (tick<=24) continue;
      if (second.support===1 && lead.support!==1) promoted=true;
      const ahead = c => c.pos.distanceTo(player.pos) + c.halfLen + hit.halfLen < hit.pos.distanceTo(player.pos) &&
        (c.pos.x-hit.pos.x)*Math.sin(c.angle)+(c.pos.y-hit.pos.y)*Math.cos(c.angle) > c.halfLen+hit.halfLen;
      if (!passed && ahead(runner)) {
        passed=true;
        clean=runner.hp===initial;
      }
      if (cars.some(c=>c!==hit && c!==runner && ahead(c))) otherPassed=true;
      if (police.list.filter(u=>u.support===1).length>1 || police.list.some(u=>u.passing && (u.boxing || u.pitArmed || u.turnSide))) conflicts++;
    }
    if (process.argv.includes('--details')) console.log({edge:lane.edgeId,start,spacing,traffic,promoted,passed,clean,otherPassed,conflicts});
    return {promoted,passed,clean,otherPassed,conflicts};
  }
};
