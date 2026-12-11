/**
 * A/B do custo interno do BatchedMesh (não faz parte do projeto).
 *
 * Com `perObjectFrustumCulled`/`sortObjects` ligados (padrão do Three), cada lote reavalia
 * e reordena suas instâncias a cada quadro. Aqui medimos com os padrões e depois com os
 * dois desligados, na mesma cena.
 *
 * Uso: node measure-batch.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE = Number(process.argv[2] || 14);
const PORT = 9338;
const PROFILE = '/tmp/measure-batch-profile';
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

const SET = (mode) => `(function(){
  var s = window.__nh.graphics.scene, n = 0, t = 0;
  s.traverse(function(o){
    if (!o.isBatchedMesh) return;
    n++;
    var transparent = o.material && o.material.transparent === true;
    if (${JSON.stringify(mode)} === 'off') {
      // só opacos: transparentes precisam da ordenação para misturar certo
      if (!transparent) { o.perObjectFrustumCulled = false; o.sortObjects = false; t++; }
    } else {
      o.perObjectFrustumCulled = true; o.sortObjects = true;
    }
  });
  return n + ' lotes, ' + t + ' ajustados';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  return JSON.stringify({
    cena: avg(w.map(function(x){ return (x.spans['post.scene']||{}).avg || 0; })),
    work: avg(w.map(function(x){ return x.work.avg; })),
    fps: avg(w.map(function(x){ return x.fps; })),
    gap95: avg(w.map(function(x){ return x.gap.p95; })),
    draws: avg(w.map(function(x){ return x.calls; })),
    tris: avg(w.map(function(x){ return x.tris; })),
    janelas: w.length
  });
})()`;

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
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r && r.result ? r.result.value : undefined; };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando (15s)...');
  await sleep(15000);

  const phase = async (tag, mode) => {
    const st = await ev(SET(mode));
    await ev('window.perf.reset(); "ok"');
    await sleep(PHASE * 1000);
    const s = JSON.parse(await ev(READ));
    console.log(`${tag.padEnd(22)} cena ${s.cena.toFixed(2)}ms | work ${s.work.toFixed(2)}ms | fps ${s.fps.toFixed(1)} | gap95 ${s.gap95.toFixed(1)} | draws ${s.draws.toFixed(0)} | tris ${s.tris.toFixed(0)}  [${st}]`);
    return s;
  };

  const padrao = await phase('padrão (Three)', 'on');
  const otim = await phase('culling+sort off', 'off');
  const padrao2 = await phase('padrão de novo', 'on');
  const otim2 = await phase('otimizado de novo', 'off');

  const dPadrao = (padrao.cena + padrao2.cena) / 2;
  const dOtim = (otim.cena + otim2.cena) / 2;
  console.log(`\nGANHO: cena ${dPadrao.toFixed(2)}ms -> ${dOtim.toFixed(2)}ms  =  ${(dPadrao - dOtim).toFixed(2)} ms a menos`);
  console.log(`work ${((padrao.work + padrao2.work) / 2).toFixed(2)}ms -> ${((otim.work + otim2.work) / 2).toFixed(2)}ms | draws ${((padrao.draws + padrao2.draws) / 2).toFixed(0)} -> ${((otim.draws + otim2.draws) / 2).toFixed(0)} | tris ${((padrao.tris + padrao2.tris) / 2).toFixed(0)} -> ${((otim.tris + otim2.tris) / 2).toFixed(0)}`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
