import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { serveDrive } from './serve.mjs';

const output = resolve(process.argv[2] ?? '/tmp/fg-organic-drive');
const width = 1280, height = 800;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const profile = await mkdtemp(join(tmpdir(), 'fg-organic-drive-chrome-'));
const angle = process.env.FG_WEBGL_ANGLE ?? 'swiftshader';
const fixtures = [
  { name: 'default', seed: '00000000000000000000000000000000' },
  { name: 'signed', seed: '0123456789abcdef0123456789abcdef' },
];
const street = process.env.FG_WORLD === 'street';
const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const seeds = process.env.FG_SEEDS ? process.env.FG_SEEDS.split(',') : MAIN_SEEDS;
let server, browser, connection;

try {
  await mkdir(output, { recursive: true });
  const site = await serveDrive(0);
  server = site.server;
  const origin = new URL(site.url).origin;
  browser = spawn(process.env.CHROME_BIN ?? 'google-chrome', [
    '--headless=new', '--enable-gpu', `--use-angle=${angle}`, '--ignore-gpu-blocklist', '--disable-background-networking',
    '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    ...(angle === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let browserLog = '';
  browser.stderr.on('data', data => { browserLog = (browserLog + data).slice(-4000); });
  browser.on('error', error => { browserLog += error.message; });
  let tab;
  for (let tries = 0; tries < 130 && !tab && browser.exitCode === null; tries++) {
    try {
      const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(result => result.json());
      tab = tabs.find(target => target.type === 'page');
    } catch { await wait(100); }
  }
  assert(tab, `Chrome did not start. ${browserLog}`);
  connection = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done, fail) => { connection.onopen = done; connection.onerror = fail; });

  let messageId = 0;
  const pending = new Map(), errors = [], warnings = [], requests = new Set();
  connection.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const { method, params } = message;
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled') {
      const line = params.args.map(arg => arg.description ?? arg.value).join(' ');
      if (params.type === 'error' || params.type === 'assert') errors.push(line);
      if (params.type === 'warning') warnings.push(line);
    }
    if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) {
      const url = new URL(params.request.url);
      requests.add(`${params.request.method} ${url.origin === origin ? url.pathname : url.href}`);
    }
    if (method === 'Network.responseReceived' && params.response.status >= 400) errors.push(`${params.response.status} ${params.response.url}`);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.fail(new Error(message.error.message));
    else request.done(message.result);
  };
  const call = (method, params = {}) => new Promise((done, fail) => {
    const id = ++messageId;
    const timer = setTimeout(() => {
      pending.delete(id);
      fail(new Error(`CDP request timed out: ${method}`));
    }, 180000);
    pending.set(id, { done, fail, timer });
    connection.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const navigate = async query => {
    await call('Page.navigate', { url: site.url + query });
    for (let tries = 0; tries < 150; tries++) {
      assert.deepEqual(errors, []);
      try {
        if (await evaluate(`location.search === ${JSON.stringify(query)} && document.readyState === "complete"
          && typeof window.drivePersistence === "object"`)) return;
      } catch (error) {
        if (!/context/i.test(error.message)) throw error;
      }
      await wait(100);
    }
    throw new Error(`Page failed to load ${query}`);
  };
  const run = expression => evaluate(`organicCityDrive.then(drive => ${expression})`);
  const key = async (code, value, down) => call('Input.dispatchKeyEvent', {
    type: down ? 'rawKeyDown' : 'keyUp', code, key: value, windowsVirtualKeyCode: value.toUpperCase().charCodeAt(0),
  });
  const capture = async name => {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    const bytes = Buffer.from(data, 'base64');
    await writeFile(join(output, name), bytes);
    return digest(bytes);
  };

  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const calls = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        calls.push([method, args[0] ?? null]);
        return original.apply(this, args);
      };
    }
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) { calls.push(['indexedDB', args[0]]); return open.apply(this, args); };
    window.drivePersistence = calls;
  })()` });

  await navigate('?replay=1');
  assert.equal(await evaluate('!window.organicCityDrive && !document.querySelector("#start").hidden'), true);
  if (street) {
    const results = {};
    for (const seed of seeds) {
      try {
        await navigate(`?world=street&replay=1&seed=${seed}`);
      } catch (error) {
        const failure = errors.find(line => /Street drive city/.test(line));
        if (!failure) throw error;
        results[seed] = { status: 'no-fit', reason: failure.split('\n')[0] };
        errors.length = 0;
        console.log(`${seed}: no-fit`);
        continue;
      }
      const initial = await run('drive.checks.spawn()');
      assert.match(initial.device.webgl, /^WebGL 2/);
      assert.equal(initial.seed, seed);
      await key('KeyW', 'w', true);
      const drive = await run('drive.checks.drive()');
      await key('KeyW', 'w', false);
      const picture = `street-${seed}.png`;
      const screenshotSha256 = await capture(picture);
      const obb = await run('drive.checks.obb()');
      const curb = await run('drive.checks.curb()');
      const curbPicture = `street-curb-${seed}.png`;
      const curbSha256 = await capture(curbPicture);
      assert.deepEqual(await evaluate('window.drivePersistence'), []);
      results[seed] = { status: 'ok', initial, drive, obb, curb, screenshot: { picture, screenshotSha256 }, curbScreenshot: { picture: curbPicture, screenshotSha256: curbSha256 } };
      console.log(`${seed}: ${initial.cells} cells; ${initial.placements} placements; ${drive.ticks} ticks, ${drive.seams} seams, ${Math.round(drive.distance)} m; obb ${obb.id}; curb ${curb.id} slow ${curb.slow.hp} fast -${curb.fast.damage.toFixed(2)} hp`);
    }
    assert.deepEqual(errors, []);
    assert([...requests].every(path => /^GET \/($|drive\.js$|favicon\.ico$|(?:assets|draco|basis)\/)/.test(path)), [...requests].join('\n'));
    const report = {
      schema: 'organic-street-drive-webgl2-v1', angle, bundleSha256: digest(site.bundle),
      sourceInputs: site.inputs.filter(path => !path.startsWith('node_modules/')),
      seeds: results, requests: [...requests].sort(), warnings, errors,
    };
    await writeFile(join(output, 'replay.json'), `${JSON.stringify(report, null, 2)}\n`);
  } else {
    const results = {};
    for (const { name, seed } of fixtures) {
      await navigate(`?world=organic&replay=1&fixture=${name}&seed=${seed}`);
      const initial = await run('drive.checks.spawn()');
      assert.match(initial.device.webgl, /^WebGL 2/);
      assert.equal(initial.seed, seed);
      if (name === 'signed') assert(initial.spawn.x < 0 && initial.cell.i < 0);
      await key('KeyW', 'w', true);
      const seam = await run('drive.checks.driveSeam()');
      await key('KeyW', 'w', false);
      const picture = `${name}-seam.png`;
      const screenshotSha256 = await capture(picture);
      const safety = await run('drive.checks.safety()');
      await key('KeyE', 'e', true);
      await key('KeyE', 'e', false);
      const recovery = await run('drive.checks.recovered()');
      await key('KeyR', 'r', true);
      await key('KeyR', 'r', false);
      const restart = await run('drive.checks.restarted()');
      assert.deepEqual(await evaluate('window.drivePersistence'), []);
      assert.deepEqual(await evaluate('[Object.keys(localStorage), Object.keys(sessionStorage), document.cookie]'), [[], [], '']);
      results[name] = { initial, seam, screenshot: { picture, screenshotSha256 }, safety, recovery, restart };
      console.log(`${name}: ${seam.ticks} fixed ticks; ${seam.startCell} to ${seam.endCell}; WebGL2`);
    }

    await navigate('?world=organic&replay=1');
    const fresh = await run('({ seed: drive.runtime.district.descriptor.recipe.seed, epoch: drive.runtime.epoch })');
    await key('KeyR', 'r', true);
    await key('KeyR', 'r', false);
    const freshRestart = await run('({ seed: drive.runtime.district.descriptor.recipe.seed, epoch: drive.runtime.epoch })');
    assert.match(fresh.seed, /^[\da-f]{32}$/);
    assert.match(freshRestart.seed, /^[\da-f]{32}$/);
    assert.notEqual(fresh.seed, freshRestart.seed);
    assert(freshRestart.epoch > fresh.epoch);
    assert.deepEqual(await evaluate('window.drivePersistence'), []);
    assert.deepEqual(errors, []);
    assert([...requests].every(path => /^GET \/($|drive\.js$|favicon\.ico$|(?:assets|draco|basis)\/)/.test(path)), [...requests].join('\n'));
    const report = {
      schema: 'organic-city-drive-webgl2-v1', angle, bundleSha256: digest(site.bundle),
      sourceInputs: site.inputs.filter(path => !path.startsWith('node_modules/')),
      fixtures: results, fresh, freshRestart, requests: [...requests].sort(), warnings, errors,
    };
    await writeFile(join(output, 'replay.json'), `${JSON.stringify(report, null, 2)}\n`);
  }
} finally {
  connection?.close();
  if (browser && browser.exitCode === null) {
    const exited = new Promise(done => browser.once('exit', done));
    browser.kill();
    await Promise.race([exited, wait(3000)]);
  }
  if (server) await new Promise(done => server.close(done));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
