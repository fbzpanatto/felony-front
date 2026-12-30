'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

const assets = path.resolve(__dirname, '../../public');
const evidence = process.argv[2] ? path.resolve(process.argv[2]) : null;
const requested = [];

const page = `<!doctype html>
<meta charset="utf-8">
<button id="activate">Activate audio</button>
<script>
const errors = [];
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const moduleUrl = new URL('./pvae/charger-engine.js', document.baseURI);

function measure(signal) {
  let finite = true, total = 0, peak = 0;
  for (const sample of signal) {
    finite &&= Number.isFinite(sample);
    total += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  return { finite, rms: Math.sqrt(total / signal.length), peak };
}

async function createEngine(context, vehicle, rpm = 3000, trial = 0) {
  await context.audioWorklet.addModule(moduleUrl);
  const node = new AudioWorkletNode(context, 'charger-engine', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { vehicle, trial },
  });
  node.addEventListener('processorerror', () => errors.push('processorerror'));
  node.parameters.get('rpm').value = rpm;
  node.parameters.get('load').value = 0.6;
  return node;
}

async function offline(rate, vehicle, rpm, trial) {
  const context = new OfflineAudioContext(1, Math.round(rate * 1.15), rate);
  const node = await createEngine(context, vehicle, rpm, trial);
  node.connect(context.destination);
  const gate = node.parameters.get('gate');
  gate.setValueAtTime(1, 0.13);
  gate.setValueAtTime(0, 0.85);
  const buffer = await context.startRendering();
  const samples = buffer.getChannelData(0);
  const metric = (from, to) => measure(samples.subarray(Math.round(from * rate), Math.round(to * rate)));
  return {
    vehicle, nativeSampleRate: buffer.sampleRate, channelCount: buffer.numberOfChannels,
    before: metric(0, 0.1), sounding: metric(0.25, 0.75), after: metric(0.95, 1.15),
  };
}

async function probe(gesture) {
  const context = new AudioContext();
  await context.resume();
  const moduleProbe = await createEngine(context);
  const analyzer = context.createAnalyser();
  const speakerGain = context.createGain();
  speakerGain.gain.value = 0;
  moduleProbe.connect(analyzer).connect(speakerGain).connect(context.destination);
  const samples = new Float32Array(analyzer.fftSize);

  await sleep(130);
  analyzer.getFloatTimeDomainData(samples);
  const before = measure(samples);
  moduleProbe.parameters.get('gate').value = 1;
  await sleep(150);
  analyzer.getFloatTimeDomainData(samples);
  const sounding = measure(samples);
  moduleProbe.port.postMessage('stop');
  await sleep(150);
  analyzer.getFloatTimeDomainData(samples);
  const after = measure(samples);
  const live = { state: context.state, nativeSampleRate: context.sampleRate, before, sounding, after };
  await context.close();

  const { vehicleAudio } = await import('/pvae/vehicle-audio.js');
  const renders = [];
  for (const [vehicle, entry] of Object.entries(vehicleAudio)) {
    if (!entry.transmission) continue;
    for (let trial = 0; trial <= (entry.trials?.length ?? 0); trial++) {
      for (const rate of [44100, 48000]) renders.push(await offline(rate, vehicle, entry.transmission.redlineRpm, trial));
    }
  }

  return {
    secureContext: isSecureContext,
    sameOrigin: moduleUrl.origin === location.origin,
    gesture, live, offline: renders, errors,
  };
}

document.querySelector('button').addEventListener('click', event => {
  window.result = probe(event.isTrusted && navigator.userActivation.isActive);
}, { once: true });
</script>`;

const modules = ['charger-engine', 'vehicle-audio', 'pipe-engine-dsp', 'pipe-engine-parts', 'pipe-engine-exhaust', 'pipe-engine-voices',
  'pipe-engine-fours', 'pipe-engine-sixes', 'pipe-engine-eights', 'pipe-engine-work']
  .map((name) => `/pvae/${name}.js`);

const server = createServer((request, response) => {
  requested.push(request.url);
  if (request.url === '/') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(page);
  } else if (modules.includes(request.url)) {
    response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
    fs.createReadStream(path.join(assets, request.url.slice(1))).pipe(response);
  } else {
    response.writeHead(404).end();
  }
});

async function until(receive, attempts = 120) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await receive();
    if (result) return result;
    await wait(50);
  }
  throw new Error('Chrome probe timed out');
}

async function releaseProfile(chrome, closed, profile) {
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
  const didClose = () => Promise.race([closed, wait(2000, false, { ref: false })]);
  if (!(await didClose())) {
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
    if (!(await didClose())) throw new Error(`Chrome did not close; retained temporary profile ${profile}`);
  }
  await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}

async function run() {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const browserOrigin = `http://127.0.0.1:${address.port}`;
  const browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'pvae-charger-g2-chrome-'));
  const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-dev-shm-usage',
    '--disable-gpu', '--remote-debugging-port=0',
    `--user-data-dir=${browserProfile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const chromeClosed = new Promise((resolve) => chrome.once('close', () => resolve(true)));
  let chromiumLog = '';
  chrome.stderr.on('data', (chunk) => { chromiumLog += chunk; });
  const chromeFailure = new Promise((_, reject) => {
    chrome.once('error', reject);
    chrome.once('exit', (code) => reject(new Error(`Chrome exited before the probe finished (${code})`)));
  });
  const probeTimeout = wait(20000, null, { ref: false }).then(() => {
    throw new Error('Chrome did not complete the probe in 20 seconds');
  });
  let socket;
  let probeFailed = false;
  try {
    return await Promise.race([chromeFailure, probeTimeout, (async () => {
      const portPath = path.join(browserProfile, 'DevToolsActivePort');
      const cdpPort = await until(() => fs.existsSync(portPath) && parseInt(fs.readFileSync(portPath, 'utf8'), 10));
      const base = `http://127.0.0.1:${cdpPort}`;
      const targets = await (await fetch(`${base}/json/list`)).json();
      const target = targets.find((entry) => entry.type === 'page');
      const version = await (await fetch(`${base}/json/version`)).json();
      socket = new WebSocket(target.webSocketDebuggerUrl);
      const pending = new Map();
      let nextId = 0;
      socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        const call = pending.get(message.id);
        if (!call) return;
        pending.delete(message.id);
        if (message.error) call.reject(new Error(message.error.message));
        else call.resolve(message.result);
      });
      await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
      });
      const send = (method, params) => new Promise((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async (expression, awaitPromise = false) => {
        const result = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
        if (result.exceptionDetails) {
          throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        }
        return result.result.value;
      };

      await send('Page.navigate', { url: browserOrigin });
      await until(() => evaluate("typeof probe === 'function'"));
      await send('Page.bringToFront');
      const { x, y } = await evaluate(`(() => {
        const bounds = document.querySelector('button').getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      })()`);
      const mouseEvent = { x, y, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouseEvent });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouseEvent });
      await until(() => evaluate("typeof window.result?.then === 'function'"));
      const timeout = 'new Promise((_, reject) => setTimeout(() => reject(new Error("Page probe timed out")), 10000))';
      const report = await evaluate(`Promise.race([window.result, ${timeout}])`, true);
      assert.equal(report.secureContext, true);
      assert.equal(report.sameOrigin, true);
      assert.equal(report.gesture, true);
      assert.equal(report.live.state, 'running');
      assert.ok(report.offline.length > 0);
      assert.deepEqual([...new Set(report.offline.map((probe) => probe.nativeSampleRate))], [44100, 48000]);
      assert.deepEqual(report.errors, []);
      for (const probe of [report.live, ...report.offline]) {
        assert.equal(probe.before.peak, 0);
        assert.equal(probe.after.peak, 0);
        assert.equal(probe.sounding.finite, true);
        assert.ok(probe.sounding.rms > 0.01);
        assert.ok(probe.sounding.peak < 10 ** (-1 / 20));
      }
      for (const module of modules) assert.ok(requested.includes(module), module);
      return { browser: version.Browser, browserOrigin, requested, ...report };
    })()]);
  } catch (error) {
    probeFailed = true;
    throw error;
  } finally {
    socket?.close();
    try {
      const cleanup = await Promise.allSettled([
        releaseProfile(chrome, chromeClosed, browserProfile),
        new Promise((resolve) => server.close(resolve)),
      ]);
      if (evidence) {
        fs.mkdirSync(evidence, { recursive: true });
        fs.writeFileSync(path.join(evidence, 'charger-worklet-chrome.log'), chromiumLog);
      }
      const profileResult = cleanup[0];
      if (profileResult.status === 'rejected') throw profileResult.reason;
    } catch (error) {
      if (!probeFailed) throw error;
      console.error('Chrome probe cleanup also failed:', error);
    }
  }
}

run().then((report) => console.log(JSON.stringify(report, null, 2))).catch((error) => {
  server.close();
  console.error(error);
  process.exitCode = 1;
});
