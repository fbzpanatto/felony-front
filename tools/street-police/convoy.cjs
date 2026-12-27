// node tools/street-police/campos.cjs --convoy
const assert = require('node:assert/strict');

module.exports = function convoy({ api, paths, cases, setup, place, dt }) {
  const material = new api.MeshBasicMaterial();
  const graphics = { geo: { box: new api.BoxGeometry() }, mat: { dark: material, metal: material, neonRed: material },
    tex: { glow: new api.Texture() }, searchlight: { update() {}, clear() {} } };
  const start = cases.find(([lane, ,exit]) => lane.length > 210 && exit.length > 75);
  const route = start.slice();
  const random = api.mulberry32(94621);
  while (route.length < 140) {
    const last = route.at(-1);
    const choices = Array.from(last.succ, id => paths[id]).filter(p => p.kind !== 'uturn' && !p.terminal && p.succ.length);
    if (!choices.length) break;
    const unused = choices.filter(p => !route.includes(p) && !route.includes(paths[p.succ[0]]));
    const pool = unused.length ? unused : choices;
    route.push(pool[Math.floor(random()*pool.length)]);
  }
  const length = route.reduce((sum,p)=>sum+p.length,0);
  function drive(v,distance,speed) {
    for (const lane of route) {
      if (distance < lane.length) return place(v,lane,distance,speed);
      distance -= lane.length;
    }
    throw Error('end of drive');
  }
  for (const traffic of [false,true]) {
    const {player,ctx,police:p} = setup(0);
    const recorder = process.argv.includes('--telemetry') ? new api.PoliceRecorder() : null;
    if (recorder) p.setRecorder(recorder);
    const deps = p.deps;
    const field = p.navigation.field, build = field.build.bind(field);
    field.build = (target,s)=>build(target,s,Infinity);
    const air = deps.air = new api.StreetHeli(graphics,deps.city,deps.scene,()=>0);
    ctx.heat = 5;
    deps.esc = () => api.escalationFor(Math.min(14,1+Math.floor(ctx.time/15)));
    deps.hidden = (x,z)=> Math.hypot(x-player.pos.x,z-player.pos.y)>85;
    const civilians = traffic ? Array.from({length:10},()=>new api.Vehicle('traffic','sedan',0)) : [];
    ctx.forEachVehicleInto = (x,z,out,r=24)=>{
      for (const v of [player,...civilians,...deps.cops]) if (Math.hypot(v.pos.x-x,v.pos.y-z)<r) out.push(v);
    };
    for (let i=0;i<5;i++) {
      const s=108-i*12, k=drive(player,s,16);
      p.makeCop(player.pos.x,player.pos.y,start[0],s,k,5);
      drive(p.list[i].car,s,16);
    }
    drive(player,140,20);
    p.report(player.pos.x,player.pos.y);
    let hard=0, packed=0, maxWait=0, wait=0;
    let d=140, alone=0, queued=0, flank=0, conflict=0, near=0, full=0, peak=0, hits=0, steps=0;
    const world = p.driver.hitWorld, resolve=world.resolve.bind(world);
    world.resolve=(...args)=>{
      const hit=resolve(...args);
      if (hit>0) hits++;
      if (hit>2) hard++;
      return hit;
    };
    for (let i=0;i<60*220 && d<length-50;i++) {
      const speed = [20,21,30,14,23,18,25,32,16,22][Math.floor(ctx.time/8)%10];
      d+=speed*dt;
      drive(player,d,speed);
      civilians.forEach((v,j)=>drive(v,Math.min(length-1,174+j*145+ctx.time*11),11));
      ctx.time+=dt;
      p.update(dt,ctx);
      const wing=p.navigation.flank.unit;
      if (wing) {
        flank++;
        if (wing.direct || wing.pitArmed || wing.boxing || wing.turnSide || p.driver.interception.unit===wing) conflict++;
      }
      const count = new Map();
      for (const sc of p.list) {
        assert(Number.isFinite(sc.car.pos.x+sc.car.pos.y+sc.car.speed));
        if (sc.onRail) count.set(sc.path,(count.get(sc.path)??0)+1);
      }
      if (Math.max(0,...count.values())>=4) queued++;
      const line = p.list.some(lead => lead.onRail && count.get(lead.path)>=4 &&
        p.list.filter(u=>u.onRail && u.path===lead.path && u.s<=lead.s && lead.s-u.s<45).length>=4);
      if (line) packed++;
      if (p.list.some(u=>u.car.pos.distanceTo(player.pos)<45)) { near++; wait=0; }
      else {
        maxWait=Math.max(maxWait,++wait);
        if (air.hasLock()) {
          alone++;
          if (p.list.length>=deps.esc().units) full++;
        }
      }
      peak=Math.max(peak,p.list.length);
      assert(p.list.length<=deps.esc().units);
      steps++;
    }
    console.log({traffic,steps,d,near,alone,full,queued,packed,maxWait,flank,conflict,peak,hits,hard,stats:p.stats});
    if (recorder) {
      const {frames} = JSON.parse(JSON.stringify(recorder.snapshot()));
      assert(frames.length >= 879 && frames.length <= 881);
      assert(frames.every(f => new Set(f.units.map(u => u.id)).size === f.units.length));
      assert(frames.some(f => f.units.some(u => u.route.meters > 0)));
      assert(frames.some(f => f.units.some(u => u.brake && u.lastBrake)));
    }
    assert.equal(steps,60*220);
    assert(near>0 && flank>0);
    assert.equal(peak,8);
    assert.equal(conflict,0);
    assert.equal(hits,0,`Convoy hit a barrier (traffic=${traffic})`);
  }
};
