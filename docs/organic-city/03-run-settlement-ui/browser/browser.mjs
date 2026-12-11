import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/felony-a0-replay');
await mkdir(output, { recursive: true });
const port = Number(process.env.FG_AUTH_CDP_PORT ?? 9495);
const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
const pending = new Map();
let id = 0;
const api=process.env.FG_AUTH_API_URL, origin=process.env.FG_AUTH_SITE_URL;
assert.ok(api&&origin);
const loseFirstResponse=process.env.FG_AUTH_DROP_FIRST==='1';
const loseEndResponse=process.env.FG_AUTH_DROP_END==='1';
let dropped=false;
let endDropped=false;
const settlements=[];
const networkOrder=[];
let requestError;
const admissions=[];
socket.onmessage = ({data}) => {
  const message = JSON.parse(data);
  if (message.method==='Fetch.requestPaused') {
    const {requestId, request, responseStatusCode}=message.params;
    const intercept=async()=>{
      if(request.method==='POST'){
        const ending=request.url.endsWith('/end');
        const attempt={body:JSON.parse(request.postData),status:responseStatusCode};
        if(ending) {
          settlements.push(attempt);
          networkOrder.push('end:'+responseStatusCode);
        } else {
          admissions.push(attempt);
          networkOrder.push('start:'+responseStatusCode);
        }
        const drop=ending ? loseEndResponse && !endDropped && responseStatusCode===200
          : loseFirstResponse && !dropped && responseStatusCode===201;
        if(drop){
          if(ending) endDropped=true;
          else dropped=true;
          await call('Fetch.failRequest',{requestId,errorReason:'Failed'});
          return;
        }
      }
      await call('Fetch.continueResponse',{requestId});
    };
    void intercept().catch(error=>{requestError=error;});
    return;
  }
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
const login={email:'browser@example.test',password:'fixture-password-legacy'};
const clientSeed='00000000000000000000000000000042';
const query=process.env.FG_AUTH_QUERY ?? '?perf&authenticatedPilot=1&worldSeed='+clientSeed;
const waitForGame = "window.__nh.runs.idAtual !== null && window.__nh.state==='PLAYING' && window.__nh.gameState.loadingDone() && window.__nh.gameState.isGameStarted() && window.__nh.city.guestRun?.runId===window.__nh.runs.idAtual";
const snapshot = `(() => {
  const g=window.__nh, city=g.city, gl=g.graphics.renderer.getContext();
  return {
    runId:g.runs.idAtual, world:city.guestRun ?? city.world ?? city.activeWorld,
    home:[g.gameState.homeChunkX(),g.gameState.homeChunkY()], chunkCount:city.chunks.size, graphicsApi:gl.getParameter(gl.VERSION)
  };
})()`;
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://*/*']});
  if (loseFirstResponse || loseEndResponse) await call('Fetch.enable',{patterns:[
    {urlPattern:api+'/runs',requestStage:'Response'},
    {urlPattern:api+'/runs/*/end',requestStage:'Response'}
  ]});
  await call('Page.navigate',{url:origin+'/'+query});
  await ready('window.__nh?.gameState.loadingDone()');
  const starterVehicle=await evaluate(`(async () => {
    const g=window.__nh;
    await g.auth.login(${JSON.stringify(login.email)},${JSON.stringify(login.password)}).toPromise();
    await g.playerSync.hidratar();
    const active=g.garage.activeVehicleId();
    if(!active) throw new Error('Owned starter missing');
    return active;
  })()`);
  const start=()=>evaluate(`window.__nh.startGame(${JSON.stringify(starterVehicle)},0x2244cc)`);
  await start();
  if (loseFirstResponse) {
    assert.equal(requestError,undefined);
    assert.equal(dropped,true);
    if ((await evaluate(waitForGame))!==true) await start();
  }
  await ready(waitForGame);
  if (loseFirstResponse) assert.deepEqual(admissions.slice(0,2).map(a=>a.body),[admissions[0].body,admissions[0].body]);
  const first=await evaluate(snapshot);
  const sampleRecipes=`(async () => {
    const city=window.__nh.city;
    const coords=[[-2,3],[2,3],[8,7],[14,9]];
    async function fingerprint([x,z]) {
      const generator=city.prepararChunk(x,z,x+','+z);
      let step; do { step=generator.next(); } while (!step.done);
      const {arms,bk}=step.value;
      const data=JSON.stringify([arms,[...bk.b].map(([k,entries])=>[k,entries.map(e=>[e.matrix.elements,e.geo.attributes.position.count,e.geo.index?.count])])]);
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)));
      return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    }
    const forward=[], reverse=[];
    for(const coord of coords) forward.push(await fingerprint(coord));
    for(const coord of [...coords].reverse()) reverse.push(await fingerprint(coord));
    return {coords,forward,reverse};
  })()`;
  const recipeOrder=await evaluate(sampleRecipes);
  assert.deepEqual(recipeOrder.forward,[...recipeOrder.reverse].reverse());
  assert.match(first.world.descriptor.worldSeed,/^[0-9a-f]{32}$/);
  assert.notEqual(first.world.descriptor.worldSeed,clientSeed);
  assert.equal(first.runId,first.world.runId);
  assert.deepEqual(first.home,[0,0]);
  assert.ok(first.chunkCount>=9);
  assert.match(first.graphicsApi,/WebGL 2/);
  await evaluate(`(() => {
    const g=window.__nh;
    window.beforeRebuild=g.city.chunks.get('0,0');
    if(!window.beforeRebuild) throw new Error('Original home chunk missing');
    g.forceExitCar();
    g.spawnActiveVehicle();
    if(g.onFoot) throw new Error('Garage did not recover vehicle');
    g.player.pos.set(80,3.45);
    g.player.vel.set(0,0);
    g.gameState.forceRebuild.update(n=>n+1);
    return true;
  })()`);
  await ready("!!window.__nh.city.chunks.get('0,0') && window.__nh.city.chunks.get('0,0')!==window.beforeRebuild && !!window.__nh.city.chunks.get('1,0')");
  const recovered=await evaluate(snapshot);
  assert.equal(recovered.runId,first.runId);
  assert.deepEqual(recovered.world,first.world);
  assert.deepEqual(recovered.home,first.home);
  assert.deepEqual(await evaluate(sampleRecipes),recipeOrder);

  await evaluate(`(() => {
    for (let press=0;press<2;press++) {
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR',key:'r',bubbles:true}));
      window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyR',key:'r',bubbles:true}));
    }
    return true;
  })()`);
  const successor=waitForGame + ` && window.__nh.runs.idAtual!==${JSON.stringify(first.runId)}`;
  if (loseEndResponse) {
    await ready(`(${successor}) || (window.__nh.state==='MENU' && window.__nh.gameState.loadingDone())`);
    assert.equal(requestError,undefined);
    assert.equal(endDropped,true);
    if ((await evaluate(successor))!==true) await start();
  }
  await ready(successor);
  if (loseEndResponse) {
    assert.equal(settlements.length,2);
    assert.deepEqual(settlements[0].body,settlements[1].body);
    assert.equal(settlements[0].status,200);
    assert.equal(settlements[1].status,200);
    assert.match(settlements[0].body.settlementId,/^[0-9a-f-]{36}$/);
    assert.deepEqual(networkOrder.slice(-3),['end:200','end:200','start:201']);
  }
  const next=await evaluate(snapshot);
  assert.equal(next.runId,next.world.runId);
  assert.notEqual(next.runId,first.runId);
  assert.notEqual(next.world.descriptor.worldSeed,first.world.descriptor.worldSeed);
  assert.ok(next.world.epoch>first.world.epoch);
  assert.deepEqual(next.home,[0,0]);
  assert.ok(next.chunkCount>=9);
  await call('Page.reload');
  await ready("window.__nh?.state==='MENU' && window.__nh.gameState.loadingDone() && window.__nh.auth.autenticado()");
  await start();
  await ready(waitForGame);
  const reloaded=await evaluate(snapshot);
  assert.notEqual(reloaded.runId,next.runId);
  assert.notEqual(reloaded.world.descriptor.worldSeed,next.world.descriptor.worldSeed);
  assert.deepEqual(reloaded.home,[0,0]);
  assert.ok(reloaded.chunkCount>=9);

  await writeFile(resolve(output,'authenticated-seeded.json'),JSON.stringify({first,recovered,next,reloaded,admissions,settlements,networkOrder,recipeOrder})+'\n');
  console.log(JSON.stringify({start:true,restart:true,home:next.home}));
}finally{socket.close()}
