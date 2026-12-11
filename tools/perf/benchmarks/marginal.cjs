/**
 * Custo marginal por desenho (não faz parte do projeto).
 *
 * Mede a cena normal, depois com metade dos chunks escondidos e depois com todos, para
 * ajustar `cena = fixo + k * draws`. Com `k` em mãos dá para prever o ganho de reduzir
 * lotes sem chutar.
 *
 * Uso: node measure-marginal.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE = Number(process.argv[2] || 12);
const PORT = 9336;
const PROFILE = '/tmp/measure-marginal-profile';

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

const HELPERS = `(function(){
  if (!window.__exp) {
    window.__exp = {};
    window.__exp.batches = function(){
      var s = window.__nh.graphics.scene, out = [];
      s.children.forEach(function(o){
        if (o.type === 'Group' && o.children.some(function(c){ return c.isBatchedMesh; })) out.push(o);
      });
      return out;
    };
    window.__exp.mesh = function(){ return window.__nh.graphics.renderer; };
    window.__exp.stats = function(){
      var s = window.__nh.graphics.scene;
      var bm = 0; s.traverse(function(o){ if (o.isBatchedMesh) bm++; });
      return bm;
    };
  }
  return 'ok';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  var sc = d.meta.scene;
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  return JSON.stringify({
    cena: avg(w.map(function(x){ return (x.spans['post.scene']||{}).avg || 0; })),
    gfx: avg(w.map(function(x){ return (x.spans['gfx.render']||{}).avg || 0; })),
    work: avg(w.map(function(x){ return x.work.avg; })),
    fps: avg(w.map(function(x){ return x.fps; })),
    draws: avg(w.map(function(x){ return x.calls; })),
    tris: avg(w.map(function(x){ return x.tris; })),
    objetos: sc.objects,
    batched: sc.batched,
    janelas: w.length
  });
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn(
    'google-chrome',
    [
      '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
      '--no-default-browser-check', '--window-size=1600,900',
      `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
    ],
    { env, stdio: 'ignore' }
  );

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
  ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } };
  await new Promise((r) => (ws.onopen = r));
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r && r.result ? r.result.value : undefined; };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando (15s)...');
  await sleep(15000);
  await ev(HELPERS);
  const nChunks = await ev('window.__exp.batches().length');
  console.log(`chunks (grupos com BatchedMesh): ${nChunks} | BatchedMesh total: ${await ev('window.__exp.stats()')}`);

  const runPhase = async (tag, setupExpr) => {
    await ev(setupExpr);
    await ev('window.perf.reset(); "ok"');
    await sleep(PHASE * 1000);
    const s = JSON.parse(await ev(READ));
    console.log(`${tag.padEnd(22)} cena ${s.cena.toFixed(2)}ms | gfx ${s.gfx.toFixed(2)} | work ${s.work.toFixed(2)} | fps ${s.fps.toFixed(1)} | draws ${s.draws.toFixed(0)} | tris ${s.tris.toFixed(0)} | objetos ${s.objetos}`);
    return s;
  };

  const base = await runPhase('normal', 'window.__exp.batches().forEach(function(g,i){ g.visible = true; }); "ok"');
  const half = await runPhase('metade dos chunks', 'window.__exp.batches().forEach(function(g,i){ g.visible = (i % 2 === 0); }); "ok"');
  const none = await runPhase('nenhum chunk', 'window.__exp.batches().forEach(function(g){ g.visible = false; }); "ok"');
  await ev('window.__exp.batches().forEach(function(g){ g.visible = true; }); "ok"');

  console.log('\n=== AJUSTE cena = fixo + k * draws ===');
  const pts = [base, half, none].map((s) => ({ x: s.draws, y: s.cena }));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const mx = xs.reduce((a, b) => a + b, 0) / 3, my = ys.reduce((a, b) => a + b, 0) / 3;
  let num = 0, den = 0;
  for (let i = 0; i < 3; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const k = den ? num / den : 0;
  console.log(`k = ${(k * 1000).toFixed(1)} µs por desenho | fixo = ${(my - k * mx).toFixed(2)} ms | R² ≈ 1 - ${den ? '' : ''}${(Math.abs(k) > 0 ? '' : '')}`);
  console.log(`projeção: de ${base.draws.toFixed(0)} para 60 desenhos economiza ${(k * (base.draws - 60)).toFixed(2)} ms`);
  console.log(`projeção: de ${base.draws.toFixed(0)} para 25 desenhos economiza ${(k * (base.draws - 25)).toFixed(2)} ms`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
