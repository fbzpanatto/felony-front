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
const asJson=JSON.stringify;
const login={ email: 'browser@example.test', password: 'fixture-password-legacy' };
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://*/*']});
  await call('Page.navigate',{url:'http://localhost:4200/?perf'});
  await ready('window.__nh?.gameState.loadingDone()');
  const first=await evaluate(`(async () => {
    const g=window.__nh;
    await g.auth.login(${asJson(login.email)},${asJson(login.password)}).toPromise();
    await g.playerSync.hidratar();
    const active=g.garage.activeVehicleId();
    if(!active) throw new Error('Owned starter missing');
    await g.startGame(active,0x2244cc);
    return {active,id:g.runs.idAtual,guest:g.city.guestRun};
  })()`);
  assert.equal(first.guest,null);
  await ready("window.__nh.runs.idAtual !== null && window.__nh.state==='PLAYING'");
  const original=await evaluate('window.__nh.runs.idAtual');
  await key('keyDown','R'); await key('keyUp','R');
  await ready(`window.__nh.runs.idAtual!==null && window.__nh.runs.idAtual!==${asJson(original)} && window.__nh.state==='PLAYING'`);
  const result=await evaluate(`(() => {
    const g=window.__nh;
    return {oldId:${asJson(original)},newId:g.runs.idAtual,guest:g.city.guestRun,home:[g.gameState.homeChunkX(),g.gameState.homeChunkY()]};
  })()`);
  assert.equal(result.guest,null);
  await writeFile(resolve(output,'authenticated-legacy.json'),asJson(result)+'\n');
  console.log(asJson({start:true,restart:true,guest:false}));
}finally{socket.close()}
