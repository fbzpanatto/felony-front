/**
 * Teto do ganho ao instanciar os semáforos (não faz parte do projeto).
 *
 * Fase 1: normal.
 * Fase 2: todas as cabeças de semáforo (grupo, barras e halos) invisíveis — mede quanto
 *         custa o conjunto, que hoje é de ~150 desenhos por quadro.
 * Fase 3: volta ao normal.
 *
 * Uso: node measure-lights.cjs [segundos-por-fase]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const PHASE = Number(process.argv[2] || 13);
const PORT = 9345;
const PROFILE = '/tmp/measure-lights-profile';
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
  var city = window.__nh.city;
  if (!city || !city.lightHeads) return 'sem lightHeads';
  var hs = city.lightHeads, n = 0;
  hs.forEach(function(h){
    if (${JSON.stringify(mode)} === 'hide') {
      if (!h.__saved) h.__saved = { g: h.group.visible, b: h.bar.visible };
      h.group.visible = false; h.bar.visible = false; n++;
    } else if (h.__saved) {
      h.group.visible = h.__saved.g; h.bar.visible = h.__saved.b; h.__saved = null; n++;
    }
  });
  return n + ' cabecas';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  var g = function(x,n){ var s = x.spans[n]; return s ? s.avg : 0; };
  return JSON.stringify({
    cena: avg(w.map(function(x){ return g(x,'post.scene'); })),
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
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });

  const phase = async (tag, mode) => {
    const st = await ev(SET(mode));
    await ev('window.perf.reset(); "ok"');
    await sleep(PHASE * 1000);
    const s = JSON.parse(await ev(READ));
    console.log(`${tag.padEnd(20)} cena ${s.cena.toFixed(2)}ms | work ${s.work.toFixed(2)} | fps ${s.fps.toFixed(1)} | draws ${s.draws.toFixed(0)}  [${st}]`);
    return s;
  };

  const n1 = await phase('normal', 'restore');
  const fora = await phase('sem semaforos', 'hide');
  const n2 = await phase('normal de novo', 'restore');

  const ref = (n1.cena + n2.cena) / 2;
  console.log(`\nTETO: cena ${ref.toFixed(2)}ms -> ${fora.cena.toFixed(2)}ms  =  ${(ref - fora.cena).toFixed(2)} ms que os semaforos custam hoje`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
