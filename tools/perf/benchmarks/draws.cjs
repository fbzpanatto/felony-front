/**
 * Composição dos desenhos (não faz parte do projeto).
 *
 * Conta, em runtime, quantos desenhos cada material gera por quadro, e cruza o uuid do
 * material com o nome da chave em `graphics.mat`. É o que diz onde estão os ~196 desenhos.
 *
 * Uso: node measure-draws.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN = Number(process.argv[2] || 15);
const PORT = 9339;
const PROFILE = '/tmp/measure-draws-profile';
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

const SETUP = `(function(){
  var g = window.__nh.graphics, r = g.renderer;
  window.__d = { byMat: {}, byKind: {}, frames: 0 };
  var orig = r.renderBufferDirect.bind(r);
  r.renderBufferDirect = function(cam, sc, geo, mat, obj, grp){
    var d = window.__d;
    var key = mat ? mat.uuid : 'sem-material';
    d.byMat[key] = (d.byMat[key] || 0) + 1;
    var kind = obj.isBatchedMesh ? 'BatchedMesh' : obj.isInstancedMesh ? 'InstancedMesh' : obj.isSprite ? 'Sprite' : obj.type;
    d.byKind[kind] = (d.byKind[kind] || 0) + 1;
    d.frames++;
    return orig(cam, sc, geo, mat, obj, grp);
  };
  // nomes das chaves de material para traduzir os uuids
  window.__matNames = {};
  Object.keys(g.mat).forEach(function(k){ var m = g.mat[k]; if (m && m.uuid) window.__matNames[m.uuid] = k; });
  if (g.matSprite) Object.keys(g.matSprite).forEach(function(k){ var m = g.matSprite[k]; if (m && m.uuid) window.__matNames[m.uuid] = 'sprite:' + k; });
  return 'ok';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var frames = 0; d.windows.forEach(function(w){ frames += w.frames; });
  var rows = Object.keys(window.__d.byMat).map(function(u){
    return { mat: window.__matNames[u] || ('outro:' + u.slice(0,6)), desenhos: window.__d.byMat[u] };
  }).sort(function(a,b){ return b.desenhos - a.desenhos; });
  return JSON.stringify({ frames: frames, total: window.__d.frames, byKind: window.__d.byKind, rows: rows.slice(0, 18) });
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
  console.log('instrumentando:', await ev(SETUP));
  await ev('window.perf.reset(); "ok"');
  await sleep(RUN * 1000);

  const d = JSON.parse(await ev(READ));
  const f = d.frames || 1;
  console.log(`\nquadros: ${f} | desenhos por quadro: ${(d.total / f).toFixed(1)}`);
  console.log('por tipo de objeto:', JSON.stringify(d.byKind));
  console.log('\ndesenhos por quadro, por material:');
  for (const r of d.rows) {
    console.log(`  ${(r.desenhos / f).toFixed(1).padStart(6)}  ${r.mat}`);
  }
  const soma = d.rows.reduce((a, r) => a + r.desenhos, 0);
  console.log(`  (top ${d.rows.length} = ${(soma / f).toFixed(1)} de ${(d.total / f).toFixed(1)} desenhos/quadro)`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
