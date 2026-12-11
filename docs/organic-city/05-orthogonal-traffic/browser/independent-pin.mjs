import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/fg-05-traffic-parity');
const site = process.env.FG_SITE ?? 'http://127.0.0.1:4317/';
const debug = process.env.FG_DEBUG ?? 'http://127.0.0.1:9517';
await mkdir(output, { recursive: true });
const tabs = await fetch(debug + '/json/list').then(response => response.json());
const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
const requests = new Map();
let counter = 0;
ws.onmessage = ({ data }) => {
  const event = JSON.parse(data);
  const request = requests.get(event.id);
  if (!request) return;
  requests.delete(event.id);
  if (event.error) request.reject(Error(event.error.message));
  else request.resolve(event.result);
};
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++counter;
    requests.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result.value;
}
async function ready(probe) {
  for (let n = 0; n < 200; n++) {
    if (await evaluate(probe)) return;
    await wait(500);
  }
  throw Error('Timeout waiting for ' + probe);
}
try {
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*://localhost:5000/*', '*://127.0.0.1:5000/*', 'https://*/*'] });
  await call('Emulation.setDeviceMetricsOverride', { width:960, height:600, deviceScaleFactor:1, mobile:false });
  const url = new URL(site);
  url.searchParams.set('organicPilot', '1');
  url.searchParams.set('orthogonalTraffic', '1');
  url.searchParams.set('worldSeed', '1234567890abcdef1234567890abcdef');
  await call('Page.navigate', { url:url.href });
  await ready('window.__nh?.gameState.loadingDone() === true');
  const menu = await evaluate(`(() => {
    const g = window.__nh;
    g.stop();
    return {state:g.state, branch:g.traffic.routing.stepRoadNode.name};
  })()`);
  assert.deepEqual(menu, {state:'MENU',branch:'stepNode'});
  const before = await evaluate(`(async () => {
    const g = window.__nh;
    g.gameState.homeChunkX.set(0);
    g.gameState.homeChunkY.set(0);
    await g.startGame('', 0x2244cc);
    g.stop();
    const url = new URL(location.href);
    const branch = g.traffic.routing.stepRoadNode.name;
    url.searchParams.delete('orthogonalTraffic');
    history.replaceState(null, '', url);
    return {branch, afterUrl: g.traffic.routing.stepRoadNode.name, state:g.state,
      runId:g.city.guestRun.runId, epoch:g.worldEpoch, seed:g.city.guestRun.descriptor.worldSeed,
      renderer:g.graphics.renderer.getContext().getParameter(g.graphics.renderer.getContext().VERSION)};
  })()`);
  assert.equal(before.branch, 'stepOrthogonalNode');
  assert.equal(before.afterUrl, before.branch);
  assert.equal(before.state, 'PLAYING');
  assert.match(before.renderer, /^WebGL 2/);
  for (const type of ['keyDown', 'keyUp']) {
    await call('Input.dispatchKeyEvent', {type, key:'r', code:'KeyR', windowsVirtualKeyCode:82});
  }
  await ready('window.__nh.worldEpoch > ' + before.epoch);
  const after = await evaluate(`(() => {
    const g = window.__nh;
    return {state:g.state, branch:g.traffic.routing.stepRoadNode.name,
      runId:g.city.guestRun.runId, epoch:g.worldEpoch, seed:g.city.guestRun.descriptor.worldSeed};
  })()`);
  assert.equal(after.state, 'PLAYING');
  assert.equal(after.branch, 'stepNode');
  assert.equal(after.epoch, before.epoch + 1);
  assert.notEqual(after.runId, before.runId);
  assert.equal(after.seed, before.seed);
  const evidence = {menu,before,after};
  await writeFile(resolve(output, 'pin-only.json'), JSON.stringify(evidence));
  console.log(JSON.stringify(evidence));
} finally {
  ws.close();
}
