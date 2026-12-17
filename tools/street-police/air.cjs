// node tools/street-police/campos.cjs --air
const assert = require('node:assert/strict');

module.exports = function air({ api, paths, place, setup, dt }) {
  const material = new api.MeshBasicMaterial();
  const graphics = { geo: { box: new api.BoxGeometry() }, mat: { dark: material, metal: material, neonRed: material },
    tex: { glow: new api.Texture() } };
  function pursuit(lane, at=80) {
    const { player, ctx, police } = setup(0);
    ctx.heat = 5;
    place(player,lane,at,25);
    const deps = police.deps;
    const heli = deps.air = new api.StreetHeli(graphics,deps.city,deps.scene,()=>0);
    police.report(player.pos.x,player.pos.y);
    for (let i=0;i<360;i++) heli.tick(dt,ctx,5,police.sense,deps.esc());
    assert(heli.hasLock(),String(ctx.time));
    return {player,ctx,police,heli};
  }
  const lanes = paths.filter(p=>p.kind==='lane' && p.length>130 && Math.hypot(p.xs.at(-1)-p.xs[0],p.zs.at(-1)-p.zs[0]) > p.length*.998);
  const {player,ctx,police,heli} = pursuit(lanes[0],20);
  const far = lanes.filter(p=>Math.hypot(p.xs[0]-player.pos.x,p.zs[0]-player.pos.y)>400).slice(0,9);
  for (const lane of far) police.makeCop(lane.xs[0],lane.zs[0],lane,0,0,5);
  police.deps.esc = () => api.escalationFor(2);
  const original = police.list.slice();
  assert.equal(original.length,9);
  police.deps.hidden = (x,z)=>Math.hypot(x-player.pos.x,z-player.pos.y)>80;
  let shared=0;
  const spawn = police.spawnNear.bind(police);
  let attempts=0;
  police.spawnNear = (...args)=>{ attempts++; return spawn(...args); };
  ctx.hidden=true;
  for(let i=0;i<180;i++) police.spawnTick(dt,ctx,5);
  assert.equal(attempts,0);
  ctx.hidden=false;
  const first=original[0].car;
  const start=first.pos.clone();
  first.pos.copy(player.pos);
  for(let i=0;i<180;i++) police.spawnTick(dt,ctx,5);
  assert.equal(attempts,0);
  first.pos.copy(start);
  for (let i=0;i<240;i++) {
    place(player,lanes[0],20+i*dt*25,25);
    ctx.time+=dt;
    police.update(dt,ctx);
    if(i<110) assert.equal(police.list.length,9);
    assert(police.list.length<=police.deps.esc().units);
    assert(original.every(u=>police.list.includes(u)));
    if(!heli.hasLock()) continue;
    shared++;
    assert(Math.abs(police.sense.observedVelocity.length()-25)<.01);
    assert.equal(police.sense.observedY,player.roadY);
  }
  console.log('reinforcement',police.stats);
  assert(shared>=120);
  assert.equal(police.list.length,10);
  assert(police.list[9].car.pos.distanceTo(player.pos)<300);
  assert.equal(police.stats.recycled+police.stats.despawned,0);

  const before=attempts;
  for(let i=0;i<180;i++) police.spawnTick(dt,ctx,5);
  assert.equal(attempts,before);

  {
    const {ctx,police,player} = pursuit(lanes[0],20);
    const esc = api.escalationFor(14);
    police.deps.esc = () => esc;
    const distant = lanes.filter(p=>Math.hypot(p.xs[0]-player.pos.x,p.zs[0]-player.pos.y)>900);
    assert(distant.length);
    for (let i=0;i<esc.units;i++) {
      const road = distant[i%distant.length];
      police.makeCop(road.xs[0],road.zs[0],road,0,0,5);
    }
    police.navigation.field.build(lanes[0].id,20);
    police.deps.hidden = () => false;
    for (let i=0;i<300;i++) police.spawnTick(dt,ctx,5);
    assert.equal(police.stats.despawned,0);
    police.deps.hidden = (x,z)=>Math.hypot(x-player.pos.x,z-player.pos.y)>85;
    for (let i=0;i<480;i++) {
      police.spawnTick(dt,ctx,5);
      assert(police.list.length<=esc.units);
    }
    assert.equal(police.stats.despawned,1);
    assert.equal(police.list.length,esc.units);
    assert(police.list.some(u=>u.car.pos.distanceTo(player.pos)<300));
  }

  for (const withTraffic of [false,true]) {
    for (const reacquire of [true,false]) {
      const lane = lanes[0];
      const {player,ctx,police,heli} = pursuit(lane,80);
      const k = place(player,lane,20,0);
      police.makeCop(player.pos.x,player.pos.y,lane,20,k,5);
      const unit = police.list[0];
      place(unit.car,lane,20,0);
      place(player,lane,80,0);
      const last = police.sense.anchor.clone();
      ctx.heat = 0.4;
      ctx.hidden = true;
      const civilian = new api.Vehicle('traffic','sedan',0);
      ctx.forEachVehicleInto = (x,z,out,r=24) => {
        if (withTraffic && Math.hypot(civilian.pos.x-x,civilian.pos.y-z)<r) out.push(civilian);
      };
      for(let i=0;i<1300;i++) {
        place(civilian,lane,Math.min(lane.length-1,40+i*dt*11),11);
        if(i===60 && reacquire) ctx.hidden = false;
        place(player,lane,ctx.hidden ? lane.length - 40 : 80,0);
        if (ctx.hidden) {
          // Hide beside the road, outside point-blank detection and inside patrol range.
          player.pos.x += 40 * Math.cos(player.angle);
          player.pos.y -= 40 * Math.sin(player.angle);
          api.updateVehicleSupport(player);
        }
        ctx.time+=dt;
        if (ctx.hidden) assert(unit.car.pos.distanceTo(player.pos) > api.CONFIG.COP_VIEW_POINTBLANK);
        police.update(dt,ctx);
        if (i===59) {
          assert(!heli.hasLock());
          assert.equal(unit.mode,'search');
          assert.equal(police.list.length,1);
          assert.equal(police.sense.anchor.distanceTo(last),0);
        }
        if (reacquire && police.seesPlayer()) break;
        if (!reacquire && police.sense.trailCold()) break;
      }
      assert.equal(police.seesPlayer(),reacquire);
      assert.equal(unit.mode,reacquire?'chase':'patrol');
      assert.equal(police.sense.trailCold(),!reacquire);
    }
    const summary = {withTraffic, attempts:0, started:0, completed:0, reversed:0, conflicts:0, hits:0};
    for (const road of lanes.slice(0,12)) {
      const {player,ctx,police} = pursuit(road);
      const k=place(player,road,55,22);
      police.makeCop(player.pos.x,player.pos.y,road,55,k,5);
      const u=police.list[0], c=u.car;
      place(c,road,55,22);
      police.spawnTimer=100;
      const traffic=new api.Vehicle('traffic','sedan',0);
      ctx.forEachVehicleInto=(x,z,out,r=24)=>{
        for(const v of (withTraffic ? [player,traffic] : [player])) if(Math.hypot(v.pos.x-x,v.pos.y-z)<r) out.push(v);
      };
      const hit=police.driver.hitWorld, resolve=hit.resolve.bind(hit);
      hit.resolve=(...a)=>{const impact=resolve(...a);if(impact>0)summary.hits++;return impact;};
      let started=false, reversed=false, finished=false;
      for(let i=0;i<480;i++) {
        const at=80-i*dt*21;
        place(traffic,road,Math.min(road.length-1,87+i*dt*12),12);
        if(at>=0) {
          place(player,road,at,21);
          player.pos.x+=Math.cos(player.angle)*3.2;
          player.pos.y-=Math.sin(player.angle)*3.2;
          player.angle+=Math.PI;
          player.vel.multiplyScalar(-1);
          api.updateVehicleSupport(player);
        } else {
          player.vel.set(0,0);
          player.speed=0;
        }
        ctx.time+=dt;
        police.update(dt,ctx);
        if(u.turnSide) {
          started=true;
          if(u.onRail || u.direct || u.passing || u.squeezing || u.pitArmed || u.boxing || police.driver.interception.unit===u) summary.conflicts++;
          reversed ||= c.speed < -1;
        }
        if(started && !u.turnSide && Math.cos(c.angle-player.angle)>.9 && c.speed>2){finished=true;break;}
      }
      summary.attempts++;
      summary.started+=+started;
      summary.completed+=+finished;
      summary.reversed+=+reversed;
    }
    console.log(summary);
    assert.equal(summary.attempts,12);
    assert.equal(summary.completed,summary.attempts);
    assert.equal(summary.conflicts+summary.hits,0);
  }
};
