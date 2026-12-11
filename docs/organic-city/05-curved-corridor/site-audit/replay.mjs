import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const buildPath = resolve(process.argv[2] ?? '/tmp/fg-05-replay-build.J7p954/build/browser');
const output = resolve(process.argv[3] ?? '/tmp/fg-site-audit');
const scratch = await mkdtemp(resolve(tmpdir(), 'fg-site-chrome-'));
const coreFile = await readFile(resolve(buildPath, 'main.js'));
const digest = buffer => createHash('sha256').update(buffer).digest('hex');
const mime = new Map(Object.entries({
  '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.wasm': 'application/wasm',
}));
let browser, server, ws;
try {
  await mkdir(output, { recursive:true });
  const probePath = resolve(scratch, 'occupancy.js');
  execFileSync(resolve(root, 'node_modules/.bin/esbuild'),
    ['docs/organic-city/05-curved-corridor/site-audit/occupancy.ts', '--bundle', '--format=iife', '--outfile=' + probePath],
    { cwd:root, stdio:'inherit' });
  const probe = await readFile(probePath);
  server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/__audit.js') return res.writeHead(200, { 'Content-Type':'text/javascript' }).end(probe);
    const path = resolve(buildPath, url.pathname === '/' ? './index.html' : '.' + url.pathname);
    if (!path.startsWith(buildPath + sep)) return res.writeHead(403).end();
    try {
      const asset = await readFile(path);
      res.writeHead(200, { 'Content-Type':mime.get(extname(path)) ?? 'application/octet-stream' }).end(asset);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done, fail) => { server.on('error', fail); server.listen(0, '127.0.0.1', done); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const angle = process.env.FG_SWIFTSHADER === '1'
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan'];
  browser = spawn(process.env.CHROME_BIN ?? 'google-chrome', [
    '--headless=new', '--enable-gpu', ...angle, '--ignore-gpu-blocklist', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--window-size=1440,900',
    '--user-data-dir=' + scratch, '--remote-debugging-port=0', 'about:blank',
  ], { stdio:['ignore','ignore','pipe'] });
  let browserLog = '';
  browser.stderr.on('data', data => { browserLog += data; });
  let target;
  for (let i = 0; i < 120 && !target; i++) {
    try {
      const debugPort = (await readFile(resolve(scratch, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      target = (await fetch('http://127.0.0.1:' + debugPort + '/json/list').then(r => r.json())).find(t => t.type === 'page');
    } catch { await sleep(100); }
  }
  assert(target, browserLog);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  const pending = new Map();
  let token = 0;
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id);
    if (message.error) task.reject(Error(message.error.message));
    else task.resolve(message.result);
  };
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++token;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const r = await call('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async function waitFor(test) {
    for (let i = 0; i < 200; i++) {
      if (await evaluate(test)) return;
      await sleep(500);
    }
    throw Error('Timed out on ' + test);
  }
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls:['*://localhost:5000/*', '*://127.0.0.1:5000/*', 'https://*/*'] });
  await call('Emulation.setDeviceMetricsOverride', { width:1440, height:900, deviceScaleFactor:1, mobile:false });
  const seed = '1234567890abcdef1234567890abcdef';
  await call('Page.navigate', { url:origin + '/?organicPilot=1&worldSeed=' + seed });
  await waitFor('window.__nh?.gameState.loadingDone() === true');
  console.log("Guest menu loaded");
  await evaluate(`(async () => {
    const g=window.__nh;
    g.stop();
    g.gameState.homeChunkX.set(8);
    g.gameState.homeChunkY.set(7);
    await g.startGame('',0x2244cc);
    g.stop();
    g.setQualityLevel('high');
    await new Promise((ok,fail) => {
      const script=document.createElement('script');script.src='/__audit.js';
      script.onload=ok;script.onerror=fail;document.head.append(script);
    });
    await window.corridorSiteAudit.stream();
  })()`);
  console.log('Site streamer settled');
  const info = await evaluate('window.corridorSiteAudit.inspect()');
  assert.equal(info.descriptor?.worldSeed, seed);
  assert.deepEqual(info.home,[8,7]);
  assert.equal(info.state,'PLAYING');
  assert.equal(info.canPlay,true);
  assert.match(info.renderer.webgl,/^WebGL 2/);
  assert(info.site.every(cell => cell.owner.parentMatchesScene));
  assert.equal(info.site.length,18);
  assert(info.anchors.every(anchor => anchor.fourArms.every(Boolean) && anchor.heads.length === 4
    && anchor.heads.every(head => head.headVisible && head.poleHasCollision)));
  assert.deepEqual(info.rays.slice(0, 2).map(p => [p.legacyRoad, p.proposedHeight]), [[true, 0.2], [false, 0]]);
  const views = [];
  for (const [name,z,span] of [['overview',1080,135], ['seam',1080,55], ['south-junction',960,45], ['north-junction',1200,45]]) {
    await evaluate('window.corridorSiteAudit.draw(0,' + z + ',' + span + ')');
    await sleep(300);
    const { data } = await call('Page.captureScreenshot', { format:'png' });
    const screenshot = Buffer.from(data,'base64');
    await writeFile(resolve(output, name + '.png'),screenshot);
    views.push({ name, z, span, sha256:digest(screenshot) });
  }
  const proof = { bundleSha256:digest(coreFile), probeSha256:digest(probe), views, ...info };
  await writeFile(resolve(output,'site.json'),JSON.stringify(proof,null,2) + '\n');
  console.log(`${proof.renderer.webgl} | ${proof.renderer.driver} | ${proof.site.length} mounted cells | origin ${proof.home}`);
  console.log(`main ${proof.bundleSha256} | audit ${proof.probeSha256}`);
} finally {
  ws?.close();
  browser?.kill();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(scratch, { recursive:true, force:true, maxRetries:4, retryDelay:200 });
}
