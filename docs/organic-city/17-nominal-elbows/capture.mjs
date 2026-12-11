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
  const cases = [
    ['default', '00000000000000000000000000000000'],
    ['signed', '0123456789abcdef0123456789abcdef'],
  ];
  const captures = {};
  for (const [site, seed] of cases) {
    const url = new URL(origin);
    url.search = new URLSearchParams({ world: 'organic', replay: 1, fixture: site, seed });
    await call('Page.navigate', { url: url.href });
    for (let n = 0; n < 180; n++) {
      try {
        if (await evaluate(`location.search === ${JSON.stringify(url.search)} && Boolean(window.organicCityDrive)`)) break;
      } catch (error) { if (!/context/i.test(error.message)) throw error; }
      await wait(100);
    }
    const run = expression => evaluate(`organicCityDrive.then(async (drive) => ${expression})`);
    const save = async mode => {
      const { data } = await call('Page.captureScreenshot', { format: 'png' });
      const png = Buffer.from(data, 'base64');
      const name = `${site}-${mode}.png`;
      await writeFile(join(output, name), png);
      return { name, sha256: sha(png) };
    };
    const top = await run(`(${topDown.toString()})(drive)`);
    assert.match(top.device.webgl, /^WebGL 2/);
    const plan = await save('top');
    const state = await run(`(${cornerDrive.toString()})(drive, null, true)`);
    const midpoint = await save('drive');
    const exit = await run(`(${cornerDrive.toString()})(drive, ${JSON.stringify(state)}, false)`);
    assert(exit.ticks > 100 && exit.error < 0.35 && exit.hp === exit.maxHp, JSON.stringify(exit));
    captures[site] = { top, plan, midpoint, exit };
    console.log(site, exit.ticks, exit.error.toFixed(4), exit.hp, exit.crossedFootprint);
  }
  const bundle = await fetch(new URL('/drive.js', origin)).then(r => r.arrayBuffer());
  await writeFile(join(output, 'render.json'), JSON.stringify({ bundleSha256: sha(Buffer.from(bundle)), captures }, null, 2)+'\n');
} finally {
  socket?.close();
  if (browser.exitCode === null) {
    browser.kill();
    await Promise.race([new Promise(done => browser.once('exit', done)), wait(4000)]);
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

async function topDown({ runtime, checks }) {
  const { device } = checks.spawn();
  const focus = runtime.district.nodes.find(node => node.id.endsWith('/node/b'));
  if (!focus) throw Error('Elbow B fixture missing');
  const center = runtime.district.descriptor.center;
  for (let i = 0; i < 400 && runtime.city.chunks.size < runtime.source.cells.size; i++) runtime.streamAt(center);
  if (runtime.city.chunks.size !== runtime.source.cells.size) throw Error('Incomplete fixture chunks');
  const { graphics } = runtime.deps;
  graphics.updateCamera(4, focus.x, focus.z, 0, 0, false);
  const camera = graphics.activeCamera;
  camera.position.set(focus.x - 8, 90, focus.z + 8);
  camera.up.set(0, 0, -1);
  camera.lookAt(focus.x - 8, 0, focus.z + 8);
  camera.zoom = 1.1;
  camera.updateProjectionMatrix();
  graphics.updateSky(11, focus.x, focus.z, runtime.city.chunks);
  for (let i = 0; i < 5; i++) { graphics.render(1 / 60); await new Promise(requestAnimationFrame); }
  return { device, focus: { x: focus.x, z: focus.z }, camera: camera.position.toArray(), zoom: camera.zoom,
    version: runtime.source.physical.descriptor.version, work: { ...graphics.renderInfo.render } };
}

async function cornerDrive({ runtime }, state, stopAtMidpoint) {
  const node = runtime.district.nodes.find(node => node.id.endsWith('/node/b'));
  const junction = runtime.district.junctions.find(j => j.nodeId === node.id);
  const unit = ({ x, z }) => {
    const length = Math.hypot(x, z);
    return { x: x / length, z: z / length };
  };
  const delta = (a, b) => ({ x: a.x - b.x, z: a.z - b.z });
  const at = (p, d, t) => ({ x: p.x + d.x * t, z: p.z + d.z * t });
  const dot = (a, b) => a.x * b.x + a.z * b.z;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const routes = junction.movements.map(movement => {
    const [first, arc, last] = movement.path;
    const incoming = unit(delta(first.to, first.from)), outgoing = unit(delta(last.to, last.from));
    return { incoming, outgoing, first, arc, last, offset: dot(delta(first.from, node), outgoing) };
  });
  const { incoming, outgoing, first, last, arc, offset } = routes.find(path => path.offset < 0);
  const nominalRadius = 15, radius = nominalRadius - offset, reach = runtime.district.descriptor.recipe.junctionHalfWidth;
  const start = at(first.from, incoming, reach - nominalRadius);
  const finish = at(last.to, outgoing, nominalRadius - reach);
  const center = at(start, outgoing, radius);
  if (runtime.source.physical.descriptor.version.endsWith('v5') &&
    (distance(arc.center, center) > 1e-7 || distance(arc.from, start) > 1e-7 || distance(arc.to, finish) > 1e-7)) {
    throw Error('Replay path diverges from the pinned sedan path');
  }
  const phi = Math.atan2(start.z - center.z, start.x - center.x);
  const arcLength = radius * Math.abs(arc.sweepRadians);
  const path = s => {
    if (s < 0) return at(start, incoming, s);
    if (s > arcLength) return at(finish, outgoing, s - arcLength);
    const theta = phi + arc.sweepRadians * s / arcLength;
    return at(center, { x: Math.cos(theta), z: Math.sin(theta) }, radius);
  };
  const stations = Array.from({ length: Math.ceil((arcLength + 12) * 16) }, (_, i) => i / 16 - 6);
  const samples = stations.map(path);
  const player = runtime.player;
  const { graphics } = runtime.deps;
  const dt = 1 / 60;
  if (!state) {
    const initial = path(-5), angle = Math.atan2(incoming.x, incoming.z);
    player.respawn();
    player.pos.set(initial.x, initial.z);
    player.angle = angle;
    player.speed = 5;
    player.vel.set(incoming.x * 5, incoming.z * 5);
    state = { ticks: 0, error: 0, crossedFootprint: false, progress: -5, hp: player.hp, maxHp: player.maxHp };
  }
  const limit = stopAtMidpoint ? arcLength / 2 : arcLength + 3;
  const controls = runtime.controls;
  const read = controls.read;
  try {
    while (state.progress < limit && state.ticks < 850) {
      const p = { x: player.pos.x, z: player.pos.y };
      let nearest = 0;
      for (let i = 1; i < samples.length; i++) {
        if (distance(p, samples[i]) < distance(p, samples[nearest])) nearest = i;
      }
      state.progress = stations[nearest];
      state.error = Math.max(state.error, distance(p, samples[nearest]));
      const target = delta(path(state.progress + 2.8), p);
      const side = target.x * Math.cos(player.angle) - target.z * Math.sin(player.angle);
      const desired = Math.atan2(2 * side * player.wheelbase, dot(target, target));
      controls.read = (...args) => {
        read.apply(controls, args);
        controls.input.steer = Math.max(-1, Math.min(1, desired / player.spec.steerMax));
        controls.input.throttle = Math.max(0, Math.min(0.5, (5.2 - player.speed) * 0.7));
      };
      runtime.step({});
      const support = runtime.surfaceAt(player.pos.x, player.pos.y);
      state.crossedFootprint ||= [p.x, p.z].some(v =>
        Math.round((v - runtime.footprintRadius) / 80) !== Math.round((v + runtime.footprintRadius) / 80));
      if (runtime.status !== 'ready' || !support?.isRoad || support.y !== 0 || player.hp !== state.hp) {
        throw Error('Curve drive lost at-grade road support, readiness or clearance: ' + JSON.stringify({ state, p, status: runtime.status }));
      }
      state.ticks++;
    }
  } finally {
    controls.read = read;
  }
  if (state.progress < limit) throw Error('Curve drive did not finish');
  if (stopAtMidpoint) {
    player.mesh.position.set(player.pos.x, player.roadY, player.pos.y);
    player.mesh.rotation.y = player.angle;
    player.mesh.visible = true;
    const camera = graphics.activeCamera;
    camera.up.set(0, 1, 0);
    graphics.updateCamera(4, node.x, node.z, 0, 0, false);
    camera.zoom = 1.1;
    camera.updateProjectionMatrix();
    graphics.updateSky(11, node.x, node.z, runtime.city.chunks);
    for (let i = 0; i < 5; i++) { graphics.render(dt); await new Promise(requestAnimationFrame); }
  }
  return state;
}
