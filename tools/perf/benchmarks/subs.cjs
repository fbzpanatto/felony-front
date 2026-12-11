/**
 * Custo por chamada vs por instância (não faz parte do projeto).
 *
 * Envolve os pontos de desenho do contexto WebGL para contar, por quadro: chamadas,
 * sub-desenhos (instâncias) e o tempo gasto em cada. Responde se o custo do BatchedMesh
 * está na CHAMADA de multi-draw ou em cada instância desenhada.
 *
 * Uso: node measure-subs.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN = Number(process.argv[2] || 15);
const PORT = 9340;
const PROFILE = '/tmp/measure-subs-profile';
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
  var gl = r.getContext();
  var S = { multiCalls: 0, multiSubs: 0, multiMs: 0, drawCalls: 0, drawMs: 0, instCalls: 0, instSubs: 0, instMs: 0 };
  window.__S = S;

  function wrapMulti(name, key){
    var orig = gl[name];
    if (typeof orig !== 'function') return;
    gl[name] = function(mode, count, type, offsets, counts, indexOffsets, instanceCounts){
      var a = performance.now();
      // assinatura: (mode, drawCount, type, offsetList, countList, indexOffsetList, instanceCountList)
      var subs = 0;
      if (typeof counts === 'object' && counts && counts.length !== undefined) subs = count;
      else subs = 1;
      S[key + 'Calls']++; S[key + 'Subs'] += subs;
      var res = orig.apply(gl, arguments);
      S[key + 'Ms'] += performance.now() - a;
      return res;
    };
  }
  wrapMulti('multiDrawElementsWEBGL', 'multi');
  wrapMulti('multiDrawElementsInstancedWEBGL', 'inst');

  var od = gl.drawElements;
  gl.drawElements = function(){ var a = performance.now(); var r2 = od.apply(gl, arguments); S.drawMs += performance.now() - a; S.drawCalls++; return r2; };
  var odi = gl.drawElementsInstanced;
  gl.drawElementsInstanced = function(mode, count, type, offset, instCount){ var a = performance.now(); var r2 = odi.apply(gl, arguments); S.drawMs += performance.now() - a; S.drawCalls++; if (instanceCountsSafe(instCount)) S.instSubs += instCount; return r2; };
  function instanceCountsSafe(v){ return typeof v === 'number' && isFinite(v); }

  return 'ok';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var frames = 0; d.windows.forEach(function(w){ frames += w.frames; });
  var s = window.__S;
  return JSON.stringify({ frames: frames, s: s });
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
  const s = d.s;
  const f = d.frames || 1;
  const per = (v) => (v / f).toFixed(2);
  console.log(`\nquadros medidos: ${f}`);
  console.log('--- multiDrawElements (BatchedMesh) ---');
  console.log(`  chamadas/quadro : ${per(s.multiCalls)}`);
  console.log(`  subdesenhos/quadro (instâncias): ${per(s.multiSubs)}`);
  console.log(`  tempo/quadro    : ${per(s.multiMs)} ms   -> ${(s.multiMs / Math.max(1, s.multiSubs) * 1000).toFixed(1)} µs por instância, ${(s.multiMs / Math.max(1, s.multiCalls) * 1000).toFixed(1)} µs por chamada`);
  console.log('--- drawElements / instanced (malhas comuns) ---');
  console.log(`  chamadas/quadro : ${per(s.drawCalls)}`);
  console.log(`  tempo/quadro    : ${per(s.drawMs)} ms   -> ${(s.drawMs / Math.max(1, s.drawCalls) * 1000).toFixed(1)} µs por chamada`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
