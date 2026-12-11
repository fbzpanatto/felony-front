/**
 * Teto do ganho ao unificar materiais da cidade (não faz parte do projeto).
 *
 * Fase 1: cena normal (44 grupos de material, ~56 trocas de programa por quadro).
 * Fase 2: todos os BatchedMesh da cidade apontam para UM material (imagem errada, mas
 *         mede quanto custa, no máximo, a multiplicidade de materiais).
 * Fase 3: volta ao normal, para checar que o ganho não é ruído.
 *
 * Uso: node measure-matunify.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE = Number(process.argv[2] || 13);
const PORT = 9344;
const PROFILE = '/tmp/measure-matunify-profile';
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
  var s = window.__nh.graphics.scene, first = null, n = 0;
  s.traverse(function(o){ if (o.isBatchedMesh && !first) first = o.material; });
  s.traverse(function(o){
    if (!o.isBatchedMesh) return;
    if (${JSON.stringify(mode)} === 'unify') {
      if (o.material !== first) { if (!o.__matSaved) o.__matSaved = o.material; o.material = first; n++; }
    } else if (o.__matSaved) { o.material = o.__matSaved; o.__matSaved = null; n++; }
  });
  return n + ' lotes ajustados';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  var g = function(x,n){ var s = x.spans[n]; return s ? s.avg : 0; };
  return JSON.stringify({
    cena: avg(w.map(function(x){ return g(x,'post.scene'); })),
    gfx: avg(w.map(function(x){ return g(x,'gfx.render'); })),
    work: avg(w.map(function(x){ return x.work.avg; })),
    fps: avg(w.map(function(x){ return x.fps; })),
    draws: avg(w.map(function(x){ return x.calls; })),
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
    console.log(`${tag.padEnd(22)} cena ${s.cena.toFixed(2)}ms | gfx ${s.gfx.toFixed(2)} | work ${s.work.toFixed(2)} | fps ${s.fps.toFixed(1)} | draws ${s.draws.toFixed(0)}  [${st}]`);
    return s;
  };

  const normal1 = await phase('normal', 'restore');
  const unificado = await phase('material unico', 'unify');
  const normal2 = await phase('normal de novo', 'restore');

  const ref = (normal1.cena + normal2.cena) / 2;
  console.log(`\nTETO: cena ${ref.toFixed(2)}ms -> ${unificado.cena.toFixed(2)}ms  =  ${(ref - unificado.cena).toFixed(2)} ms de ganho possível`);
  console.log(`(imagem incorreta na fase 2, era só medição)`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
