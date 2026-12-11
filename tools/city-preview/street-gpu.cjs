const { execFileSync, spawn } = require('node:child_process');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: sleep } = require('node:timers/promises');

const root = path.resolve(__dirname, '../..');
const out = path.join(__dirname, 'out');
const profile = mkdtempSync(path.join(tmpdir(), 'felony-street-gpu-'));
mkdirSync(out, { recursive: true });
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [
  path.join(__dirname, 'street-gpu.ts'), '--bundle', '--format=iife', '--log-level=error',
  `--outfile=${path.join(out, 'street-gpu.js')}`,
]);
const html = path.join(out, 'street-gpu.html');
writeFileSync(html, '<body style="margin:0"><script src="street-gpu.js"></script>');

const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
  '--headless=new', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--allow-file-access-from-files',
  '--no-first-run', '--window-size=1280,720', '--force-device-scale-factor=1',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, pathToFileURL(html).href,
], { stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' },
});

async function run() {
  let target;
  for (let attempt = 0; attempt < 100 && !target; attempt++) {
    if (chrome.exitCode !== null) throw new Error(`Chrome exited with code ${chrome.exitCode}`);
    try {
      const port = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = tabs.find(tab => tab.url === pathToFileURL(html).href);
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code ?? error.cause?.code)) throw error;
    }
    if (!target) await sleep(150);
  }
  if (!target) throw new Error('Chrome never opened the benchmark');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    for (let id = 1; id <= 150; id++) {
      const { result, error } = await new Promise(resolve => {
        socket.addEventListener('message', event => resolve(JSON.parse(event.data)), { once: true });
        socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: {
          expression: '({ ...document.body?.dataset })', returnByValue: true,
        } }));
      });
      if (error) throw new Error(error.message);
      const data = result.result.value ?? {};
      if (data.error) throw new Error(data.error);
      if (data.result) {
        const resultPath = process.argv[2] || path.join(out, 'street-gpu.json');
        writeFileSync(resultPath, data.result);
        console.log(resultPath);
        return;
      }
      await sleep(750);
    }
    throw new Error('GPU benchmark timed out');
  } finally {
    socket.close();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => chrome.kill());
