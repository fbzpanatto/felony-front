import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/felony-a0-replay');
await mkdir(output, { recursive: true });
const port = Number(process.env.FG_03A_CDP_PORT ?? 9493);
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
  await writeFile(resolve(output, name + ".jpg"), Buffer.from(data, "base64"));
}
const url = process.env.FG_03A_URL ?? 'http://127.0.0.1:4393';
const seed = '00000000000000000000000046474734';
const other = '00000000000000000000000046474735';
const sample = `(() => {
  const g=window.__nh, city=g.city;
  return {
    run:city.guestRun,
    chunks:[[-2,3],[8,7],[9,8],[2,3],[3,3],[-4,5],[14,9],[1,1]].map(([x,z])=>{
      const generator=city.prepararChunk(x,z,x+','+z);
      let step; do { step=generator.next(); } while (!step.done);
      const {arms,bk}=step.value;
      const geometry = JSON.stringify([...bk.b].map(([k,entries])=>[k,entries.map(e=>[
        e.matrix.elements,e.geo.attributes.position.count,e.geo.index?.count
      ])]));
      return {x,z,arms,solids:bk.solids.map(({tag,...s})=>s),geometry};
    })
  };
})()`;
async function run(query) {
  await call('Page.navigate',{url:url+'/?perf'+query});
  await ready('window.__nh?.gameState.loadingDone() && !!window.perf?.enabled');
  await evaluate("window.__nh.gameState.homeChunkX.set(8); window.__nh.gameState.homeChunkY.set(7); true");
  await evaluate("window.__nh.startGame('',0x2244cc)");
  await ready("window.__nh.state==='PLAYING' && window.__nh.gameState.loadingDone()");
  await evaluate("window.__nh.setQualityLevel('high');window.__nh.setHour(10);true");
  return evaluate(sample);
}
async function restart(previous, query) {
  if(query) await evaluate(`history.replaceState(null,'','/?perf${query}'); true`);
  await key('keyDown','R'); await key('keyUp','R');
  await ready(`window.__nh.city.guestRun?.runId !== ${JSON.stringify(previous.run.runId)}`);
  return evaluate(sample);
}
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['*://localhost:5000/*','*://127.0.0.1:5000/*','https://*/*']});
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  const first=await run('&organicPilot=1&worldSeed='+seed);
  assert.equal(first.run?.descriptor.worldSeed,seed);
  await ready('window.__nh.city.chunks.size >= 24');
  await image('fixed-seed');
  const restarted=await restart(first);
  assert.equal(restarted.run.descriptor.worldSeed,seed);
  assert.notEqual(restarted.run.runId,first.run.runId);
  assert.ok(restarted.run.epoch>first.run.epoch);
  assert.deepEqual(restarted.chunks,first.chunks);
  const changed=await restart(restarted,'&organicPilot=1&worldSeed='+other);
  assert.equal(changed.run.descriptor.worldSeed,other);
  const geometryChanges=first.chunks.filter((c,i)=>c.geometry!==changed.chunks[i].geometry).map(c=>[c.x,c.z]);
  assert.ok(geometryChanges.length>0, 'Different seeds should change procedural building geometry');
  const random=await restart(changed,'&organicPilot=1');
  const randomRestart=await restart(random);
  assert.notEqual(randomRestart.run?.descriptor.worldSeed,random.run?.descriptor.worldSeed);
  const randomReload=await run('&organicPilot=1');
  assert.notEqual(randomReload.run.runId,randomRestart.run.runId);
  assert.notEqual(randomReload.run.descriptor.worldSeed,randomRestart.run.descriptor.worldSeed);
  await evaluate("window.__nh.auth.usuario.set({id:'qa-fixture',username:'qa',email:'qa@example.test'}); true");
  await ready("window.__nh.state==='MENU' && window.__nh.city.guestRun===null");
  const legacy=await run('');
  assert.equal(legacy.run,null);
  for(const entry of [restarted,changed,random,randomRestart,randomReload,legacy]) {
    assert.deepEqual(first.chunks.map(c=>c.arms),entry.chunks.map(c=>c.arms));
  }
  const gl=await evaluate("(() => {const r=window.__nh.graphics.renderer, gl=r.getContext();return {api:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)} })()");
  assert.match(gl.api,/WebGL 2/);
  await ready('window.__nh.city.chunks.size >= 24');
  await image('legacy');
  const {createHash}=await import('node:crypto');
  const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const snapshots=Object.fromEntries(Object.entries({first,restarted,changed,random,randomRestart,randomReload,legacy}).map(([k,v])=>[k,{run:v.run,recipe:digest(v.chunks),solids:digest(v.chunks.map(c=>c.solids)),geometry:v.chunks.map(c=>({chunk:[c.x,c.z],digest:digest(c.geometry)})),roads:v.chunks.map(c=>c.arms)}]));
  await writeFile(resolve(output,'browser.json'),JSON.stringify({gl,geometryChanges,simulatedAccountSwitchReturnedToMenu:true,snapshots},null,2)+'\n');
  console.log(JSON.stringify({gl,snapshots}));
}finally{socket.close()}
