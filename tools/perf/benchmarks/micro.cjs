/**
 * Micro-perfil do render (não faz parte do projeto).
 *
 * Instrumenta por dentro, em runtime, via DevTools Protocol:
 *   - `scene.updateMatrixWorld`  → custo de atualizar matrizes da cena;
 *   - `renderer.renderBufferDirect` → custo somado das submissões de desenho;
 *   - `renderer.render` → custo total de cada chamada de render (inclui passes do composer).
 *
 * Depois de medir, imprime quanto sobra para travessia/culling/ordenação, que é o que
 * nenhum desses três explica.
 *
 * Uso: node measure-micro.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN_S = Number(process.argv[2] || 20);
const PORT = 9335;
const PROFILE = '/tmp/measure-micro-profile';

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

const SETUP = `(function(){
  var g = window.__nh.graphics, s = g.scene, r = g.renderer;
  window.__mp = { um:0, umN:0, rb:0, rbN:0, render:0, renderN:0, multiDraw: typeof r.extensions.get === 'function' ? !!r.extensions.get('WEBGL_multi_draw') : null };
  var o1 = s.updateMatrixWorld.bind(s);
  s.updateMatrixWorld = function(f){ var a = performance.now(); var res = o1(f); window.__mp.um += performance.now()-a; window.__mp.umN++; return res; };
  var o2 = r.renderBufferDirect.bind(r);
  r.renderBufferDirect = function(cam, sc, geo, mat, obj, grp){ var a = performance.now(); var res = o2(cam, sc, geo, mat, obj, grp); window.__mp.rb += performance.now()-a; window.__mp.rbN++; return res; };
  var o3 = r.render.bind(r);
  r.render = function(sc, cam){ var a = performance.now(); var res = o3(sc, cam); window.__mp.render += performance.now()-a; window.__mp.renderN++; return res; };
  return 'instalado';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var frames = 0; d.windows.forEach(function(w){ frames += w.frames; });
  var total = 0; d.windows.forEach(function(w){ total += (w.spans['post.scene'] ? w.spans['post.scene'].avg * w.frames : 0); });
  return JSON.stringify({ mp: window.__mp, frames: frames, probeSceneAvg: total / (frames || 1), meta: d.meta.scene, win: d.windows.slice(-3) });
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
  if (!targets || !targets.length) { console.log('ERRO: sem alvo de debug'); chrome.kill(); process.exit(1); }

  const page = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (m, p) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
  ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } };
  await new Promise((r) => (ws.onopen = r));
  const evaluate = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r && r.result ? r.result.value : undefined; };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  console.log('carregando (15s)...');
  await sleep(15000);

  console.log('instrumentando:', await evaluate(SETUP));
  await evaluate('window.perf.reset(); "ok"');
  console.log(`medindo ${RUN_S}s...`);
  await sleep(RUN_S * 1000);

  const raw = await evaluate(READ);
  try {
    ws.close();
  } catch {}
  chrome.kill();
  await sleep(400);

  const d = JSON.parse(raw);
  const mp = d.mp;
  const f = d.frames || 1;
  console.log(`\nGPU: ${d.meta.gl.renderer}`);
  console.log(`objetos ${d.meta.objects} (visiveis ${d.meta.visible}, congelados ${d.meta.frozen}) | BatchedMesh ${d.meta.batched} | programs ${d.meta.programs}`);
  console.log(`multi_draw disponível: ${mp.multiDraw} | quadros medidos: ${f}`);
  console.log('\n=== POR QUADRO ===');
  console.log(`post.scene (medido pela sonda) : ${d.probeSceneAvg.toFixed(2)} ms`);
  console.log(`updateMatrixWorld              : ${(mp.um / f).toFixed(2)} ms  (${(mp.umN / f).toFixed(2)} chamadas/quadro)`);
  console.log(`renderBufferDirect (desenhos)  : ${(mp.rb / f).toFixed(2)} ms  (${(mp.rbN / f).toFixed(1)} chamadas/quadro, ${(mp.rb / Math.max(1, mp.rbN) * 1000).toFixed(1)} µs cada)`);
  console.log(`renderer.render (todas chamadas): ${(mp.render / f).toFixed(2)} ms  (${(mp.renderN / f).toFixed(1)} chamadas/quadro)`);
  const resto = d.probeSceneAvg - mp.um / f - mp.rb / f;
  console.log(`SOBRA (travessia/culling/ordenação/setup): ${resto.toFixed(2)} ms`);
  if (d.win && d.win.length) {
    console.log('\núltimas janelas:', d.win.map((w) => `fps ${w.fps} cena ${(w.spans['post.scene'] || {}).avg} draws ${w.calls}`).join(' | '));
  }
  process.exit(0);
})();
