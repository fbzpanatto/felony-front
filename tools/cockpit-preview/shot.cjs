#!/usr/bin/env node
// Pictures of a car interior from the driver's seat, under the game's own light and anime pass. Usage:
//   node tools/cockpit-preview/shot.cjs <type> [name='{"yaw":0.8}' ...]   pictures; six standard views when none is given
//   node tools/cockpit-preview/shot.cjs <type> --probe                    sections of the body, before modelling
//   node tools/cockpit-preview/shot.cjs <type> --cost                     frame time with and without the interior
// The options of a picture are the fields of `Shot` in bench.ts, plus `pick`: pixels whose parts are listed, as [[x, y], ...]. GPU_ICD picks another Vulkan driver file.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');
const { buildSync } = require(path.join(ROOT, 'node_modules/esbuild'));
const STANDARD = {
  front: {},
  left: { yaw: 0.9, pitch: -0.2 },
  right: { yaw: -0.8, pitch: -0.35 },
  curve: { time: 17.4, side: 9, steer: 0.2, heading: 1 },
  night: { time: 22, behind: [{ at: [3.6, 0, -30] }, { at: [0.4, 0, -10] }] },
  wreck: { health: 0.2, nitro: 0.1, spent: true, over: true, behind: [{ at: [3.4, 0, -16], paint: '#d0a020' }] },
};

const [type, ...args] = process.argv.slice(2);
if (!type || type.startsWith('--')) {
  console.error("usage: node tools/cockpit-preview/shot.cjs <type> [--probe | --cost | name='{...}' ...]");
  process.exit(1);
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const shots = args.filter(a => !a.startsWith('--')).map(a => [a.slice(0, a.indexOf('=')), JSON.parse(a.slice(a.indexOf('=') + 1))]);
const icd = process.env.GPU_ICD ?? '/usr/share/vulkan/icd.d/intel_icd.json';

async function main() {
  const { contents } = buildSync({
    entryPoints: [path.join(__dirname, 'bench.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', logLevel: 'error', tsconfig: path.join(ROOT, 'tsconfig.json'),
  }).outputFiles[0];
  const page = '<style>@font-face{font-family:"Russo One";src:url(/fonts/russo-one-400.woff2)}</style><body style="margin:0"><script src="/bench.js"></script>';
  const server = http.createServer((req, res) => {
    const route = new URL(req.url, 'http://localhost').pathname;
    if (route === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(page);
    if (route === '/bench.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(contents);
    fs.createReadStream(path.join(ROOT, 'public', path.posix.normalize(route))).on('error', () => res.writeHead(404).end()).pipe(res);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-'));
  const vulkan = fs.existsSync(icd) ? { VK_DRIVER_FILES: icd, VK_ICD_FILENAMES: icd } : {};
  const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
    '--headless=new', '--no-first-run', '--ignore-gpu-blocklist', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    ...(fs.existsSync(icd) ? ['--use-angle=vulkan'] : []), 'about:blank',
  ], { stdio: 'ignore', env: { ...process.env, ...vulkan } });
  let socket;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await wait(100);
    const [port] = fs.readFileSync(portFile, 'utf8').split('\n');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description);
      if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) console.error(m.params.args.map(a => String(a.value ?? a.description).slice(0, 1200)).join(' '));
    };
    const send = (method, params = {}) => new Promise(resolve => { pending.set(++id, m => resolve(m.result ?? {})); socket.send(JSON.stringify({ id, method, params })); });
    const run = async expression => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?type=${encodeURIComponent(type)}` });
    let ready = false;
    for (let i = 0; i < 300 && !ready; i++) { ready = await run('!!window.bench?.ready()'); if (!ready) await wait(100); }
    if (!ready) throw new Error(`${type} never showed a glb_glass mesh: key 5 needs one`);
    console.log(await run('bench.gpu()'), '| cabin triangles', await run('bench.triangles()'));

    if (args.includes('--probe')) for (const [title, rows] of Object.entries(await run('bench.probe()'))) console.log(`\n${title}\n${rows.join('\n')}`);
    if (args.includes('--cost')) console.log(JSON.stringify(await run('bench.cost()')));
    if (args.some(a => a.startsWith('--'))) return;
    fs.mkdirSync(OUT, { recursive: true });
    for (const [name, options] of shots.length ? shots : Object.entries(STANDARD)) {
      await run(`bench.shoot(${JSON.stringify(options)})`);
      for (const [x, y] of options.pick ?? []) console.log(`${name} ${x},${y}\n  ${(await run(`bench.pick(${x}, ${y})`)).join('\n  ')}`);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT, `${type}-${name}.png`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(path.relative(ROOT, file));
    }
  } finally {
    socket?.close();
    chrome.kill();
    server.close();
    await wait(300);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
main().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
