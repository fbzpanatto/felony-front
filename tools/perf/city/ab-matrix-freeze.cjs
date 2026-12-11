/**
 * A/B do congelamento de matriz, na mesma sessão e na mesma cena (não faz parte do projeto).
 *
 *  1) espera a cidade carregar, zera a sonda, mede com `matrixAutoUpdate = false` (novo);
 *  2) descongela tudo em runtime via `window.__nh.graphics.scene`, zera e mede de novo
 *     (comportamento antigo, `matrixAutoUpdate = true`);
 *  3) imprime a comparação.
 *
 * Uso: node measure-ab.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE_S = Number(process.argv[2] || 18);
const PORT = 9334;
const PROFILE = '/tmp/measure-ab-profile';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(path) {
  return new Promise((res, rej) => {
    http
      .get({ host: '127.0.0.1', port: PORT, path }, (r) => {
        let d = '';
        r.on('data', (c) => (d += c));
        r.on('end', () => {
          try {
            res(JSON.parse(d));
          } catch (e) {
            rej(e);
          }
        });
      })
      .on('error', rej);
  });
}

function summarize(tag, dump) {
  const d = JSON.parse(dump);
  const sc = d.meta.scene || {};
  const get = (w, n) => (w.spans[n] ? w.spans[n].avg : 0);
  const w = d.windows.filter((x) => x.work.avg > 0);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const r = {
    tag,
    janelas: d.windows.length,
    fps: avg(d.windows.map((x) => x.fps)),
    gap95: avg(d.windows.map((x) => x.gap.p95)),
    work: avg(w.map((x) => x.work.avg)),
    cena: avg(d.windows.map((x) => get(x, 'post.scene'))),
    gfx: avg(d.windows.map((x) => get(x, 'gfx.render'))),
    city: avg(d.windows.map((x) => get(x, 'city.update'))),
    police: avg(d.windows.map((x) => get(x, 'police.update'))),
    traffic: avg(d.windows.map((x) => get(x, 'traffic.update'))),
    draws: avg(d.windows.map((x) => x.calls)),
    objetos: sc.objects,
    congelados: sc.frozen,
    tris: avg(d.windows.map((x) => x.tris)),
  };
  return r;
}

function table(a, b) {
  const f = (v) => (typeof v === 'number' ? v.toFixed(2) : String(v));
  const rows = Object.keys(a).filter((k) => k !== 'tag');
  console.log(`\n${'medida'.padEnd(12)} ${'congelado'.padStart(10)} ${'descongelado'.padStart(13)}   delta`);
  for (const k of rows) {
    const d = typeof a[k] === 'number' && typeof b[k] === 'number' ? (a[k] - b[k]).toFixed(2) : '';
    console.log(`${k.padEnd(12)} ${f(a[k]).padStart(10)} ${f(b[k]).padStart(13)}   ${d}`);
  }
  console.log('(delta positivo = congelado é MAIOR; para cena/work/draws menor é melhor)');
}

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn(
    'google-chrome',
    [
      '--use-angle=vulkan',
      '--ignore-gpu-blocklist',
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1600,900',
      `--user-data-dir=${PROFILE}`,
      `--remote-debugging-port=${PORT}`,
      'about:blank',
    ],
    { env, stdio: 'ignore' }
  );

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try {
      targets = await getJSON('/json/list');
      if (targets && targets.length) break;
    } catch {
      /* subindo */
    }
    await sleep(500);
  }
  if (!targets || !targets.length) {
    console.log('ERRO: Chrome não expôs alvo de debug');
    chrome.kill();
    process.exit(1);
  }

  const page = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg.result);
      pending.delete(msg.id);
    }
  };
  await new Promise((r) => (ws.onopen = r));
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r && r.result ? r.result.value : undefined;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando o jogo (15s)...');
  await sleep(15000);

  const info = await evaluate(
    "JSON.stringify({ perf: !!(window.perf && window.perf.enabled), nh: !!(window.__nh && window.__nh.graphics && window.__nh.graphics.scene), gpu: (window.perf && window.perf.enabled) ? JSON.parse(window.perf.dump()).meta.scene.gl.renderer : '' })"
  );
  console.log('estado:', info);
  const st = JSON.parse(info || '{}');
  if (!st.perf || !st.nh) {
    console.log('ERRO: sonda ou cena indisponíveis — abortando');
    chrome.kill();
    process.exit(1);
  }

  // Fase 1: congelado (código novo)
  await evaluate('window.perf.reset(); "ok"');
  await sleep(PHASE_S * 1000);
  const dumpA = await evaluate('window.perf.dump()');
  const A = summarize('congelado', dumpA);

  // Fase 2: descongela tudo em runtime = comportamento antigo
  const unfrozen = await evaluate(
    '(function(){var s=window.__nh.graphics.scene;var n=0;s.traverse(function(o){if(!o.matrixAutoUpdate){o.matrixAutoUpdate=true;n++;}});window.perf.reset();return n;})()'
  );
  console.log(`descongelados ${unfrozen} objetos`);
  await sleep(PHASE_S * 1000);
  const dumpB = await evaluate('window.perf.dump()');
  const B = summarize('descongelado', dumpB);

  console.log(`\nGPU: ${JSON.parse(dumpA).meta.scene.gl.renderer}`);
  console.log(`buffer: ${JSON.parse(dumpA).meta.scene.drawingBuffer} | objetos: ${A.objetos} | por tipo: ${JSON.stringify(JSON.parse(dumpA).meta.scene.byType)}`);
  table(A, B);

  try {
    ws.close();
  } catch {}
  chrome.kill();
  await sleep(500);
  process.exit(0);
})();
