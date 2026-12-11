/**
 * A/B do custo por batch da cidade (não faz parte do projeto).
 *
 * Fase 1 (código como está): todos os BatchedMesh da cidade visíveis.
 * Fase 2 (experimento): só metade deles visível — a imagem fica errada de propósito,
 *   o que interessa é o TEMPO. A diferença entre as fases é o custo do laço que o
 *   Three.js faz por objeto dentro do caminho de BatchedMesh, ou seja, o teto do
 *   ganho de consolidar batches (menos objetos para o mesmo desenho).
 *
 * Faz também a fase 3 (fora da vista: `visible = false` em todos os chunks menos os
 * próximos), que é o piso: quanto sobra quando não há cidade nenhuma sendo percorrida.
 *
 * Uso: node tools/perf/ab-city-batches.cjs [segundos-por-fase]
 */
const { spawn, spawnSync } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const FASE = Number(process.argv[2] || 12);
const PORT = 9385;
const PROFILE = '/tmp/ab-city-batches-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * O Chrome deixa os filhos (renderer/gpu) vivos quando o processo pai é morto: eles
 * ficam queimando CPU e poluem a PRÓXIMA medição (foi assim que 11 Chromes órfãos
 * viraram variância de 4,4 a 8,2 ms na mesma cena). Mata a árvore pelo diretório de
 * perfil — só a deste harness.
 */
function limparChrome() {
  spawnSync('pkill', ['-9', '-f', PROFILE]);
  try { chrome.kill('SIGKILL'); } catch (e) { /* já morreu */ }
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

// IMPORTANTE: a medição é feita com o carro PARADO. Com o carro andando a cidade
// constrói e descarta chunks, e os objetos guardados aqui viram lixo — as fases
// seguintes mediriam outra cena. Com o carro parado a cena é estável e só a
// visibilidade muda. Os lotes também são relidos a cada fase, por segurança.
const HELPERS = `(function(){
  window.__scan = function(){
    window.__batches = [];
    window.__nh.city.chunks.forEach(function(ch){
      if (!ch.group.parent) return;                 // chunk descartado
      ch.ownedBatches.forEach(function(b, i){ window.__batches.push({ b: b, ch: ch, i: i }); });
    });
    window.__chunks = [];
    window.__nh.city.chunks.forEach(function(ch){ if (ch.group.parent) window.__chunks.push(ch); });
  };
  window.__scan();
  // conta as instâncias de todos os batches (régua do experimento por instância)
  window.__inst = 0;
  window.__bSet = function(b, on) { if (b.setVisibleAt) { for (var i = 0; i < (b.instanceCount || 0); i++) b.setVisibleAt(i, on); } };
  window.__modo = function(m){
    window.__scan();
    window.__batches.forEach(function(o){ o.b.visible = true; window.__bSet(o.b, true); });
    window.__chunks.forEach(function(ch){ ch.group.visible = true; });
    if (m === 'metade') {
      window.__batches.forEach(function(o, k){ if (k % 2) o.b.visible = false; });
    } else if (m === 'quarto') {
      window.__batches.forEach(function(o, k){ if (k % 4) o.b.visible = false; });
    } else if (m === 'inst-metade') {
      // metade das INSTÂNCIAS de fora, todos os batches visíveis
      window.__batches.forEach(function(o){
        if (!o.b.setVisibleAt) return;
        var n = o.b.instanceCount || 0;
        for (var i = 0; i < n; i++) o.b.setVisibleAt(i, i % 2 === 0);
      });
    } else if (m === 'inst-quarto') {
      window.__batches.forEach(function(o){
        if (!o.b.setVisibleAt) return;
        var n = o.b.instanceCount || 0;
        for (var i = 0; i < n; i++) o.b.setVisibleAt(i, i % 4 === 0);
      });
    } else if (m === 'nada') {
      window.__chunks.forEach(function(ch){ ch.group.visible = false; });
    }
    var vis = 0, inst = 0;
    window.__batches.forEach(function(o){ if (o.b.visible) { vis++; inst += (o.b.instanceCount || 0); } });
    window.__nb = window.__batches.length;
    return window.__batches.length + ' batches, ' + vis + ' visiveis, ' + inst + ' instancias';
  };
  return window.__batches.length + ' batches na cidade';
})()`;

const READ = `(function(){
  var d = JSON.parse(window.perf.dump());
  var w = d.windows.filter(function(x){ return x.work.avg > 0; });
  function avg(a){ return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; }
  function med(a){ var s = a.slice().sort(function(x,y){return x-y;}); return s.length ? s[Math.floor(s.length/2)] : 0; }
  function mn(a){ return a.length ? Math.min.apply(null, a) : 0; }
  function spv(n){ return w.map(function(x){ return (x.spans[n]||{}).avg || 0; }); }
  // mediana e MÍNIMO das janelas: o mínimo é o custo "limpo", sem os engasgos de
  // fora do jogo (GC, recompilação do dev server) que a média carrega
  return JSON.stringify({
    fps: avg(w.map(function(x){ return x.fps; })),
    work: avg(w.map(function(x){ return x.work.avg; })),
    gap95: avg(w.map(function(x){ return x.gap.p95; })),
    cena: avg(spv('post.scene')), cenaMed: med(spv('post.scene')), cenaMin: mn(spv('post.scene')),
    gfx: avg(spv('gfx.render')),
    draws: avg(w.map(function(x){ return x.calls; })),
    tris: avg(w.map(function(x){ return x.tris; })),
    jank: avg(w.map(function(x){ return x.jank33; })),
    batches: window.__nb || 0,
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
    try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch (e) { /* subindo */ }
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
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) return 'ERRO: ' + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r && r.result ? r.result.value : undefined;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  // espera ativa + recarga: o dev server recompila quando um arquivo do projeto é
  // tocado, e a navegação pode cair no meio disso
  let pronto = false;
  for (let tent = 1; tent <= 3 && !pronto; tent++) {
    await send('Page.navigate', { url: GAME });
    for (let i = 0; i < 30; i++) {
      if ((await ev('typeof window.__nh')) === 'object' && (await ev('typeof window.perf')) === 'object') { pronto = true; break; }
      await sleep(1000);
    }
    if (!pronto) { console.log(`  tentativa ${tent}: o jogo não subiu (dev server recompilando?), recarregando...`); await sleep(5000); }
  }
  console.log(pronto ? 'jogo carregado' : 'ERRO: o jogo não subiu em 3 tentativas');
  if (!pronto) { chrome.kill(); process.exit(1); }
  await ev("(function(){var b=document.querySelectorAll('button');for(var i=0;i<b.length;i++){var t=(b[i].textContent||'').toLowerCase();if(t.indexOf('jogar')>=0||t.indexOf('iniciar')>=0){b[i].click();return 'ok';}}return 'sem botao';})()");
  for (let i = 0; i < 30; i++) { if ((await ev('window.__nh && window.__nh.state')) === 'PLAYING') break; await sleep(500); }
  // anda um pouco para a cidade existir em volta, depois PARA: a cena precisa ficar
  // estável para o A/B valer (ver comentário em HELPERS)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  await sleep(4000);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  await sleep(2500);
  await ev('__nh.input.steer = 0; __nh.player.vel.set(0,0); __nh.player.speed = 0; "parado"');
  console.log(await ev(HELPERS));

  const fase = async (tag, modo) => {
    const estado = await ev(`window.__modo(${JSON.stringify(modo)})`);
    await ev('window.perf.reset(); "ok"');
    await sleep(FASE * 1000);
    const s = JSON.parse(await ev(READ));
    console.log(`${tag.padEnd(20)} cena mediana ${s.cenaMed.toFixed(2)} / mínima ${s.cenaMin.toFixed(2)} ms | trabalho ${s.work.toFixed(2)} | fps ${s.fps.toFixed(1)} | gap95 ${s.gap95.toFixed(1)} | draws ${s.draws.toFixed(0)} | [${estado}]`);
    return s;
  };

  console.log('\n=== custo por objeto (escondendo BATCHES) ===');
  const a = await fase('todos', 'todos');
  const b = await fase('metade', 'metade');
  const c = await fase('um quarto', 'quarto');
  const d = await fase('nenhum', 'nada');
  const e = await fase('todos (2)', 'todos');

  console.log('\n=== custo por instância (mesmos batches, escondendo INSTÂNCIAS) ===');
  const f = await fase('inst. metade', 'inst-metade');
  const g = await fase('inst. um quarto', 'inst-quarto');
  const h = await fase('todos (3)', 'todos');

  const custo = (x, y) => x.cenaMed - y.cenaMed;
  const n = e.batches || 1;
  console.log('\n=== leitura (mediana das janelas, tudo na MESMA sessão) ===');
  console.log(`cidade inteira visível (todos menos nenhum): ${custo(e, d).toFixed(2)} ms de cena  [${n} lotes]`);
  console.log(`esconder metade dos lotes: ${custo(e, b).toFixed(2)} ms`);
  console.log(`esconder 3/4 dos lotes: ${custo(e, c).toFixed(2)} ms`);
  console.log(`esconder metade das INSTÂNCIAS (mesmos lotes): ${custo(h, f).toFixed(2)} ms`);
  console.log(`esconder 3/4 das instâncias: ${custo(h, g).toFixed(2)} ms`);
  console.log(`=> ${(1000 * custo(e, c) / Math.max(1, n * 0.75)).toFixed(2)} µs por lote/quadro | ${(1000 * custo(h, g) / (8670 * 0.75)).toFixed(3)} µs por instância/quadro`);

  limparChrome();
  await sleep(400);
  process.exit(0);
})();
