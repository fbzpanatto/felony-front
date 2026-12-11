/**
 * Contagem de trocas e compilações de programa por quadro (não faz parte do projeto).
 *
 * O perfil de CPU apontou `getParameters`/`getProgram` como o maior custo do render.
 * Aqui medimos, no nível do WebGL, quantas vezes o programa é trocado, compilado e
 * ligado por quadro — o que distingue "cache saudável" de "cache sendo destruído".
 *
 * Uso: node measure-programs.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN = Number(process.argv[2] || 12);
const PORT = 9342;
const PROFILE = '/tmp/measure-programs-profile';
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
  var gl = window.__nh.graphics.renderer.getContext();
  var S = { useProgram: 0, linkProgram: 0, compileShader: 0, attachShader: 0, getProgramParameter: 0, deleteProgram: 0, drawCalls: 0, uniform4fv: 0, uniformMatrix4fv: 0, bindTexture: 0, activeTexture: 0 };
  window.__P = S;
  ['useProgram','linkProgram','compileShader','attachShader','getProgramParameter','deleteProgram','bindTexture','activeTexture'].forEach(function(n){
    var o = gl[n];
    if (typeof o !== 'function') return;
    gl[n] = function(){ S[n]++; return o.apply(gl, arguments); };
  });
  ['uniform4fv','uniformMatrix4fv'].forEach(function(n){
    var o = gl[n];
    if (typeof o !== 'function') return;
    gl[n] = function(){ S[n]++; return o.apply(gl, arguments); };
  });
  var de = gl.drawElements;
  gl.drawElements = function(){ S.drawCalls++; return de.apply(gl, arguments); };
  var dei = gl.drawElementsInstanced;
  gl.drawElementsInstanced = function(){ S.drawCalls++; return dei.apply(gl, arguments); };

  // Correlaciona cada troca de programa com o material e o tipo de objeto que a dispararam
  // (o renderer chama renderBufferDirect antes de setProgram para aquele objeto).
  var g = window.__nh.graphics;
  window.__matNames = {};
  Object.keys(g.mat).forEach(function(k){ if (g.mat[k] && g.mat[k].uuid) window.__matNames[g.mat[k].uuid] = k; });
  window.__last = { mat: '?', kind: '?', batched: false };
  var ord = g.renderer.renderBufferDirect.bind(g.renderer);
  g.renderer.renderBufferDirect = function(cam, sc, geo, mat, obj, grp){
    window.__last = {
      mat: window.__matNames[mat && mat.uuid] || ('outro:' + (mat ? mat.uuid.slice(0,5) : '?')),
      kind: obj.isBatchedMesh ? 'batch' : obj.isInstancedMesh ? 'inst' : obj.isSprite ? 'sprite' : 'mesh',
      batched: !!obj.isBatchedMesh,
    };
    return ord(cam, sc, geo, mat, obj, grp);
  };
  S.porPrograma = {};
  var up = gl.useProgram;
  gl.useProgram = function(p){
    var k = window.__last.mat + ' [' + window.__last.kind + ']';
    S.porPrograma[k] = (S.porPrograma[k] || 0) + 1;
    return up.apply(gl, arguments);
  };
  return 'ok';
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

  const dump = await ev('window.perf.dump()');
  const stats = JSON.parse(await ev('JSON.stringify(window.__P)'));
  const porPrograma = stats.porPrograma || {};
  let frames = 0;
  let cena = 0;
  let cn = 0;
  try {
    const dd = JSON.parse(dump);
    for (const w of dd.windows) {
      frames += w.frames;
      const v = w.spans['post.scene'];
      if (v && v.n) { cena += v.avg * v.n; cn += v.n; }
    }
  } catch { /* ignore */ }
  const f = frames || 1;
  console.log(`\nquadros: ${frames} | cena média ${(cn ? cena / cn : 0).toFixed(2)} ms | draws (GL) ${(stats.drawCalls / f).toFixed(1)}/quadro`);
  console.log('por quadro:');
  for (const k of ['useProgram', 'linkProgram', 'compileShader', 'attachShader', 'getProgramParameter', 'deleteProgram', 'bindTexture', 'activeTexture', 'uniform4fv', 'uniformMatrix4fv']) {
    console.log(`  ${k.padEnd(20)} ${(stats[k] / f).toFixed(2)}`);
  }

  const todos = Object.entries(porPrograma).sort((a, b) => b[1] - a[1]);
  console.log(`\ntrocas de programa por material [tipo de objeto] — ${todos.length} grupos (por quadro):`);
  for (const [k, v] of todos.slice(0, 45)) console.log(`  ${(v / f).toFixed(2).padStart(6)}  ${k}`);
  const porPrefixo = {};
  for (const [k, v] of todos) {
    const nome = k.split(' ')[0];
    porPrefixo[nome] = (porPrefixo[nome] || 0) + v;
  }
  console.log('\nsoma por material:');
  for (const [k, v] of Object.entries(porPrefixo).sort((a, b) => b[1] - a[1]).slice(0, 16)) {
    console.log(`  ${(v / f).toFixed(2).padStart(6)}  ${k}`);
  }

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
