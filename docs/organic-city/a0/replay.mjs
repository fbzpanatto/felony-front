import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/felony-a0-replay');
await mkdir(output, { recursive: true });
const port = Number(process.env.FG_A0_CDP_PORT ?? 9497);
const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
const pending = new Map();
let id = 0;
socket.onmessage = ({data}) => {
  const message = JSON.parse(data);
  const req = pending.get(message.id);
  if (!req) return;
  pending.delete(message.id);
  if (message.error) req.reject(Error(message.error.message));
  else req.resolve(message.result);
};
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const key = ++id;
    pending.set(key, {resolve, reject});
    socket.send(JSON.stringify({id:key, method, params}));
  });
}
async function evaluate(expression) {
  const r = await call('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function ready(condition) {
  for (let attempt=0; attempt<150; attempt++) {
    if (await evaluate(condition)) return;
    if (attempt % 10 === 0) console.log('Loading', await evaluate('document.body?.innerText.slice(-170)'));
    await sleep(1000);
  }
  throw Error('Timed out: '+condition);
}
async function key(type, letter) {
  await call('Input.dispatchKeyEvent',{type, key:letter.toLowerCase(), code:'Key'+letter, windowsVirtualKeyCode:letter.charCodeAt(0)});
}
async function image(name) {
  const {data} = await call('Page.captureScreenshot', {format:'jpeg', quality:90});
  await writeFile(resolve(output, name+'.jpg'),Buffer.from(data,'base64'));
}
const snapshot = `(() => {
  const g=window.__nh, p=g.player, cars=g.traffic.list(), cops=g.police.list();
  return {time:g.elapsed,hour:g.hour,state:g.state,foot:g.onFoot,x:p.pos.x,z:p.pos.y,vehicle:p.type,
    speed:p.groundSpeed(),distance:g.distance,quality:g.gameState.quality(),hp:p.hp,heat:g.heat,
    traffic:cars.length,cops:cops.length,turnLeft:cars.filter(c=>c.turnActive&&c.turnSign<0).length,
    turnRight:cars.filter(c=>c.turnActive&&c.turnSign>0).length,yielding:cars.filter(c=>c.yieldT>0).length,
    chunks:g.city.chunks.size,home:[g.gameState.homeChunkX(),g.gameState.homeChunkY()],light:g.city.lightState(0,0,g.elapsed)};
})()`;
async function sample(label, frames) {
  await evaluate('window.perf.reset()');
  const start = await evaluate(snapshot);
  const data = await evaluate(`new Promise(resolve => {
    const gaps=[], trace=[]; let last;
    function tick(now) {
      if(last!==undefined) gaps.push(now-last); last=now;
      if(gaps.length % 15===0) trace.push(${snapshot});
      if(gaps.length>=${frames} || window.__nh.state!=='PLAYING') resolve({gaps,trace});
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })`);
  const end = await evaluate(snapshot);
  const dump = await evaluate('window.perf.report(); JSON.parse(window.perf.dump())');
  assert(data.gaps.length>0 && dump.windows.length>0 && start.state==='PLAYING');
  if (label.startsWith('stationary')) assert(data.gaps.length===frames && end.state==='PLAYING');
  await writeFile(resolve(output,label+'.json'),JSON.stringify({start,end,...data,meta:dump.meta,windows:dump.windows}));
  console.log(label, start.x,start.z,end.x,end.z, dump.meta.scene.gl?.renderer);
}
async function setFixture() {
  await evaluate("window.__nh.gameState.homeChunkX.set(0); window.__nh.gameState.homeChunkY.set(0); window.__nh.startGame('',0x2244cc)");
  await ready("window.__nh?.state==='PLAYING' && window.__nh.gameState.loadingDone()");
  await evaluate("window.__nh.setQualityLevel('high');window.__nh.setHour(9);window.__nh.player.pos.set(3.45,-18);window.__nh.player.angle=0");
  await sleep(15000);
}
async function gameplay() {
  await key('keyDown','M'); await key('keyUp','M');
  await ready('!!document.querySelector("#world-map .dest")');
  const point = await evaluate(`(() => {
    const nodes=[...document.querySelectorAll('#world-map .dest')];
    const el=nodes.find(n=>n.getAttribute('aria-label').includes('Oficina'))??nodes[0];
    const box=el.querySelector('circle').getBoundingClientRect();
    return {name:el.getAttribute('aria-label'),x:box.x+box.width/2,y:box.y+box.height/2};
  })()`);
  for(const type of ['mousePressed','mouseReleased']) await call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1});
  await ready('!!window.__nh.gameState.gpsTarget() && !window.__nh.gameState.isMapOpen()');
  const gps=await evaluate('window.__nh.gameState.gpsTarget()');
  await sleep(500); await image('gps');
  await evaluate('window.__nh.heat=4;window.__nh.police.report(window.__nh.player.pos.x,window.__nh.player.pos.y)');
  await key('keyDown','W');
  let trace;
  try {
    trace=await evaluate(`new Promise(resolve=>{
      const g=window.__nh, samples=[];let i=0;
      function tick(){
        if(i%15===0) samples.push({t:g.elapsed,px:g.player.pos.x,pz:g.player.pos.y,hp:g.player.hp,heat:g.heat,
          state:g.state,lead:g.police.leadState,signal:g.city.lightState(0,0,g.elapsed),
          cops:g.police.list().map(c=>{const b=g.police.brains.get(c.id);return [c.id,c.pos.x,c.pos.y,b?.state,b?.stuckT,b?.reverseT,b?.regridT]}),
          traffic:g.traffic.list().filter(c=>c.alive).map(c=>[c.id,c.pos.x,c.pos.y,c.dir,c.turnActive?c.turnSign:0,c.yieldT,c.queueKey,c.groundSpeed()])});
        if(i++>=420||g.state!=='PLAYING') resolve(samples);else requestAnimationFrame(tick);
      } requestAnimationFrame(tick)
    })`);
  } finally { await key('keyUp','W'); }
  await writeFile(resolve(output,'gameplay.json'),JSON.stringify({point,gps,trace}));
}
async function inspectEffects() {
  await evaluate("window.__nh.setHour(19+10/60); new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))");
  await evaluate('window.__nh.stop(); window.__nh.graphics.render(0)');
  const screenshot = await call('Page.captureScreenshot',{format:'png'});
  await writeFile(resolve(output,'composited.png'),Buffer.from(screenshot.data,'base64'));
  const metadata = {};
  for (const omitted of ['none','composer','bloomPass','smaaPass','shadows']) {
    const shot = await evaluate(`(() => {
      const gfx=window.__nh.graphics, post=gfx.post, renderer=gfx.renderer, canvas=renderer.domElement;
      const passes=['renderPass','bloomPass','smaaPass','ssrPass','speedBlurPass','gradePass'];
      const name=${JSON.stringify(omitted)}, runs=[], restore=[];
      function replace(obj, key, value) {
        const old=obj[key]; obj[key]=value; restore.push(()=>{obj[key]=old});
      }
      try {
        for(const key of passes) {
          const pass=post[key];
          if(!pass) continue;
          const original=pass.render;
          replace(pass,'render',function(...args){runs.push(key);return original.apply(this,args)});
        }
        if(name==='composer') replace(post,'active',false);
        if(name==='shadows') replace(renderer.shadowMap,'enabled',false);
        if(passes.includes(name)) replace(post[name],'enabled',false);
        gfx.render(0);
        const styles=getComputedStyle(canvas);
        return {pixels:canvas.toDataURL('image/png').split(',')[1], runs,
          drawCalls:renderer.info.render.calls, shadowMap:renderer.shadowMap.enabled,
          hour:window.__nh.hour, object:'junction (0,0), observer at (3.45,-18)',camera:gfx.activeCamera.position.toArray(),cameraType:gfx.activeCamera.type, zoom:gfx.activeCamera.zoom,
          canvasCss:{filter:styles.filter,boxShadow:styles.boxShadow,opacity:styles.opacity},
          centerLayers:document.elementsFromPoint(innerWidth/2,innerHeight/2).map(el=>el.tagName)};
      } finally { for (const fn of restore.reverse()) fn(); gfx.render(0); }
    })()`);
    const {pixels,...info}=shot;
    await writeFile(resolve(output,'canvas-'+omitted+'.png'),Buffer.from(pixels,'base64'));
    metadata[omitted]=info;
  }
  assert(metadata.none.runs.includes('renderPass') && metadata.composer.runs.length===0);
  assert(!metadata.bloomPass.runs.includes('bloomPass') && !metadata.smaaPass.runs.includes('smaaPass'));
  await writeFile(resolve(output,'effects.json'),JSON.stringify(metadata,null,2));
}
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['*://localhost:5000/*','*://127.0.0.1:5000/*','https://*/*']});
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:'http://127.0.0.1:4297/?perf'});
  await ready('window.__nh?.gameState.loadingDone() && !!window.perf?.enabled');
  await setFixture();
  console.log('Ready',await evaluate(snapshot));
  if (process.argv.includes('--quick')) {
    await sample('stationary-check',180);
  } else if (process.argv.includes('--effects')) {
    await inspectEffects();
  } else if (process.argv.includes('--gameplay')) {
    await gameplay();
  } else {
    if (!process.argv.includes('--supplement')) {
      await image('intersection');
      for (let i=1;i<=3;i++) await sample('stationary-'+i,180);
    }
    await key('keyDown','W');
    try { await sample('drive',360); } finally { await key('keyUp','W'); }
    await image('drive');
    if (await evaluate("window.__nh.state==='PLAYING'")) {
      await key('keyDown','M'); await key('keyUp','M'); await sleep(300);
      await image('map'); await key('keyDown','M'); await key('keyUp','M');
    }
    const before = await evaluate(snapshot);
    await key('keyDown','R'); await key('keyUp','R'); await sleep(1500);
    const after = await evaluate(snapshot);
    await writeFile(resolve(output,'restart.json'), JSON.stringify({before,after}));
    if (process.argv.includes('--supplement')) {
      await setFixture(); await gameplay();
      await setFixture(); await inspectEffects();
    }
  }
} finally {
  if (!process.argv.includes('--keep-open')) await call('Page.navigate',{url:'about:blank'});
  socket.close();
}
