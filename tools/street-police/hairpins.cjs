// node tools/street-police/campos.cjs --release --hairpins [--six]
const assert = require('node:assert/strict');
const bends = [[2234,180],[2117,114],[2342,244],[655,480],[1848,208],[1957,190],
  [1552,106],[1831,804],[2667,1052],[2036,752],[203,472],[1350,416]];

// Stay on the same arm of the hairpin, even when the exit is closer across a wall.
function station(lane,car,previous) {
  let best=Infinity, result=previous;
  for (let i=0;i<lane.fx.length && lane.cum[i]<=previous+3;i++) {
    if (lane.cum[i+1]<previous-3) continue;
    const x=car.pos.x-lane.xs[i], z=car.pos.y-lane.zs[i];
    const d=Math.max(0,Math.min(lane.cum[i+1]-lane.cum[i],x*lane.fx[i]+z*lane.fz[i]));
    const distance=(x-d*lane.fx[i])**2+(z-d*lane.fz[i])**2;
    if (distance<best && Math.abs(lane.cum[i]+d-previous)<=3) {
      best=distance;
      result=lane.cum[i]+d;
    }
  }
  return result;
}

module.exports = function hairpins({api,paths,setup,place,dt}) {
  const count = process.argv.includes('--six') ? 6 : 8;
  let completed=0;
  for (const [id,at] of bends) {
    const lane = paths.find(p=>p.edgeId==='campos|'+id && p.kind==='lane');
    assert(lane && lane.length>at+52 && at-25>=(count-1)*10);
    for (const traffic of [true,false]) run(lane,at,traffic);
  }
  assert(completed>0,'Expected physical passes on the same road');

  function run(lane,at,traffic) {
    const {ctx,player,police} = setup(0);
    const start=at-25;
    ctx.heat=count===8 ? 5 : 4;
    ctx.patrol=true;
    police.spawnTimer=100;
    police.deps.esc=()=>api.escalationFor(5);
    place(player,lane,at,31/3.6);
    police.report(player.pos.x,player.pos.y);
    const civil=new api.Vehicle('traffic','sedan',0);
    for (let i=0;i<count;i++) {
      const s=start-i*10, k=place(civil,lane,s,11);
      police.makeCop(civil.pos.x,civil.pos.y,lane,s,k,ctx.heat);
      place(police.list[i].car,lane,s,11);
    }
    const leader=police.list[0], car=leader.car;
    const civilians=traffic ? [civil] : [];
    const street=new api.StreetTraffic({
      graph:police.deps.graph,city:police.deps.city,sensors:new api.TrafficSensors(),cars:civilians,
      graphics:{inView:()=>false,sparks(){}},audio:{horn(){}},inView:()=>true,
    });
    civil.cruise=6;
    civil.temper=0.4;
    const k=place(civil,lane,start+10,6);
    const state=traffic ? street.register(civil) : null;
    if (traffic) street.bind(civil,state,lane.id,start+10,k);
    const cars=[player,...civilians,...police.deps.cops];
    ctx.isActiveVehicle=v=>cars.includes(v);
    ctx.forEachVehicle=(x,z,visit,r)=>{
      for (const v of cars) if (Math.hypot(v.pos.x-x,v.pos.y-z)<=r) visit(v);
    };
    ctx.forEachVehicleInto=(x,z,out,r)=>ctx.forEachVehicle(x,z,c=>out.push(c),r);
    ctx.traffic={enabled:traffic,forecast:(v,time)=>street.forecast(v,time)};
    const gfx={impact(){},sparks(){},debris(){},explosion(){},addShake(){}};
    const physics=new api.VehicleCollisions({player},{},ctx,{},gfx,{crash(){}},
      {list:()=>police.deps.cops},{list:()=>civilians,panicNear(){}},{},()=>({}));
    let blocked=0,corner=0,near=0,passing=0,passed=false,passTicks=0,conflicts=0,hard=0;
    let s=start, civilianS=start+10, cleared=false, clearTicks=0, queue=0, teamHard=0, bendTicks=0;
    const health=()=>police.list.reduce((n,u)=>n+u.car.hp,0);
    const hp=car.hp, total=health();
    const walls=police.driver.hitWorld, resolve=walls.resolve.bind(walls);
    walls.resolve=(v,...args)=>{
      const impact=resolve(v,...args);
      if (impact>2) teamHard++;
      if (v===car && impact>2) hard++;
      return impact;
    };
    const passingSystem=police.passing, check=passingSystem.limitByLeader.bind(passingSystem);
    passingSystem.limitByLeader=(u,...args)=>{
      check(u,...args);
      if (u!==leader) return;
      if (u.passing) passing++;
      if (u.bendPass?.target) bendTicks++;
      if (passingSystem.scan.blocker!==civil) return;
      blocked++;
      if (u.cornering) corner++;
    };
    for (let tick=0;tick<360;tick++) {
      ctx.time=tick*dt;
      place(player,lane,at+ctx.time*31/3.6,31/3.6);
      if (traffic) {
        street.index();
        assert(!street.step(civil,dt,ctx));
      }
      police.update(dt,ctx);
      police.navigation.field.pump(Infinity);
      assert.equal(police.list.length,count);
      physics.buildAllVehicles();
      physics.grid.clear();
      assert.equal(physics._allVehicles.shift(),player);
      for (const v of physics._allVehicles) physics.grid.insert(v,v.pos.x,v.pos.y);
      physics.collideVehicles(dt);
      physics.separateVehicles();
      if (car.pos.distanceTo(player.pos)<20) near++;
      s=station(lane,car,s);
      if (police.list.filter(u=>u.car.speed<3).length>=3) queue++;
      for (const u of police.list) {
        assert(Number.isFinite(u.car.speed+u.car.pos.x+u.car.pos.y));
        if (u.passing && (u.turnSide || u.boxing || u.pitArmed || police.driver.interception.unit===u)) conflicts++;
        if (u.bendPass?.target && (u.threePoint.active || u.queueRecovery || police.navigation.flank.unit===u ||
            police.containment.front===u || u.mode!=='chase')) conflicts++;
      }
      if (!traffic) continue;
      civilianS=station(lane,civil,civilianS);
      clearTicks=s>civilianS+car.halfLen+civil.halfLen && car.speed>0 ? clearTicks+1 : 0;
      if (clearTicks>=30) cleared=true;
      const fx=lane.fx[state.seg], fz=lane.fz[state.seg];
      const dx=car.pos.x-civil.pos.x, dz=car.pos.y-civil.pos.y;
      const ahead=dx*fx+dz*fz>car.halfLen+civil.halfLen && Math.abs(dx*fz-dz*fx)<10 &&
        car.pos.distanceTo(player.pos)<civil.pos.distanceTo(player.pos) && Math.cos(car.angle-civil.angle)>0;
      passTicks=ahead ? passTicks+1 : 0;
      if (passTicks>=12) passed=true;
    }
    console.log(JSON.stringify({edge:lane.edgeId,count,traffic,blocked,corner,near,passing,passed,conflicts,hard,
      damage:hp-car.hp,teamDamage:total-health(),teamHard,queue,cleared,advance:s-start,bendTicks}));
    if (!traffic) assert.equal(bendTicks,0);
    if (cleared && bendTicks>0) completed++;
    assert.equal(conflicts,0);
  }
};
