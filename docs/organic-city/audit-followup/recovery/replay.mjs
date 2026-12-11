import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const output = process.argv[2] ?? '/tmp/organic-recovery';
await mkdir(output,{recursive:true});
const url = 'http://127.0.0.1:4297';
const bundle = Buffer.from(await (await fetch(url+'/main.js')).arrayBuffer());
const sha256 = createHash('sha256').update(bundle).digest('hex');
assert.equal(sha256,'35466aa8efdcc59ca82c3bde1ac257f9fff394937b5010cf31ea95d31d345bab');
const tabs = await (await fetch('http://127.0.0.1:9523/json/list')).json();
const socket = new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail});
let sequence=0;
const pending=new Map();
socket.onmessage=({data})=>{
  const m=JSON.parse(data), waiter=pending.get(m.id);
  if (!waiter) return;
  pending.delete(m.id);
  if (m.error) waiter.reject(Error(m.error.message)); else waiter.resolve(m.result);
};
function call(method,params={}) {
  return new Promise((resolve,reject)=>{
    const id=++sequence;
    pending.set(id,{resolve,reject});
    socket.send(JSON.stringify({method,id,params}));
  });
}
async function evaluate(expression) {
  const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
function random(seed) {
  let a=seed>>>0;
  Math.random=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296};
}
function stage(blocked) {
  const game=window.__nh;
  game.stop();
  game.gameState.homeChunkX.set(0);game.gameState.homeChunkY.set(0);
  game.resetGame(game.scene,'',0x2244cc,false,false);
  game.gameState.isGameStarted.set(true);game.setQualityLevel('high');game.setHour(10);
  const p=game.player;
  p.pos.set(-3.45,93);p.angle=0;game.heat=2;
  const closeForSetup=()=>false;
  for(let i=0; i<20; i++) {
    window.seedRandom(1001+i);
    game.traffic.spawner.spawn(p,closeForSetup,'sedan');
  }
  window.seedRandom(31017);
  const actor=game.police.spawner.makeCop('chaser',3.45,19,[0,1]);
  const obstacles=[-6,6].map(x=>{
    const v=new p.constructor('traffic','bus',0xd7a52c);
    v.angle=Math.PI/2;v.pos.set(blocked?x:48+x,blocked?36:80);
    game.vehicleFactory.createMesh(v,game.scene);
    v.syncMesh(game.vehicleFactory.lampMatTail,game.vehicleFactory.lampMatBrake);
    game.police.spawner.abandoned.push(v);
    return v;
  });
  game.police.report(p.pos.x,p.pos.y);
  const sample=()=>{
    const b=game.police.brains.get(actor.id);
    const found=game.police.list().includes(actor);
    return {t:game.elapsed,id:actor.id,found,alive:actor.alive,state:b?.state??null,
      x:actor.pos.x,z:actor.pos.y,speed:actor.speed,hp:actor.hp,lane:actor.lane,cell:[Math.round(actor.pos.x/80),Math.round(actor.pos.y/80)],
      stuck:b?.stuckT,reverse:b?.reverseT,gapPlan:b?.gapOn,blockTime:b?.carBlockT,node:{...actor.node},
      targets:[p.pos.x,p.pos.y],heat:game.heat,game:game.state,traffic:game.traffic.list().length,
      obstacles:obstacles.map(v=>({id:v.id,x:v.pos.x,z:v.pos.y,hp:v.hp,alive:v.alive,registered:game.police.abandonedCars.includes(v)}))};
  };
  const cohort=game.traffic.list().map(v=>[v.type,v.pos.x,v.pos.y,...v.dir,v.speed]);
  return window.trial={game,actor,obstacles,sample,cohort,start:sample(),records:[],maxStep:0,stopped:false};
}
function advance(ticks,release) {
  const f=window.trial, g=f.game;
  if(release){
    for(const [index,v] of f.obstacles.entries()) {
      v.pos.set(42+12*index,80);v.vel.set(0,0);v.push.set(0,0);
      v.syncMesh(g.vehicleFactory.lampMatTail,g.vehicleFactory.lampMatBrake);
    }
  }
  for(let i=0;i<ticks;i++){
    if(g.state!=='PLAYING'||!g.police.list().includes(f.actor)||!f.actor.alive){ f.stopped=true;break; }
    const x=f.actor.pos.x,z=f.actor.pos.y;
    g.playFrame(1/60);
    f.maxStep=Math.max(f.maxStep,Math.hypot(x-f.actor.pos.x,z-f.actor.pos.y));
    if(i%6===5) f.records.push(f.sample());
  }
  g.graphics.render(1/60);
  return f.sample();
}
try {
  await call('Page.enable');await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['*://localhost:5000/*','*://127.0.0.1:5000/*','https://*/*']});
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+random+')(31017)'});
  for(const mode of ['control','blocked']) {
    await call('Page.navigate',{url:url+'/?perf'});
    let ready=false;
    for(let i=0;i<180;i++) {
      if(await evaluate('window.__nh?.gameState.loadingDone()')){ready=true;break}
      await wait(1000);
    }
    assert(ready,'Game did not finish loading');
    await evaluate('window.seedRandom=('+random+');window.seedRandom(31017);('+stage+')('+String(mode==='blocked')+'); true');
    const initial=await evaluate('window.trial.start');
    const hold=await evaluate('('+advance+')(360,false)');
    await evaluate(`(() => {
      const g=trial.game, camera=g.graphics.activeCamera, p=g.player;
      window.restoreCamera=camera.position.clone();
      camera.position.x+=3.45-p.pos.x;camera.position.z+=36-p.pos.y;
      camera.updateMatrixWorld(true);g.graphics.render(0);
    })()`);
    const shot=await call('Page.captureScreenshot',{format:'jpeg',quality:86});
    await writeFile(join(output,mode+'-hold.jpg'),Buffer.from(shot.data,'base64'));
    await evaluate('trial.game.graphics.activeCamera.position.copy(window.restoreCamera);trial.game.graphics.activeCamera.updateMatrixWorld(true);trial.game.graphics.render(0);true');
    const end=await evaluate('('+advance+')(720,true)');
    const data=await evaluate('({records:trial.records,cohort:trial.cohort,maxStep:trial.maxStep,stopped:trial.stopped,gl:JSON.parse(perf.dump()).meta.scene.gl})');
    await writeFile(join(output,mode+'.json'),JSON.stringify({sha256,mode,initial,hold,end,...data}));
    console.log(mode,JSON.stringify([initial,hold,end].map(s=>({t:s.t,x:s.x,z:s.z,state:s.state}))),data.maxStep);
    await call('Page.navigate',{url:'about:blank'});
  }
} finally { socket.close(); }
