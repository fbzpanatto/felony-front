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
const loseFirstResponse=process.env.FG_AUTH_DROP_FIRST==='1';
let dropped=false;
let requestError;
const admissions=[];
socket.onmessage = ({data}) => {
  const message = JSON.parse(data);
  if (message.method==='Fetch.requestPaused') {
    const {requestId, request, responseStatusCode}=message.params;
    const intercept=async()=>{
      if(request.method==='POST'){
        admissions.push({body:JSON.parse(request.postData),status:responseStatusCode});
        if(!dropped && responseStatusCode===201){
          dropped=true;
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
  const g=window.__nh, city=g.city;
  return {
    runId:g.runs.idAtual, world:city.guestRun ?? city.world ?? city.activeWorld,
    home:[g.gameState.homeChunkX(),g.gameState.homeChunkY()], chunkCount:city.chunks.size
  };
})()`;
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://*/*']});
  if (loseFirstResponse) await call('Fetch.enable',{patterns:[{urlPattern:'http://localhost:5000/runs',requestStage:'Response'}]});
  await call('Page.navigate',{url:'http://localhost:4200/'+query});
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
  assert.match(first.world.descriptor.worldSeed,/^[0-9a-f]{32}$/);
  assert.notEqual(first.world.descriptor.worldSeed,clientSeed);
  assert.equal(first.runId,first.world.runId);
  assert.deepEqual(first.home,[0,0]);
  assert.ok(first.chunkCount>=9);
  await evaluate(`(() => {
    for (let press=0;press<2;press++) {
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR',key:'r',bubbles:true}));
      window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyR',key:'r',bubbles:true}));
    }
    return true;
  })()`);
  await ready(waitForGame + ` && window.__nh.runs.idAtual!==${JSON.stringify(first.runId)}`);
  const next=await evaluate(snapshot);
  assert.equal(next.runId,next.world.runId);
  assert.notEqual(next.runId,first.runId);
  assert.notEqual(next.world.descriptor.worldSeed,first.world.descriptor.worldSeed);
  assert.ok(next.world.epoch>first.world.epoch);
  assert.deepEqual(next.home,[0,0]);
  assert.ok(next.chunkCount>=9);
  await writeFile(resolve(output,'authenticated-seeded.json'),JSON.stringify({first,next,admissions})+'\n');
  console.log(JSON.stringify({start:true,restart:true,home:next.home}));
}finally{socket.close()}
