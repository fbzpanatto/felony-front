import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? '/tmp/fg-driving-geometry');
const origin = process.env.FG_DRIVE_URL ?? 'http://127.0.0.1:4178/';
const profile = await mkdtemp(join(tmpdir(), 'fg-geometry-chrome-'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const browser = spawn(process.env.CHROME_BIN ?? 'google-chrome', [
  '--headless=new', '--enable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking',
  '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
], { stdio: 'ignore' });
let socket;

try {
  await mkdir(output, { recursive: true });
  let tab;
  for (let n = 0; n < 120 && !tab && browser.exitCode === null; n++) {
    try {
      const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
      tab = (await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json())).find(t => t.type === 'page');
    } catch { await wait(100); }
  }
  assert(tab, 'Chrome CDP did not start');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    pending.get(message.id)?.(message);
  };
  const call = (method, params = {}) => new Promise((done, fail) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); fail(Error(`CDP timeout: ${method}`)); }, 120000);
    pending.set(id, message => {
      clearTimeout(timer);
      pending.delete(id);
      if (message.error) fail(Error(message.error.message));
      else done(message.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  };
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1488, height: 690, deviceScaleFactor: 1, mobile: false });
  const url = new URL(origin);
  url.search = 'world=organic&replay=1&seed=00000000000000000000000000000000';
  await call('Page.navigate', { url: url.href });
  for (let n = 0; n < 150 && !await evaluate('Boolean(window.organicCityDrive)'); n++) await wait(100);

  const fixtures = await evaluate(`organicCityDrive.then(async ({runtime,checks}) => {
    const {device} = checks.spawn();
    const descriptor = runtime.source.physical.descriptor;
    if (descriptor && (!Object.isFrozen(descriptor) || descriptor.districtId !== runtime.district.descriptor.id
      || descriptor.parcelId !== runtime.parcels.descriptor.id)) throw Error('The run is missing its pinned physical descriptor');
    const {district, source} = runtime;
    const node = layout => district.nodes.find(node => node.id === layout.nodeId);
    const elbow = node(source.physical.layouts.find(layout => layout.classify === 'elbow' && layout.nodeId.endsWith('/b')));
    const tee = node(source.physical.layouts.find(layout => layout.classify === 'tee' && layout.nodeId.endsWith('/e')));
    const road = district.roads.find(road => road.key === 'ef');
    const central = { x: (road.start.x + road.end.x) / 2, z: (road.start.z + road.end.z) / 2 };
    await new Promise(done => setTimeout(done, 1200));
    return {device,elbow,tee,central,profiles:district.descriptor.profiles,physicalVersion:descriptor.version};
  })`);
  assert.match(fixtures.device.webgl, /^WebGL 2/);
  const captures = {};
  for (const [name, focus, zoom] of [['elbow', fixtures.elbow, 1.1], ['tee', fixtures.tee, 1], ['central', fixtures.central, 1.1]]) {
    const work = await evaluate(`organicCityDrive.then(async ({runtime}) => {
      const focus = ${JSON.stringify(focus)};
      const center = runtime.district.descriptor.center;
      for (let i=0; i<400 && runtime.city.chunks.size<runtime.source.cells.size; i++) runtime.streamAt(center);
      if (runtime.city.chunks.size !== runtime.source.cells.size) throw Error('Fixture chunks are missing');
      const graphics=runtime.deps.graphics;
      graphics.updateCamera(4,focus.x,focus.z,0,0,false);
      const camera=graphics.activeCamera;
      camera.zoom=${zoom};camera.updateProjectionMatrix();
      graphics.updateSky(11,focus.x,focus.z,runtime.city.chunks);
      for(let i=0;i<4;i++) { graphics.render(1/60); await new Promise(requestAnimationFrame); }
      const all=[...runtime.city.chunks.values()].flatMap(chunk=>chunk.ownedBatches);
      const supportTriangles=all.reduce((count,b)=>count+(b.userData.organicSupportIds ?? []).reduce((sum,instance)=>
        sum+(b.getGeometryRangeAt(b.getGeometryIdAt(instance))?.count ?? 0)/3,0),0);
      return {camera:camera.position.toArray(),zoom:camera.zoom,work:{...graphics.renderInfo.render},
        batches:all.length,supportTriangles,
        triangles:all.reduce((count,b)=>count+(b.geometry.index?.count ?? b.geometry.attributes.position.count)/3,0)};
    })`);
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    const png = Buffer.from(data, 'base64');
    await writeFile(join(output, name+'.png'), png);
    captures[name] = { focus, ...work, sha256: sha(png) };
    console.log(name, work.work.calls, work.work.triangles);
  }
  const bundle = await fetch(new URL('/drive.js', origin)).then(r => r.arrayBuffer());
  await writeFile(join(output, 'render.json'), JSON.stringify({ bundleSha256: sha(Buffer.from(bundle)), ...fixtures, captures }, null, 2)+'\n');
} finally {
  socket?.close();
  if (browser.exitCode === null) {
    browser.kill();
    await Promise.race([new Promise(done => browser.once('exit', done)), wait(4000)]);
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
