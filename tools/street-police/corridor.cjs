// node tools/street-police/campos.cjs --world [--trip | --return]
const assert = require('node:assert/strict');
const path = require('node:path');
module.exports = async function(api, town, world) {
  const fetch = global.fetch;
  global.fetch = async url => ({ok:true, json: () => require(path.resolve(__dirname, '../../public' + url))});
  const [pack, cityWorld] = await Promise.all([api.loadCorridor(), api.loadSaoPaulo()])
    .finally(() => { global.fetch = fetch; });
  const x = api.sp070ExitX(api.DEFAULT_STREET_SEED);
  const west = api.drain(api.buildCarriageway(pack, 'w', x, pack.heightAt));
  const east = api.drain(api.buildCarriageway(pack, 'e', x, (x,z) => west.terrainHeight(x,z)));
  const road = api.drain(api.assembleSp070(pack, east, west, x));
  const ports = api.saoPauloPorts();
  const lanes = api.drain(api.sp070LanesSteps(road, ports));
  const atlas = new api.LaneAtlas();
  api.drain(atlas.add(api.CAMPOS_LANE_KEY, api.townLanes(town.traffic)));
  const local = api.camposNavigation(town);
  assert.equal(api.pursuitNetwork(town, atlas), local);
  const campos = atlas.paths.length;
  const saoPaulo = api.drain(api.saoPauloTrafficSteps(cityWorld));
  api.drain(atlas.add(api.SAO_PAULO_LANE_KEY, saoPaulo));
  const urban = atlas.paths.length;
  for (const [i,j] of lanes.tiles()) {
    const tile = api.drain(lanes.tile(i,j));
    if (tile) api.drain(atlas.add(i+','+j, tile));
    if (atlas.stats.unstitchedPorts) assert.equal(api.pursuitNetwork(town, atlas), local);
  }
  const graph = api.pursuitNetwork(town, atlas);
  assert.notEqual(graph, local);
  assert.equal(graph, api.pursuitNetwork(town, atlas));
  if (process.argv.includes('--places')) return require('./places.cjs')({ api, graph, atlas, world, road, cityWorld });
  if (process.argv.includes('--view-fill')) return require('../street-traffic/view-fill.cjs')({ api, graph, atlas, world, road, cityWorld });
  const {paths} = graph;
  const incoming = paths.find(p=>p.id>=urban && p.succ.some(id=>id<campos));
  const outgoing = paths.find(p=>p.id<campos && p.succ.some(id=>id>=urban));
  assert(incoming && outgoing, 'Missing Campos / SP-123 link');
  assert.equal(atlas.stats.unstitchedPorts, 0);
  assert.equal(atlas.stats.stitchMisses, 0, "Mismatched atlas ports");
  const active = new Set();
  for (const ids of town.traffic.buckets.values()) for (const id of ids) active.add(id);
  for (const ids of saoPaulo.graph.buckets.values()) for (const id of ids) active.add(campos + id);
  for (let id = urban; id < paths.length; id++) if (!(atlas.flags[id] & api.GHOST)) active.add(id);
  require('./check-network.cjs')(paths, urban, active, incoming.id, api.LANE_WIDTH);
  const joined = new Set();
  for (const id of active) {
    for (const next of paths[id].succ) {
      const fromCity = id >= campos && id < urban && next >= urban;
      const intoCity = next >= campos && next < urban && id >= urban;
      if (!fromCity && !intoCity) continue;
      const highway = fromCity ? next : id;
      const slab = atlas.slabOf(highway);
      const key = slab.lanes.keys[highway - slab.base];
      const port = ports.find(p => p.key === key);
      assert.equal(port?.direction, fromCity ? 1 : -1, 'Wrong portal direction ' + key);
      const a = paths[id], b = paths[next];
      assert(Math.hypot(a.xs.at(-1)-b.xs[0], a.zs.at(-1)-b.zs[0]) < .01, 'Offset portal ' + key);
      joined.add(key);
    }
  }
  assert.deepEqual(joined, new Set(ports.map(p => p.key)), 'Missing São Paulo / SP-070 link');
  assert(!atlas.paths[incoming.id].succ.some(id => id < campos));
  assert(!atlas.paths[outgoing.id].succ.some(id => id >= urban));
  const roadAt = (x,z) => world.covers(x,z) ? world : road;
  api.setPlaceRoad({roadAt});
  const city = {
    isOnRoad: (x,z) => roadAt(x,z).onRoad(x,z),
    collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
    wheelSurface: (x,z) => ({y:roadAt(x,z).groundY(x,z), absoluteY:true, grass:!city.isOnRoad(x,z), finish:'asphalt'}),
  };
  const start = dir => paths.find(p=>p.edgeId.startsWith('sp070|'+dir+'|r') && p.zs[0] < -15000 && p.zs[0] > -15600 && p.length>100 && p.laneSlot?.fromLeft===0);
  const hit = {};
  const home = api.CAMPOS_HOME;
  assert(api.nearestOnPaths(graph,home.x,home.z,true,18,Math.sin(home.yaw),Math.cos(home.yaw),hit,home.y));
  function route(from,to) {
    const field = new api.StreetRouteField(graph);
    field.build(to.id,0,Infinity);
    const seq=[from];
    while(seq.at(-1)!==to) {
      const next=field.next(seq.at(-1).id);
      assert(next>=0 && seq.length<paths.length);
      seq.push(paths[next]);
    }
    return seq;
  }
  const up=route(start('e'),paths[hit.path]), down=route(paths[hit.path],start('w'));
  const turning = process.argv.includes('--return');
  const trip=turning ? route(start('e'),start('w')) : [...up,...down.slice(1)];
  const points=[];
  let total=0;
  for(const p of trip) {
    for(let i=0;i<p.fx.length;i++) points.push({x:p.xs[i],z:p.zs[i],s:total+p.cum[i],p,i});
    total+=p.length;
  }
  const seams=[];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1].p,b=points[i].p;
    if (turning ? !a.edgeId.endsWith('taubate') && b.edgeId.endsWith('taubate')
      : a.edgeId.endsWith('sp123')!==b.edgeId.endsWith('sp123')) seams.push(points[i].s);
  }
  console.log({total,seams});
  assert.equal(seams.length,turning ? 1 : 4);
  let cursor=0;
  function sample(s,from=cursor) {
    let k=from;
    while(k<points.length-1 && points[k+1].s<s) k++;
    const {x,z,p,i,s:at}=points[k];
    return {x:x+(s-at)*p.fx[i],z:z+(s-at)*p.fz[i],p,i,at:p.cum[i]+s-at,k};
  }
  function place(car,s,v) {
    const {x,z,p,i}=sample(s,0);
    car.pos.set(x,z);
    car.speed=v;
    car.angle=Math.atan2(p.fx[i],p.fz[i]);
    car.vel.set(v*p.fx[i],v*p.fz[i]);
    api.updateVehicleSupport(car);
  }
  function checkBlock() {
    const police = new api.StreetPolice({
      graph: atlas, cops: [], pool: [], city, scene: new api.Scene(),
      hidden: () => true, esc: () => api.escalationFor(1),
    });
    const player = new api.Vehicle('player','sedan',0);
    const ctx = {player, heat: 4, time: 0, forEachVehicleInto() {}};
    const block = police.roadblock;
    for (let at=100; at<4000 && !block.life; at+=80) {
      place(player,at,20);
      block.update(4,ctx,atlas,true,false);
    }
    assert(block.life>0);
    const life = block.life;
    const view = block.view.root;
    police.useGraph(graph,true);
    assert.equal(block.life,life);
    assert(view.parent && block.view.root===view);
    assert(city.isOnRoad(view.position.x, view.position.z));
    console.log('SP-070 roadblock preserved');
  }
  // driveTo asks for a wheel angle, and the player's stick has to go further to reach it.
  function steerByWheel(car) {
    const step=car.step.bind(car), { STEER_MAX, STEER_SPEED_FADE, STEER_SPEED_CURVE } = api.CONFIG;
    car.step=(dt,controls,...rest)=>{
      const v=Math.abs(car.speed), spec=car.spec;
      const lock=(spec.steerMax||STEER_MAX)*(1-STEER_SPEED_FADE*Math.min(1,v/spec.maxSpeed)**STEER_SPEED_CURVE);
      const share=Math.min(1,Math.abs(controls.steer)/api.steerReach(v,car.wheelbase,spec.maxLateralG||.8,lock));
      const power=1+Math.log(api.steerSoft(.5,v))/Math.log(.5);
      return step(dt,{...controls,steer:Math.sign(controls.steer)*share**(1/power)},...rest);
    };
  }
  function drive(begin,end,gap=40,reverse=false) {
    Math.random=api.mulberry32(0x5eed);
    const graphics={sparks(){},explosion(){},engineSmoke(){},addShake(){}};
    const police=new api.StreetPolice({graph:atlas,cops:[],pool:[],classRoll:()=>0,scene:new api.Scene(),city,graphics,
      audio:{explosion(){}},vehicleFactory:{createMesh(c){c.mesh=new api.Group();}},hidden:()=>false,esc:()=>api.escalationFor(1)});
    const player=new api.Vehicle('player','sedan',0);
    steerByWheel(player);
    place(player,begin,10);
    const a=sample(begin-gap,0);
    const old = {};
    const before = world.covers(a.x,a.z) ? local : atlas;
    police.useGraph(before,true);
    assert(api.nearestOnPaths(before,a.x,a.z,false,12,a.p.fx[a.i],a.p.fz[a.i],old,a.p.ys[a.i]));
    police.makeCop(a.x,a.z,before.paths[old.path],old.s,old.seg,2);
    police.spawnTimer=10000;
    const unit=police.list[0],cop=unit.car;
    place(cop,begin-gap,10);
    police.driver.interception.cooldown=5;
    police.roadblock.cooldown=6;
    police.useGraph(graph,true);
    assert.equal(police.driver.interception.cooldown,5);
    assert.equal(police.roadblock.cooldown,6);
    const ctx={player,heat:2,time:0,playerBaseTop:38,forEachVehicleInto(x,z,out,r) {
      if (Math.hypot(player.pos.x-x,player.pos.y-z)<r) out.push(player);
      for (const {car} of police.list) {
        const d=Math.hypot(car.pos.x-x,car.pos.y-z);
        if (d>0 && d<r) out.push(car);
      }
    }};
    const far = [];
    if (begin===seams[1]-65) {
      for (const pos of [begin-385, 300]) {
        const f=sample(pos,0);
        police.makeCop(f.x,f.z,f.p,f.at,f.i,2);
        const follower=police.list.at(-1);
        place(follower.car,pos,12);
        far.push({follower,start:follower.car.pos.clone()});
      }
    }
    const hitWorld=new api.WorldHit(city,true);
    let hits=0,maxImpact=0,playerHits=0,maxGap=0,off=0,seen=0;
    const wall=police.driver.hitWorld, resolve=wall.resolve.bind(wall);
    wall.resolve=(...args)=>{
      const v=resolve(...args);
      if(v>0) {
        hits++;
        if(hits<6) console.log('impact',s,v,unit.path,unit.next,unit.mode,cop.speed,points[cursor].p.id);
      }
      maxImpact=Math.max(maxImpact,v);
      return v;
    };
    const dt=1/30;

    let s=begin, reversed=false;
    cursor=sample(begin,0).k;
    let nextLog=begin+2000;
    for(let tick=0;s<end && tick<(end-begin)/4/dt;tick++){
      const pt=points[cursor];
      const delta=(player.pos.x-pt.x)*pt.p.fx[pt.i]+(player.pos.y-pt.z)*pt.p.fz[pt.i];
      s=Math.max(s,Math.min(pt.s+delta,s+1.4));
      cursor=sample(s).k;
      const aim=sample(s+Math.max(4,player.speed*.4));
      let speed=pt.p.edgeId.startsWith('campos|')?8:22;
      for(let j=cursor;j<points.length && points[j].s<s+42;j++){
        const {p,i,s:at}=points[j];
        const curve=Math.abs(p.angle[i+1]-p.angle[i])/(p.cum[i+1]-p.cum[i]);
        if(curve>.008) speed=Math.min(speed,Math.sqrt(4/curve+9*Math.max(0,at-s-4)));
      }
      if (reverse && !reversed && ctx.time < 6) {
        player.step(dt,{throttle:0,brake:1,steer:0,reverseThrottle:1,handbrake:false},true,player.roadGrade,{offroad:0});
        reversed = player.speed < -4;
        if (reversed) console.log('Reversed at',player.speed);
      } else api.driveTo(player,aim,speed,dt,{handbrake:false},{offroad:0});
      api.updateVehicleSupport(player);
      if(hitWorld.resolve(player,dt)>0) playerHits++;
      ctx.time+=dt;
      const px=cop.pos.x,pz=cop.pos.y;
      police.useGraph(api.pursuitNetwork(town,atlas),true);
      police.update(dt,ctx);
      assert(unit===police.list[0],JSON.stringify({s,stats:police.stats}));
      assert(Math.hypot(cop.pos.x-px,cop.pos.y-pz)<3);
      maxGap=Math.max(maxGap,cop.pos.distanceTo(player.pos));
      if(!city.isOnRoad(cop.pos.x,cop.pos.y)) off++;
      if(unit.seenAge===0) seen++;
      if(s>nextLog){console.log('progress',Math.round(s),Math.round(cop.pos.distanceTo(player.pos)),hits,playerHits);nextLog+=2000;}
      if(player.pos.distanceTo({x:aim.x,y:aim.z})>25 || !player.alive) break;
    }
    for (const {follower,start} of far) {
      const moved=start.distanceTo(follower.car.pos);
      console.log('remote',moved, follower.mode, follower.path, police.navigation.field.cost[follower.path]);
      assert(police.list.includes(follower));
      assert(moved>100 && Number.isFinite(police.navigation.field.cost[follower.path]));
    }
    console.log({begin,end,s,hits,playerHits,maxImpact,maxGap,off,seen,final:cop.pos.distanceTo(player.pos),mode:unit.mode});
    assert(!reverse || reversed);
    if (process.argv.includes('--release')) assert.equal(hits, 0, 'Police collision near ' + begin);
    if (process.argv.includes('--trip')) assert(!hits && maxGap < 60);
    assert(s>=end && seen>0 && !playerHits && !off && unit.mode==='chase' && cop.pos.distanceTo(player.pos)<50);
    assert.equal(police.stats.despawned+police.stats.recycled+police.stats.destroyed,0);
  }
  checkBlock();
  if(process.argv.includes('--city')) drive(seams[1]-100,seams[2]+100);
  else if(process.argv.includes('--trip')) {
    drive(65,total-50);
    const fork = points.find(({s,p})=>s>seams[3] && p.succ.some(id=>paths[id].edgeId.endsWith('taubate')));
    assert(fork);
    const at = fork.s + fork.p.length;
    drive(at-860,at+1000);
  }
  else if (turning) drive(seams[0]-150,seams[0]+350);
  else {
    for(const s of seams) drive(s-65,s+160);
    drive(seams[0]-170,seams[0]+80,65,true);
  }
};
