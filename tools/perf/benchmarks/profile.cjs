/**
 * Perfil de CPU do jogo em execução (não faz parte do projeto).
 *
 * Usa o Profiler do DevTools Protocol, agrega o tempo próprio (self time) por função e
 * imprime o ranking. É o que diz, sem chute, onde os ~7 ms de CPU do render são gastos.
 *
 * Uso: node measure-profile.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN = Number(process.argv[2] || 12);
const PORT = 9341;
const PROFILE = '/tmp/measure-profile-cpu';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
    '--no-default-browser-check', '--window-size=1600,900',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch { /* subindo */ }
    await sleep(500);
  }
  if (!targets || !targets.length) { console.log('ERRO: sem alvo'); chrome.kill(); process.exit(1); }

  const page = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (m, p) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
  ws.onmessage = (evt) => { const msg = JSON.parse(evt.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } };
  await new Promise((r) => (ws.onopen = r));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Profiler.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando (15s)...');
  await sleep(15000);
  const diag = await send('Runtime.evaluate', {
    expression:
      "JSON.stringify({url: location.href, perf: !!window.perf, nh: !!window.__nh, txt: document.body.innerText.slice(0,60), canvas: !!document.querySelector('canvas'), raf: typeof requestAnimationFrame})",
    returnByValue: true,
  });
  console.log('diagnóstico:', diag && diag.result ? diag.result.value : JSON.stringify(diag).slice(0, 200));
  await send('Runtime.evaluate', { expression: 'window.perf.reset(); "ok"' });

  console.log(`perfilando ${RUN}s...`);
  await send('Profiler.start');
  await sleep(RUN * 1000);
  const res = await send('Profiler.stop');
  const prof = res.profile;

  const dumpRes = await send('Runtime.evaluate', { expression: 'window.perf.dump()', returnByValue: true });
  const dump = dumpRes && dumpRes.result ? dumpRes.result.value : '{}';
  let info = { f: 0, cena: 0 };
  try {
    const dd = JSON.parse(dump);
    let n = 0;
    let s = 0;
    let c = 0;
    for (const w of dd.windows) {
      n += w.frames;
      const v = w.spans['post.scene'];
      if (v && v.n) { s += v.avg * v.n; c += v.n; }
    }
    info = { f: n, cena: c ? s / c : 0 };
  } catch (e) {
    console.log('aviso: não consegui ler o dump da sonda:', String(e).slice(0, 80));
  }
  console.log(`quadros: ${info.f} | cena média: ${info.cena.toFixed(2)} ms/quadro`);

  const byId = new Map();
  for (const n of prof.nodes) byId.set(n.id, n);
  const self = new Map();
  const samples = prof.samples;
  const deltas = prof.timeDeltas;
  for (let i = 0; i < samples.length; i++) {
    const node = byId.get(samples[i]);
    if (!node) continue;
    const cf = node.callFrame;
    const key = `${cf.functionName || '(anônima)'}  @  ${(cf.url || '').replace(/^.*\//, '').slice(0, 40)}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (deltas[i] || 0));
  }

  const rows = [...self.entries()].sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  console.log(`\ntempo total de CPU amostrado: ${(total / 1000).toFixed(0)} ms em ${RUN}s (~${(total / 1000 / RUN).toFixed(1)} ms por segundo de jogo)`);
  console.log('\nTOP 25 funções por tempo próprio (self time):');
  console.log(`  ${'ms/quadro'.padStart(10)}  ${'total ms'.padStart(9)}  função`);
  for (const [k, v] of rows.slice(0, 25)) {
    const perFrame = info.f > 0 ? v / 1000 / info.f : 0;
    console.log(`  ${perFrame.toFixed(3).padStart(10)}  ${(v / 1000).toFixed(0).padStart(9)}  ${k}`);
  }

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
