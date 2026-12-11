/**
 * Harness de medição automática (não faz parte do projeto).
 *
 * Abre o jogo no Chrome headless com offload para a NVIDIA, deixa rodar e imprime o
 * resumo da sonda de performance. Zero dependências: usa o WebSocket nativo do Node 26
 * para falar DevTools Protocol com o Chrome.
 *
 * Uso: node measure.cjs [segundos]
 */
const { spawn } = require('child_process');
const http = require('http');

const GAME = 'http://localhost:4200/?perf';
const RUN_MS = Number(process.argv[2] || 45) * 1000;
const PORT = 9333;
const PROFILE = '/tmp/measure-profile';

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

function avg(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

(async () => {
  const env = { ...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only' };
  const chrome = spawn(
    'google-chrome',
    [
      '--use-angle=vulkan',
      '--ignore-gpu-blocklist',
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1600,900',
      `--user-data-dir=${PROFILE}`,
      `--remote-debugging-port=${PORT}`,
      'about:blank',
    ],
    { env, stdio: 'ignore' }
  );

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try {
      targets = await getJSON('/json/list');
      if (targets && targets.length) break;
    } catch {
      /* ainda subindo */
    }
    await sleep(500);
  }
  if (!targets || !targets.length) {
    console.log('ERRO: Chrome não expôs alvo de debug');
    chrome.kill();
    process.exit(1);
  }

  const page = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg.result);
      pending.delete(msg.id);
    }
  };
  await new Promise((r) => (ws.onopen = r));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: GAME });
  await sleep(6000);

  // Tenta entrar no jogo (menu pode exigir um clique/tecla) — se não entrar, a simulação
  // roda no menu de qualquer forma, então a medição do render continua válida.
  for (const key of ['Enter', 'Space']) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 32 });
    await sleep(300);
  }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 800, y: 450, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 800, y: 450, button: 'left', clickCount: 1 });

  console.log(`medindo por ${RUN_MS / 1000}s...`);
  await sleep(RUN_MS);

  const res = await send('Runtime.evaluate', {
    expression:
      "JSON.stringify({ ok: !!window.perf, enabled: window.perf && window.perf.enabled, err: document.body.innerText.indexOf('indispon') >= 0, dump: window.perf ? window.perf.dump() : '' })",
    returnByValue: true,
  });

  let payload = null;
  try {
    payload = JSON.parse(res.result.value);
  } catch {
    console.log('ERRO ao ler a resposta do browser:', JSON.stringify(res).slice(0, 300));
  }

  if (payload) {
    console.log(`sonda ligada: ${payload.enabled} | erro de WebGL na pagina: ${payload.err}`);
    const d = JSON.parse(payload.dump);
    const sc = d.meta.scene || {};
    console.log(`\nGPU: ${(sc.gl || {}).renderer}`);
    console.log(`viewport ${d.meta.viewport} dpr ${d.meta.devicePixelRatio} | buffer ${sc.drawingBuffer} | pxR ${sc.pixelRatio}`);
    console.log(
      `objetos ${sc.objects} (visiveis ${sc.visible}) | congelados ${sc.frozen} | BatchedMesh ${sc.batched} | luzes ${sc.lights} | programs ${sc.programs}`
    );
    console.log('por tipo:', JSON.stringify(sc.byType));
    console.log('maiores grupos:', JSON.stringify(sc.bigGroups));
    console.log(`duracao ${d.meta.durationSec}s | janelas ${d.windows.length} | quadros lentos ${d.slowFrames.length}`);

    const get = (w, n) => (w.spans[n] ? w.spans[n].avg : 0);
    const withWork = d.windows.filter((w) => w.work.avg > 0);
    console.log('\n=== MEDIA DAS JANELAS ===');
    console.log(`fps ${avg(d.windows.map((w) => w.fps)).toFixed(1)} | gap p95 ${avg(d.windows.map((w) => w.gap.p95)).toFixed(1)}ms | work ${avg(withWork.map((w) => w.work.avg)).toFixed(2)}ms`);
    console.log(`cena ${avg(d.windows.map((w) => get(w, 'post.scene'))).toFixed(2)}ms | gfx ${avg(d.windows.map((w) => get(w, 'gfx.render'))).toFixed(2)}ms`);
    console.log(
      `city ${avg(d.windows.map((w) => get(w, 'city.update'))).toFixed(2)} | police ${avg(d.windows.map((w) => get(w, 'police.update'))).toFixed(2)} | traffic ${avg(d.windows.map((w) => get(w, 'traffic.update'))).toFixed(2)} | build ${avg(d.windows.map((w) => get(w, 'city.buildChunk'))).toFixed(2)}`
    );
    console.log(`draws ${avg(d.windows.map((w) => w.calls)).toFixed(0)} | tris ${avg(d.windows.map((w) => w.tris)).toFixed(0)}`);
  }

  try {
    ws.close();
  } catch {}
  chrome.kill();
  await sleep(500);
  process.exit(0);
})();
