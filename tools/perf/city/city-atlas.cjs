/**
 * Instrumento do atlas: liga chave semântica -> retângulo -> cor real do tile (não faz parte do projeto).
 *
 * Responde, com dado em vez de olho, perguntas que screenshot nenhum responde:
 *   - para cada chave semântica da cidade (grass, court, sidewalk, sand, facade_3, roof_1...),
 *     QUAL retângulo do atlas ela resolve e QUAL cor existe ali dentro;
 *   - a cor dentro do retângulo bate com o nome da chave? (foi assim que o `flipY` e a troca
 *     de tile sobreviveram: a cena mostra o tile errado e ninguém confere qual era o certo);
 *   - e salva os atlas como PNG, porque padrão de fachada (janela esticada, banda única por
 *     andar) só se julga olhando.
 *
 * Uso: node tools/perf/city-atlas.cjs
 */
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const GAME = 'http://localhost:4200/';
const PORT = 9411;
const PROFILE = '/tmp/city-atlas-profile';
const OUT = path.join(__dirname, 'out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function limparChrome() {
  spawnSync('pkill', ['-9', '-f', PROFILE]);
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

// Ordem REAL do atlas, tile por tile, por ÍNDICE (não por chave): é o que denuncia
// troca de tile ou atlas desatualizado em relação ao código.
const ORDEM = `(function(){
  var g = window.__nh.graphics;
  var out = [];
  function amostra(atlas, i, tiles){
    var mat = null;
    Object.keys(g.mat).forEach(function(k){ if (!mat && g.mat[k] && g.mat[k].map && g.mat[k].map.image && g.mat[k].map.image.width === 144 && g.mat[k].map === g.tex[atlas]) mat = g.mat[k]; });
    if (!mat) return atlas + '[' + i + '] = sem material com esse atlas';
    var cv = mat.map.image, ctx = cv.getContext('2d');
    var cell = cv.height / tiles;
    var x = Math.round(cv.width / 2), y = Math.round(i * cell + cell / 2);
    var d = ctx.getImageData(x, y, 1, 1).data;
    return atlas + '[' + i + '] centro=(' + x + ',' + y + ') cor=' + d[0] + ',' + d[1] + ',' + d[2];
  }
  ['ground'].forEach(function(a){
    var n = g.CITY_ATLAS_TILES ? (g.CITY_ATLAS_TILES[a] || 1) : 3;
    for (var i = 0; i < n; i++) out.push(amostra(a, i, n));
  });
  return out.join('\\n');
})()`;

// Quantas janelas o tile de fachada tem, de verdade: conta as faixas escuras ao longo da
// linha do meio do tile. É o número que decide se a janela sai com 3,5 m ou com 7 m numa
// parede — e é o defeito "uma janela esticada por andar".
const GRADE = `(function(){
  var g = window.__nh.graphics;
  var out = [];
  ['facade_0','facade_1','facade_8','facade_9'].forEach(function(k){
    var info = g.cityBatch(k);
    var mat = g.mat[info.key];
    if (!mat || !mat.map || !info.uvRect) { out.push(k + ' sem map'); return; }
    var cv = mat.map.image, ctx = cv.getContext('2d');
    var rect = info.uvRect;
    var px0 = Math.round(rect[0] * cv.width), px1 = Math.round((rect[0] + rect[2]) * cv.width);
    var py0 = Math.round((1 - rect[1] - rect[3]) * cv.height), py1 = Math.round((1 - rect[1]) * cv.height);
    var largura = px1 - px0, altura = py1 - py0;
    function faixas(fixo, horizontal){
      var n = horizontal ? largura : altura, escuros = 0, runs = 0, dentro = false;
      for (var t = 0; t < n; t++) {
        var d = horizontal ? ctx.getImageData(px0 + t, Math.round(py0 + altura * 0.25), 1, 1).data
                           : ctx.getImageData(Math.round(px0 + largura * 0.25), py0 + t, 1, 1).data;
        var lum = 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2];
        var escuro = lum < 140;
        if (escuro) { escuros++; if (!dentro) { runs++; dentro = true; } } else dentro = false;
      }
      return runs + ' faixa(s) de ' + n + ' px (' + escuros + ' px escuros)';
    }
    out.push(k + ' -> tile ' + largura + 'x' + altura + ' px | colunas: ' + faixas(0, true) + ' | andares: ' + faixas(0, false));
  });
  return out.join('\\n');
})()`;

// Amostra o centro do retângulo de cada chave: o atlas é um CanvasTexture (flipY = true),
// então a linha do canvas é (1 - v) * altura.
const MAPA = `(function(){
  var g = window.__nh.graphics;
  var chaves = ['sidewalk','grass','court','sand','plaza','asphalt','dark','concrete',
                'facade_0','facade_1','facade_3','facade_7','facade_15','roof_0','roof_3','roof_7'];
  var out = [];
  chaves.forEach(function(k){
    var info = g.cityBatch(k);
    var mat = g.mat[info.key];
    var rect = info.uvRect || null;
    var linha = k.padEnd(10) + '-> ' + String(info.key).padEnd(9);
    if (!mat || !mat.map) { out.push(linha + ' (sem map no material)'); return; }
    var cv = mat.map.image;
    var ctx = cv.getContext('2d');
    if (!rect) { out.push(linha + ' sem uvRect (atlases de chave unica)'); return; }
    var u = rect[0] + rect[2] / 2, v = rect[1] + rect[3] / 2;
    var x = Math.max(0, Math.min(cv.width - 1, Math.round(u * cv.width)));
    var y = Math.max(0, Math.min(cv.height - 1, Math.round((1 - v) * cv.height)));
    var d = ctx.getImageData(x, y, 1, 1).data;
    out.push(linha + ' rect=[' + rect.map(function(n){ return n.toFixed(3); }).join(',') +
             '] canvas ' + cv.width + 'x' + cv.height + ' em (' + x + ',' + y + ') cor=' + d[0] + ',' + d[1] + ',' + d[2]);
  });
  return out.join('\\n');
})()`;

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn('google-chrome', [
    '--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run',
    '--no-default-browser-check', '--window-size=1280,720',
    `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { env, stdio: 'ignore', detached: true });

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await getJSON('/json/list'); if (targets && targets.length) break; } catch (e) { /* subindo */ }
    await sleep(500);
  }
  if (!targets || !targets.length) { limparChrome(); console.log('ERRO: sem alvo'); process.exit(1); }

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
  let pronto = false;
  for (let tent = 1; tent <= 3 && !pronto; tent++) {
    await send('Page.navigate', { url: GAME });
    for (let i = 0; i < 30; i++) {
      if ((await ev('typeof window.__nh')) === 'object') { pronto = true; break; }
      await sleep(1000);
    }
    if (!pronto) { console.log(`  tentativa ${tent}: o jogo não subiu, recarregando...`); await sleep(5000); }
  }
  if (!pronto) { limparChrome(); console.log('ERRO: o jogo não subiu'); process.exit(1); }

  console.log('=== ordem REAL do atlas de piso, por índice ===');
  console.log(await ev(ORDEM));

  console.log('\n=== grade do tile de fachada: quantas colunas e quantos andares ===');
  console.log(await ev(GRADE));

  console.log('\n=== chave semântica -> lote -> retângulo -> cor REAL dentro do retângulo ===');
  console.log(await ev(MAPA));

  // os atlas como imagem: padrão de fachada só se julga olhando
  fs.mkdirSync(OUT, { recursive: true });
  for (const k of ['facadeAtlas', 'facadeGlowAtlas', 'roofAtlas', 'groundAtlas']) {
    const data = await ev(`window.__nh.graphics.tex['${k}'].image.toDataURL('image/png')`);
    if (typeof data === 'string' && data.indexOf('base64,') > 0) {
      const f = path.join(OUT, `atlas-${k}.png`);
      fs.writeFileSync(f, Buffer.from(data.split('base64,')[1], 'base64'));
      console.log('atlas salvo:', path.relative(process.cwd(), f));
    }
  }

  limparChrome();
  await sleep(300);
  process.exit(0);
})();
