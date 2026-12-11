/**
 * A/B do culling por alcance (não faz parte do projeto).
 *
 * Fase 1: código novo (chunks fora de ±2 ficam invisíveis, render pula a subárvore).
 * Fase 2: força `visible = true` em todos os grupos de chunk = comportamento antigo.
 *
 * Uso: node measure-vis.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE = Number(process.argv[2] || 14);
const PORT = 9337;
const PROFILE = '/tmp/measure-vis-profile';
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

const HELPERS = `(function(){
  window.__vis = function(mode){
    var s = window.__nh.graphics.scene, n = 0, vis = 0;
    s.children.forEach(function(o){
      if (o.type === 'Group' && o.children.some(function(c){ return c.isBatchedMesh; })) {
        n++;
        if (mode === 'all') o.visible = true;
        if (o.visible) vis++;
      }
    });
    return n + ' chunks, ' + vis + ' visiveis';
  };
  return 'ok';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  return JSON.stringify({
    cena: avg(w.map(function(x){ return (x.spans['post.scene']||{}).avg || 0; })),
    work: avg(w.map(function(x){ return x.work.avg; })),
    gap95: avg(w.map(function(x){ return x.gap.p95; })),
    fps: avg(w.map(function(x){ return x.fps; })),
    draws: avg(w.map(function(x){ return x.calls; })),
    tris: avg(w.map(function(x){ return x.tris; })),
    objetos: d.meta.scene.objects,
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
  await ev(HELPERS);

  const phase = async (tag, mode) => {
    const state = await ev(`window.__vis(${JSON.stringify(mode)})`);
    await ev('window.perf.reset(); "ok"');
    await sleep(PHASE * 1000);
    const s = JSON.parse(await ev(READ));
    console.log(`${tag.padEnd(18)} cena ${s.cena.toFixed(2)}ms | work ${s.work.toFixed(2)}ms | gap95 ${s.gap95.toFixed(1)} | fps ${s.fps.toFixed(1)} | draws ${s.draws.toFixed(0)} | tris ${s.tris.toFixed(0)} | [${state}]`);
    return s;
  };

  // 'keep' = deixa o código decidir; 'all' = comportamento antigo (tudo visível)
  const novo = await phase('código novo', 'keep');
  const antigo = await phase('comport. antigo', 'all');
  const novo2 = await phase('código novo (2)', 'keep');

  console.log(`\nGANHO DO CULLING: cena ${(antigo.cena - novo2.cena).toFixed(2)} ms | work ${(antigo.work - novo2.work).toFixed(2)} ms`);
  console.log(`(buffer ${JSON.parse(await ev('window.perf.dump()')).meta.scene.drawingBuffer}, GPU NVIDIA)`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
