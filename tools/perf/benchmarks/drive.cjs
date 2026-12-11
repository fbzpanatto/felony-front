/**
 * Diagnóstico dos picos, com o carro andando (não faz parte do projeto).
 *
 * Entra no jogo, segura o acelerador por N segundos (para cruzar quarteirões, que é
 * quando os picos acontecem) e depois imprime:
 *   - a média das janelas;
 *   - os quadros mais lentos, com o custo de cada sistema NAQUELE quadro;
 *   - quanto do quadro não está em nenhum medidor (GC, HUD, DOM, browser).
 *
 * Uso: node measure-drive.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN = Number(process.argv[2] || 35);
const PORT = 9343;
const PROFILE = '/tmp/measure-drive-profile';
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

  const started = await ev(
    "(function(){var b=document.querySelectorAll('button');for(var i=0;i<b.length;i++){var t=(b[i].textContent||'').toLowerCase();if(t.indexOf('jogar')>=0||t.indexOf('come')>=0||t.indexOf('iniciar')>=0){b[i].click();return 'clicou: '+t.slice(0,20);}}return 'nao achou botao';})()"
  );
  console.log('entrada no jogo:', started);
  await sleep(2000);

  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
  console.log(`acelerando por ${RUN}s...`);
  await ev('window.perf.reset(); "ok"');
  await sleep(RUN * 1000);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });

  const d = JSON.parse(await ev('window.perf.dump()'));
  const slow = d.slowFrames || [];
  const wins = d.windows.filter((w) => w.work.avg > 0);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const get = (o, n) => (o.spans && o.spans[n]) || 0;

  console.log(`\nGPU: ${d.meta.scene.gl.renderer}`);
  console.log(`janelas ${wins.length} | fps médio ${avg(wins.map((w) => w.fps)).toFixed(1)} | trabalho ${avg(wins.map((w) => w.work.avg)).toFixed(2)}ms | cena ${avg(wins.map((w) => get(w, 'post.scene'))).toFixed(2)}ms`);
  console.log(`draws ${avg(wins.map((w) => w.calls)).toFixed(0)} | tris ${avg(wins.map((w) => w.tris)).toFixed(0)} | objetos ${d.meta.scene.objects} | programas ${d.meta.scene.programs}`);

  const medidos = ['city.update', 'police.update', 'traffic.update', 'gfx.render', 'city.buildChunk', 'city.disposeChunk'];
  const soma = (fr) => medidos.reduce((a, n) => a + (fr.spans[n] || 0), 0);

  console.log(`\nquadros lentos registrados: ${slow.length}`);
  const worst = slow.slice().sort((a, b) => b.gap - a.gap).slice(0, 14);
  console.log(`\n${'gap ms'.padStart(7)} ${'work ms'.padStart(8)} ${'medido'.padStart(7)} ${'nao medido'.padStart(11)}  spans`);
  for (const fr of worst) {
    const m = soma(fr);
    const naoMedido = (fr.work || 0) - m;
    const spans = Object.entries(fr.spans)
      .filter(([k, v]) => v > 0.2 && medidos.includes(k))
      .map(([k, v]) => `${k.split('.')[1]}=${v.toFixed(1)}`)
      .join(' ');
    console.log(`${fr.gap.toFixed(1).padStart(7)} ${(fr.work || 0).toFixed(1).padStart(8)} ${m.toFixed(1).padStart(7)} ${naoMedido.toFixed(1).padStart(11)}  ${spans}`);
  }

  const comBuild = slow.filter((f) => (f.counts || {})['city.buildChunk'] > 0).length;
  const comDrop = slow.filter((f) => (f.counts || {})['city.disposeChunk'] > 0).length;
  console.log(`\nlentos com buildChunk: ${comBuild}/${slow.length} | com disposeChunk: ${comDrop}/${slow.length}`);
  const gaps = slow.map((f) => f.gap).sort((a, b) => a - b);
  const p = (q) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))] : 0);
  console.log(`gap dos lentos: mediana ${p(0.5).toFixed(1)} | p90 ${p(0.9).toFixed(1)} | max ${p(1).toFixed(1)}`);
  console.log(`>33ms: ${gaps.filter((v) => v > 33).length} | >50ms: ${gaps.filter((v) => v > 50).length}`);

  try { ws.close(); } catch {}
  chrome.kill();
  await sleep(400);
  process.exit(0);
})();
